import { Platform } from 'react-native';
import { api, getApiUrl } from './api';
import { deviceService } from './device.service';

export type ShareAccess = 'restricted' | 'anyone';

export interface ShareItem {
  root: string;
  path: string;
  name: string;
  type: 'file' | 'dir';
}

export interface ShareSummary {
  id: string;
  token: string;
  url: string;
  title: string;
  deviceId: string;
  access: ShareAccess;
  allowDownload: boolean;
  expiresAt: string | null;
  createdAt: string;
  items: ShareItem[];
  recipients: string[];
}

export interface ReceivedShare {
  token: string;
  url: string;
  title: string;
  ownerName: string;
  createdAt: string;
  expiresAt: string | null;
  itemCount: number;
}

export interface PublicShareView {
  title: string;
  ownerName: string;
  access: ShareAccess;
  allowDownload: boolean;
  expiresAt: string | null;
  isOwner: boolean;
  deviceOnline: boolean;
  items: { index: number; name: string; type: 'file' | 'dir' }[];
}

export interface ShareOptions {
  access: ShareAccess;
  emails: string[];
  allowDownload: boolean;
  expiresInDays: number | null;
}

/** Link to a share's viewer page; on web it uses the address this app was opened from. */
export function shareLink(share: { token: string; url: string }): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/s/${share.token}`;
  }
  return share.url;
}

class SharingService {
  private links = new Map<string, { url: string; expiresAt: number }>();

  // ---- owner ----

  async create(deviceId: string, items: ShareItem[], options: ShareOptions): Promise<{ share: ShareSummary; emailed: boolean }> {
    const response = await api.post('/v1/shares', { deviceId, items, ...options }, { headers: deviceService.unlockHeaders(deviceId) });
    return response.data;
  }

  async update(id: string, options: Partial<ShareOptions>): Promise<{ share: ShareSummary; emailed: boolean }> {
    const response = await api.patch(`/v1/shares/${id}`, options);
    return response.data;
  }

  async revoke(id: string): Promise<void> {
    await api.delete(`/v1/shares/${id}`);
  }

  async listMine(): Promise<ShareSummary[]> {
    return (await api.get<ShareSummary[]>('/v1/shares')).data;
  }

  async listReceived(): Promise<ReceivedShare[]> {
    return (await api.get<ReceivedShare[]>('/v1/shares/received')).data;
  }

  // ---- link holders ----

  async view(token: string): Promise<PublicShareView> {
    return (await api.get<PublicShareView>(`/v1/shared/${encodeURIComponent(token)}`)).data;
  }

  async list(token: string, index: number, path: string) {
    const response = await api.get(`/v1/shared/${encodeURIComponent(token)}/items/${index}/files`, { params: { path } });
    return response.data as { path: string; entries: { name: string; type: 'file' | 'dir'; size: number; modifiedAt: string }[]; truncated: boolean };
  }

  /** Signed stream URL for a shared file (or a file inside a shared folder). */
  async getLink(token: string, index: number, path = ''): Promise<string> {
    const key = `${token}\n${index}\n${path}`;
    const cached = this.links.get(key);
    if (cached && cached.expiresAt - Date.now() > 10 * 60 * 1000) return cached.url;
    const response = await api.post<{ url: string; expiresIn: number }>(`/v1/shared/${encodeURIComponent(token)}/link`, { index, path });
    const url = `${getApiUrl()}${response.data.url}`;
    this.links.set(key, { url, expiresAt: Date.now() + response.data.expiresIn * 1000 });
    return url;
  }
}

export const sharingService = new SharingService();
