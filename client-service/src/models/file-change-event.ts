export type FileChangeType = 'created' | 'modified' | 'deleted';

export interface FileChangeEvent {
  id: string;
  deviceId: string;
  type: FileChangeType;
  path: string;
  timestamp: number;
  size?: number;
  modifiedAt?: string;
  hash?: string;
  isDirectory: boolean;
}

export interface QueuedEvent {
  id: string;
  event: FileChangeEvent;
  attempts: number;
  lastAttemptAt?: number;
  createdAt: number;
  expiresAt: number;
}
