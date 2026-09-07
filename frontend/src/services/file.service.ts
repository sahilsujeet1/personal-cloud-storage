import axios, { AxiosInstance } from 'axios';

export interface Drive {
  id: string;
  name: string;
  size: number;
  freeSpace: number;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  modifiedAt: string;
  isProtected: boolean;
}

export interface File {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  modifiedAt: string;
  isProtected: boolean;
  parentId: string;
}

export interface FolderContents {
  folders: Folder[];
  files: File[];
}

export interface VerifyPasswordResponse {
  verified: boolean;
  token?: string;
}

export interface DownloadProgress {
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
}

class FileService {
  private api: AxiosInstance;

  constructor(api: AxiosInstance) {
    this.api = api;
  }

  async getDrives(deviceId: string): Promise<Drive[]> {
    const response = await this.api.get<{ drives: Drive[] }>(
      `/api/v1/devices/${deviceId}/drives`
    );
    return response.data.drives;
  }

  async getFolders(folderId: string): Promise<FolderContents> {
    const response = await this.api.get<FolderContents>(
      `/api/v1/folders/${folderId}/folders`
    );
    return response.data;
  }

  async verifyPassword(
    fileId: string,
    password: string
  ): Promise<VerifyPasswordResponse> {
    const response = await this.api.post<VerifyPasswordResponse>(
      `/api/v1/files/${fileId}/verify-password`,
      { password }
    );
    return response.data;
  }

  async downloadFile(
    fileId: string,
    token?: string,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<void> {
    const params = new URLSearchParams();
    if (token) {
      params.append('token', token);
    }

    const response = await this.api.get(
      `/api/v1/files/${fileId}/download${params.toString() ? `?${params.toString()}` : ''}`,
      {
        responseType: 'blob',
        onDownloadProgress: (progressEvent) => {
          if (onProgress && progressEvent.total) {
            const percent = Math.round(
              (progressEvent.loaded / progressEvent.total) * 100
            );
            onProgress({
              percent,
              bytesDownloaded: progressEvent.loaded,
              totalBytes: progressEvent.total,
            });
          }
        },
      }
    );

    // Save file (platform-specific - handled by caller)
    return response.data;
  }
}

export const fileService = new FileService(axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:3000',
}));
