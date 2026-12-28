import { PixelRatio, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { api, getApiUrl } from './api';
import { deviceService } from './device.service';
import { mimeTypeFor } from '../utils/format';

/** Preview sizes made by the PC: small tiles, and the viewer before zooming in. */
export const PREVIEW_TILE = 320;
export const PREVIEW_VIEWER = 1600;
// Larger ones for high-density and large screens (4K TVs, which lay out ~960 dp
// across 3840 px); older computers send the smaller size instead
const PREVIEW_TILE_HD = 640;
const PREVIEW_VIEWER_HD = 2560;

/**
 * The preview size for an image shown `displayDp` wide: the larger size only when
 * the smaller one would be visibly stretched on this screen (by over a quarter).
 */
export function previewSize(use: 'tile' | 'viewer', displayDp: number): number {
  const physical = displayDp * PixelRatio.get();
  const [small, large] = use === 'tile' ? [PREVIEW_TILE, PREVIEW_TILE_HD] : [PREVIEW_VIEWER, PREVIEW_VIEWER_HD];
  return physical > small * 1.25 ? large : small;
}

/**
 * The same signed link, asking for a JPEG preview of a photo instead of the original
 * (much smaller over slow connections; also how HEIC shows outside Apple devices).
 * Non-photos and older agents just get the original.
 */
export function withPreview(url: string, size: number): string {
  return `${url}${url.includes('?') ? '&' : '?'}preview=${size}`;
}

export interface SearchHit extends Entry {
  path: string; // inside the drive, "/" separated
}

export interface SearchResult {
  results: SearchHit[];
  truncated: boolean;
}

export interface Drive {
  id: string;
  name: string;
  totalBytes: number;
  freeBytes: number;
  kind?: 'volume' | 'folder';
  status?: 'available' | 'detached'; // detached: registered disk not connected right now
  removable?: boolean;
  storageId?: string;
  isPasswordProtected?: boolean;
  locked?: boolean; // its storage password (or that of the disk it is on) is needed
  lockedBy?: { id: string; name: string };
  usedBytes?: number; // folders: what the folder holds (totalBytes/freeBytes are its disk's)
  usedComplete?: boolean;
  sizePending?: boolean;
}

export interface SharedFolder extends Drive {
  path?: string;
  source?: 'env' | 'ui'; // agent settings (fixed) or registered from the app
}

export interface DetectedLocation {
  path: string;
  name: string;
  kind: 'drive' | 'folder';
  isSystem: boolean;
  shared: boolean;
  totalBytes: number;
  freeBytes: number;
}

export interface LocalFolderListing {
  path: string; // '' = starting points
  parent: string | null;
  folders: { name: string; path: string }[];
  truncated: boolean;
}

export interface ItemProperties {
  name: string;
  type: 'file' | 'dir';
  size: number;
  modifiedAt: string;
  createdAt: string;
}

export interface PropertiesResult {
  files: number;
  folders: number;
  totalBytes: number;
  truncated: boolean;
  items: ItemProperties[];
}

export interface Entry {
  name: string;
  type: 'file' | 'dir';
  size: number;
  modifiedAt: string;
}

export interface Listing {
  path: string;
  entries: Entry[];
  truncated: boolean;
}

export interface DownloadProgress {
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
}

interface CachedLink {
  url: string;
  expiresAt: number;
}

// Reuse a signed link until it is this close to expiring
const LINK_REUSE_MARGIN_MS = 10 * 60 * 1000;

/** Join remote path segments ("Photos", "2026") into "Photos/2026". */
export function joinPath(segments: string[]): string {
  return segments.join('/');
}

function fileNameOf(path: string): string {
  return path.split('/').filter(Boolean).pop() || 'file';
}

class FileService {
  private links = new Map<string, CachedLink>();

  async getDrives(deviceId: string): Promise<Drive[]> {
    const response = await api.get<{ drives: Drive[] }>(`/v1/devices/${deviceId}/drives`, {
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data.drives;
  }

  // ---- File operations (performed by the agent on the PC) ----

  private async operation<T>(deviceId: string, op: string, body: object): Promise<T> {
    const response = await api.post<T>(`/v1/devices/${deviceId}/files/${op}`, body, {
      headers: deviceService.unlockHeaders(deviceId),
      timeout: 10 * 60 * 1000, // large copies/moves take a while
    });
    this.links.clear(); // paths may have changed
    return response.data;
  }

  createFolder(deviceId: string, root: string, path: string, name: string): Promise<{ name: string }> {
    return this.operation(deviceId, 'mkdir', { root, path, name });
  }

  rename(deviceId: string, root: string, path: string, newName: string): Promise<{ name: string }> {
    return this.operation(deviceId, 'rename', { root, path, newName });
  }

  deleteItems(deviceId: string, root: string, paths: string[]): Promise<{ deleted: number }> {
    return this.operation(deviceId, 'delete', { root, paths });
  }

  copyItems(deviceId: string, root: string, paths: string[], destRoot: string, destPath: string): Promise<{ names: string[] }> {
    return this.operation(deviceId, 'copy', { root, paths, destRoot, destPath });
  }

  moveItems(deviceId: string, root: string, paths: string[], destRoot: string, destPath: string): Promise<{ names: string[] }> {
    return this.operation(deviceId, 'move', { root, paths, destRoot, destPath });
  }

  async getProperties(deviceId: string, root: string, paths: string[]): Promise<PropertiesResult> {
    const response = await api.post<PropertiesResult>(`/v1/devices/${deviceId}/files/stat`, { root, paths }, {
      headers: deviceService.unlockHeaders(deviceId),
      timeout: 60 * 1000,
    });
    return response.data;
  }

  // ---- Shared folders (registered from the app) ----

  async getSharedFolders(deviceId: string): Promise<{ shared: SharedFolder[]; detected: DetectedLocation[] }> {
    const response = await api.get(`/v1/devices/${deviceId}/shared-folders`, {
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data;
  }

  async addSharedFolder(deviceId: string, path: string, name?: string): Promise<SharedFolder[]> {
    const response = await api.post(
      `/v1/devices/${deviceId}/shared-folders`,
      { path, name },
      { headers: deviceService.unlockHeaders(deviceId) }
    );
    return response.data.shared;
  }

  async removeSharedFolder(deviceId: string, shareId: string): Promise<SharedFolder[]> {
    const response = await api.delete(`/v1/devices/${deviceId}/shared-folders/${encodeURIComponent(shareId)}`, {
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data.shared;
  }

  async listLocalFolders(deviceId: string, path: string): Promise<LocalFolderListing> {
    const response = await api.get(`/v1/devices/${deviceId}/local-folders`, {
      params: { path },
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data;
  }

  /** Files and folders below `path` whose names contain every word of `query`. */
  async search(deviceId: string, root: string, path: string, query: string, signal?: AbortSignal): Promise<SearchResult> {
    const response = await api.get<SearchResult>(`/v1/devices/${deviceId}/files/search`, {
      params: { root, path, q: query },
      headers: deviceService.unlockHeaders(deviceId),
      signal,
    });
    return response.data;
  }

  async list(deviceId: string, root: string, path: string): Promise<Listing> {
    const response = await api.get<Listing>(`/v1/devices/${deviceId}/files`, {
      params: { root, path },
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data;
  }

  /**
   * Signed, time-limited URL for one file. Works without auth headers, so it
   * can be handed to video/audio players, <Image>, PDF viewers and downloads.
   * Supports HTTP Range, which makes media seekable (streaming).
   */
  async getStreamUrl(deviceId: string, root: string, path: string): Promise<string> {
    const key = `${deviceId}\n${root}\n${path}`;
    const cached = this.links.get(key);
    if (cached && cached.expiresAt - Date.now() > LINK_REUSE_MARGIN_MS) {
      return cached.url;
    }

    const response = await api.post<{ url: string; expiresIn: number }>(
      `/v1/devices/${deviceId}/files/link`,
      { root, path },
      { headers: deviceService.unlockHeaders(deviceId) }
    );
    const url = `${getApiUrl()}${response.data.url}`;
    this.links.set(key, { url, expiresAt: Date.now() + response.data.expiresIn * 1000 });
    return url;
  }

  /**
   * Signed URLs for many files of one folder in a single request (e.g. thumbnails).
   * Returns name → absolute URL, and fills the single-link cache too.
   */
  /** Computers that make no thumbnails (PCS_THUMBNAILS=off on their agent): show icons. */
  private noThumbnails = new Set<string>();

  thumbnailsEnabled(deviceId: string): boolean {
    return !this.noThumbnails.has(deviceId);
  }

  async getStreamUrls(deviceId: string, root: string, paths: string[]): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    const missing: string[] = [];
    for (const path of paths) {
      const cached = this.links.get(`${deviceId}\n${root}\n${path}`);
      if (cached && cached.expiresAt - Date.now() > LINK_REUSE_MARGIN_MS) result[path] = cached.url;
      else missing.push(path);
    }

    for (let i = 0; i < missing.length; i += 500) {
      const chunk = missing.slice(i, i + 500);
      const response = await api.post<{ links: Record<string, string>; expiresIn: number; thumbnails?: boolean }>(
        `/v1/devices/${deviceId}/files/links`,
        { root, paths: chunk },
        { headers: deviceService.unlockHeaders(deviceId) }
      );
      if (response.data.thumbnails === false) this.noThumbnails.add(deviceId);
      else this.noThumbnails.delete(deviceId);
      const expiresAt = Date.now() + response.data.expiresIn * 1000;
      for (const [path, relative] of Object.entries(response.data.links)) {
        const url = `${getApiUrl()}${relative}`;
        result[path] = url;
        this.links.set(`${deviceId}\n${root}\n${path}`, { url, expiresAt });
      }
    }
    return result;
  }

  /**
   * Save a file to the user's device.
   * - Web: the browser's own downloader (streams to disk, shows its own progress)
   * - Android/iOS: downloads to app storage, then opens the share sheet so the
   *   user can save it to Files or open it in any installed app
   */
  async download(
    deviceId: string,
    root: string,
    path: string,
    onProgress?: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const url = await this.getStreamUrl(deviceId, root, path);
    await this.downloadFromUrl(url, fileNameOf(path), onProgress, signal);
  }

  /**
   * Open a file in another app (formats the app can't preview).
   * - Web: a new browser tab (the browser displays or downloads it)
   * - Android/iOS: share sheet with "Open in…" / "Save to Files"
   */
  async openExternally(
    deviceId: string,
    root: string,
    path: string,
    onProgress?: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const url = await this.getStreamUrl(deviceId, root, path);
    await this.openUrlExternally(url, fileNameOf(path), onProgress, signal);
  }

  /** Download from a signed stream URL (own files or shared links). */
  async downloadFromUrl(
    url: string,
    name: string,
    onProgress?: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const downloadUrl = `${url}${url.includes('?') ? '&' : '?'}download=1`;
    if (Platform.OS === 'web') {
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    await this.saveAndShare(downloadUrl, name, onProgress, signal);
  }

  /** Open a signed stream URL in another tab/app. */
  async openUrlExternally(
    url: string,
    name: string,
    onProgress?: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<void> {
    if (Platform.OS === 'web') {
      window.open(url, '_blank', 'noopener');
      return;
    }
    await this.saveAndShare(url, name, onProgress, signal);
  }

  private async saveAndShare(
    url: string,
    name: string,
    onProgress?: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const target = `${FileSystem.cacheDirectory}${name.replace(/[\\/:*?"<>|]/g, '_')}`;
    const task = FileSystem.createDownloadResumable(url, target, {}, (p) => {
      if (onProgress && p.totalBytesExpectedToWrite > 0) {
        onProgress({
          percent: Math.round((p.totalBytesWritten / p.totalBytesExpectedToWrite) * 100),
          bytesDownloaded: p.totalBytesWritten,
          totalBytes: p.totalBytesExpectedToWrite,
        });
      }
    });
    signal?.addEventListener('abort', () => {
      void task.pauseAsync().catch(() => {});
    });

    const result = await task.downloadAsync();
    if (!result || signal?.aborted) return;
    if (result.status >= 400) {
      throw new Error(`Download failed (HTTP ${result.status})`);
    }

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(result.uri, { mimeType: mimeTypeFor(name), dialogTitle: name });
    }
  }
}

export const fileService = new FileService();
