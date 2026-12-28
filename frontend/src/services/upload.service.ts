import { api } from './api';
import { deviceService } from './device.service';

export type ServerUploadStatus = 'active' | 'paused' | 'completed' | 'cancelled';

/** An upload as recorded by the server (also the history). */
export interface UploadSummary {
  id: string;
  deviceId: string;
  deviceName: string;
  root: string;
  path: string;
  name: string;
  size: number;
  chunkSize: number;
  receivedBytes: number;
  status: ServerUploadStatus;
  finalName: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface UploadSession {
  upload: UploadSummary;
  chunkSize: number;
  received: number[]; // chunk indexes the computer already has
}

/** Chunk body: a Blob slice (web) or base64 text (phones). */
export type ChunkBody = { kind: 'binary'; data: Blob | ArrayBuffer } | { kind: 'base64'; data: string };

class UploadService {
  /** @param replace overwrite a file with the same name (otherwise it is saved as "name (1)") */
  async start(deviceId: string, root: string, path: string, name: string, size: number, replace = false): Promise<UploadSession> {
    const response = await api.post<UploadSession>(
      `/v1/devices/${deviceId}/uploads`,
      { root, path, name, size, ...(replace ? { replace: true } : {}) },
      { headers: deviceService.unlockHeaders(deviceId) }
    );
    return response.data;
  }

  async sendChunk(
    deviceId: string,
    uploadId: string,
    index: number,
    body: ChunkBody,
    options: { signal?: AbortSignal; onProgress?: (loaded: number) => void } = {}
  ): Promise<{ receivedBytes: number }> {
    const headers: Record<string, string> = {
      ...deviceService.unlockHeaders(deviceId),
      'Content-Type': body.kind === 'binary' ? 'application/octet-stream' : 'text/plain',
    };
    if (body.kind === 'base64') headers['X-Chunk-Encoding'] = 'base64';
    // Same URL for every chunk of an upload: the browser's CORS preflight is cached after the first
    headers['X-Chunk-Index'] = String(index);
    const response = await api.put<{ receivedBytes: number }>(`/v1/uploads/${uploadId}/chunks`, body.data, {
      headers,
      signal: options.signal,
      timeout: 0, // big chunks on slow links
      onUploadProgress: options.onProgress ? (event) => options.onProgress!(event.loaded) : undefined,
      transformRequest: [(data) => data], // send the Blob / text as is
    });
    return response.data;
  }

  async resume(deviceId: string, uploadId: string): Promise<UploadSession> {
    const response = await api.post<UploadSession>(`/v1/uploads/${uploadId}/resume`, {}, { headers: deviceService.unlockHeaders(deviceId) });
    return response.data;
  }

  async pause(uploadId: string, error?: string): Promise<void> {
    await api.post(`/v1/uploads/${uploadId}/pause`, error ? { error } : {});
  }

  async complete(deviceId: string, uploadId: string): Promise<UploadSummary> {
    const response = await api.post<UploadSummary>(`/v1/uploads/${uploadId}/complete`, {}, { headers: deviceService.unlockHeaders(deviceId) });
    return response.data;
  }

  async cancel(uploadId: string): Promise<void> {
    await api.delete(`/v1/uploads/${uploadId}`);
  }

  async history(): Promise<UploadSummary[]> {
    const response = await api.get<UploadSummary[]>('/v1/uploads');
    return response.data;
  }

  async clearFinished(): Promise<void> {
    await api.delete('/v1/uploads');
  }
}

export const uploadService = new UploadService();
