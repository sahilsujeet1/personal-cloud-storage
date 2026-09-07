/**
 * Storage Module Types
 * TypeScript interfaces for file and folder access
 */

// Database Models

export interface Folder {
  id: string;
  driveId: string;
  parentFolderId?: string;
  folderName: string;
  folderPath: string;
  isPasswordProtected: boolean;
  passwordHash?: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}

export interface File {
  id: string;
  folderId: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  mimeType?: string;
  isPasswordProtected: boolean;
  passwordHash?: string;
  fileHash?: string;
  lastModifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}

// Request/Response DTOs

export interface ListFoldersRequest {
  limit?: number; // default 20
  offset?: number; // default 0
}

export interface FolderResponse {
  id: string;
  name: string;
  path: string;
  isPasswordProtected: boolean;
  requiresPassword: boolean;
  parentFolderId?: string;
  breadcrumbs?: string[];
}

export interface ListFoldersResponse {
  folders: FolderResponse[];
  total: number;
  hasMore: boolean;
}

export interface ListFilesRequest {
  limit?: number; // default 20
  offset?: number; // default 0
  sort?: 'name_asc' | 'name_desc' | 'size_asc' | 'size_desc' | 'modified_asc' | 'modified_desc';
  mimeType?: string; // Filter by MIME type (e.g., "image/*", "video/*")
}

export interface FileResponse {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType?: string;
  lastModified?: Date;
  isPasswordProtected: boolean;
  requiresPassword: boolean;
}

export interface ListFilesResponse {
  files: FileResponse[];
  total: number;
  hasMore: boolean;
}

export interface DownloadFileRequest {
  password?: string; // Required if file is password-protected
}

export interface DownloadZipRequest {
  fileIds: string[];
}

export interface SearchRequest {
  query: string; // Search term
  mimeType?: string; // Filter by MIME type
  limit?: number; // default 100
  offset?: number; // default 0
}

export interface SearchResult {
  fileId: string;
  fileName: string;
  filePath: string;
  mimeType?: string;
  sizeBytes: number;
}

export interface SearchResponse {
  results: SearchResult[];
  total: number;
  hasMore: boolean;
}

// Pagination

export interface PaginationOptions {
  limit: number;
  offset: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  hasMore: boolean;
}

// Custom error types

export class StorageError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'StorageError';
  }
}

export class FolderNotFoundError extends StorageError {
  constructor(folderId: string) {
    super(`Folder not found: ${folderId}`, 'FOLDER_NOT_FOUND');
  }
}

export class FileNotFoundError extends StorageError {
  constructor(fileId: string) {
    super(`File not found: ${fileId}`, 'FILE_NOT_FOUND');
  }
}

export class PasswordRequiredError extends StorageError {
  constructor() {
    super('Password required to access this file or folder', 'PASSWORD_REQUIRED');
  }
}

export class InvalidPasswordError extends StorageError {
  constructor() {
    super('Invalid password', 'INVALID_PASSWORD');
  }
}

export class PermissionDeniedError extends StorageError {
  constructor(message = 'Permission denied') {
    super(message, 'PERMISSION_DENIED');
  }
}

export class FileSizeLimitError extends StorageError {
  constructor(maxSize: number) {
    super(
      `File size exceeds maximum limit of ${maxSize / 1024 / 1024 / 1024}GB`,
      'FILE_SIZE_LIMIT_EXCEEDED'
    );
  }
}

export class InvalidRangeError extends StorageError {
  constructor() {
    super('Invalid byte range request', 'INVALID_RANGE');
  }
}
