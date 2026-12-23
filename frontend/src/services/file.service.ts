import { Platform } from 'react-native';
import { api } from './api';
import { deviceService } from './device.service';

export interface Drive {
  id: string;
  name: string;
  totalBytes: number;
  freeBytes: number;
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

/** Join remote path segments ("Photos", "2026") into "Photos/2026". */
export function joinPath(segments: string[]): string {
  return segments.join('/');
}

class FileService {
  async getDrives(deviceId: string): Promise<Drive[]> {
    const response = await api.get<{ drives: Drive[] }>(`/v1/devices/${deviceId}/drives`, {
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data.drives;
  }

  async list(deviceId: string, root: string, path: string): Promise<Listing> {
    const response = await api.get<Listing>(`/v1/devices/${deviceId}/files`, {
      params: { root, path },
      headers: deviceService.unlockHeaders(deviceId),
    });
    return response.data;
  }

  /**
   * Download a file through the relay.
   * Web: saves via the browser. Native: returns the Blob (saving to device
   * storage needs expo-file-system, not yet added).
   */
  async downloadFile(
    deviceId: string,
    root: string,
    path: string,
    onProgress?: (progress: DownloadProgress) => void,
    signal?: AbortSignal
  ): Promise<Blob> {
    const response = await api.get<Blob>(`/v1/devices/${deviceId}/files/content`, {
      params: { root, path, download: 1 },
      signal,
      headers: deviceService.unlockHeaders(deviceId),
      responseType: 'blob',
      timeout: 0, // large files can take a while
      onDownloadProgress: (event) => {
        if (onProgress && event.total) {
          onProgress({
            percent: Math.round((event.loaded / event.total) * 100),
            bytesDownloaded: event.loaded,
            totalBytes: event.total,
          });
        }
      },
    });

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = path.split('/').pop() || 'download';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }

    return response.data;
  }
}

export const fileService = new FileService();
