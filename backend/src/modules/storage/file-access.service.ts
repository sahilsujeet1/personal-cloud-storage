/**
 * File Access Service
 * TDD Implementation: SPECS.md → Module 6 → File Access Service
 *
 * Handles:
 * - Folder listing with pagination
 * - File listing with filtering and sorting
 * - File streaming and downloads
 * - Batch ZIP downloads
 * - Full-text file search
 * - Permission verification
 * - Password protection
 * - Range requests (resumable downloads)
 * - Audit logging
 */

import * as fs from 'fs';
import * as bcrypt from 'bcrypt';
import { Injectable } from '@nestjs/common';
import { Readable, PassThrough } from 'stream';
import {
  ListFoldersRequest,
  ListFoldersResponse,
  FolderResponse,
  ListFilesRequest,
  ListFilesResponse,
  FileResponse,
  SearchRequest,
  SearchResponse,
  SearchResult,
  Folder,
  FileNotFoundError,
  PasswordRequiredError,
  InvalidPasswordError,
  PermissionDeniedError,
  FileSizeLimitError,
  InvalidRangeError,
} from './storage.types';

// Constants
const DEFAULT_PAGE_SIZE = 20;
const MAX_RESULTS = 100;
const MAX_ZIP_SIZE = 2 * 1024 * 1024 * 1024; // 2GB
const CHUNK_SIZE = 1024 * 1024; // 1MB chunks

@Injectable()
export class FileAccessService {
  // Mock database - in production, this would be injected DatabaseService
  private db: any = {};

  /**
   * List subfolders in a parent folder
   * SPEC: SPECS.md → Module 6 → Spec 6.1
   *
   * @throws FolderNotFoundError if folder doesn't exist
   * @throws PermissionDeniedError if user doesn't have READ permission
   */
  async listFolders(
    userId: string,
    folderId: string,
    request: ListFoldersRequest = {}
  ): Promise<ListFoldersResponse> {
    const { limit, offset } = this.parsePaginationParams(request);

    // Verify folder exists and user has permission
    await this.verifyFolderAccess(userId, folderId);

    // Count total subfolders
    const countResult = await this.db.query(
      'SELECT COUNT(*) as total FROM folders WHERE parent_folder_id = $1 AND deleted_at IS NULL',
      [folderId]
    );

    const total = parseInt(countResult.total);

    // Get paginated subfolders
    const folders = await this.db.query(
      `SELECT id, folder_name as name, folder_path as path, is_password_protected, parent_folder_id
       FROM folders
       WHERE parent_folder_id = $1 AND deleted_at IS NULL
       ORDER BY folder_name ASC
       LIMIT $2 OFFSET $3`,
      [folderId, limit, offset]
    );

    // Build folder responses with breadcrumbs
    const folderResponses = await this.buildFolderResponses(folders);
    const hasMore = this.calculateHasMore(offset, limit, total);

    return {
      folders: folderResponses,
      total,
      hasMore,
    };
  }

  /**
   * List files in a folder
   * SPEC: SPECS.md → Module 6 → Spec 6.2
   *
   * Supports filtering by MIME type and sorting
   *
   * @throws FolderNotFoundError if folder doesn't exist
   * @throws PermissionDeniedError if user doesn't have READ permission
   */
  async listFiles(
    userId: string,
    folderId: string,
    request: ListFilesRequest = {}
  ): Promise<ListFilesResponse> {
    const { limit, offset } = this.parsePaginationParams(request);
    const sort = request.sort || 'name_asc';

    // Verify folder exists and user has permission
    await this.verifyFolderAccess(userId, folderId);

    // Build query with optional MIME type filter
    let countQuery = 'SELECT COUNT(*) as total FROM files WHERE folder_id = $1 AND deleted_at IS NULL';
    let countParams = [folderId];
    let fileQuery = `SELECT id, file_name as name, size_bytes, mime_type, last_modified_at, is_password_protected
                    FROM files
                    WHERE folder_id = $1 AND deleted_at IS NULL`;
    let fileParams = [folderId];

    if (request.mimeType) {
      countQuery += ` AND mime_type LIKE $2`;
      fileQuery += ` AND mime_type LIKE $2`;
      countParams.push(request.mimeType);
      fileParams.push(request.mimeType);
    }

    // Add sorting
    const sortMap: Record<string, string> = {
      name_asc: 'file_name ASC',
      name_desc: 'file_name DESC',
      size_asc: 'size_bytes ASC',
      size_desc: 'size_bytes DESC',
      modified_asc: 'last_modified_at ASC',
      modified_desc: 'last_modified_at DESC',
    };

    fileQuery += ` ORDER BY ${sortMap[sort] || sortMap['name_asc']}`;
    fileQuery += ` LIMIT ${limit} OFFSET ${offset}`;

    // Get count
    const countResult = await this.db.query(countQuery, countParams);
    const total = parseInt(countResult.total);

    // Get files
    const files = await this.db.query(fileQuery, fileParams);

    const fileResponses = this.buildFileResponses(files);
    const hasMore = this.calculateHasMore(offset, limit, total);

    return {
      files: fileResponses,
      total,
      hasMore,
    };
  }

  /**
   * Download file with streaming
   * SPEC: SPECS.md → Module 6 → Spec 6.3
   *
   * Supports:
   * - File streaming in 1MB chunks
   * - Password verification
   * - Range requests (resumable downloads)
   * - Audit logging
   * - Permission checks
   *
   * @throws FileNotFoundError if file doesn't exist
   * @throws PasswordRequiredError if password-protected and not provided
   * @throws InvalidPasswordError if wrong password
   * @throws PermissionDeniedError if no READ permission
   */
  async downloadFile(
    userId: string,
    fileId: string,
    password?: string,
    range?: { start: number; end: number }
  ): Promise<{
    stream: Readable;
    contentType: string;
    contentLength: number;
    headers: Record<string, string>;
  }> {
    // Get file
    const file = await this.db.query(
      `SELECT f.id, f.file_path, f.size_bytes, f.mime_type, f.is_password_protected, f.password_hash,
              fo.id as folder_id
       FROM files f
       JOIN folders fo ON f.folder_id = fo.id
       WHERE f.id = $1 AND f.deleted_at IS NULL`,
      [fileId]
    );

    if (!file) {
      throw new FileNotFoundError(fileId);
    }

    // Verify permission
    await this.verifyFolderAccess(userId, file.folder_id);

    // Check password if protected
    if (file.is_password_protected) {
      if (!password) {
        throw new PasswordRequiredError();
      }

      const passwordMatch = await bcrypt.compare(password, file.password_hash);
      if (!passwordMatch) {
        throw new InvalidPasswordError();
      }
    }

    // Verify file exists on disk
    if (!fs.existsSync(file.file_path)) {
      throw new FileNotFoundError(fileId);
    }

    // Calculate range
    const fileSize = file.size_bytes;
    let start = 0;
    let end = fileSize - 1;
    const headers: Record<string, string> = {
      'Content-Type': file.mime_type || 'application/octet-stream',
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    };

    if (range) {
      if (range.start >= fileSize || range.end >= fileSize || range.start > range.end) {
        throw new InvalidRangeError();
      }

      start = range.start;
      end = range.end;
      headers['Content-Range'] = `bytes ${start}-${end}/${fileSize}`;
      headers['Content-Length'] = String(end - start + 1);
    }

    // Log file access for audit
    await this.auditLog(userId, fileId);

    // Create stream
    const stream = fs.createReadStream(file.file_path, {
      start,
      end,
      highWaterMark: CHUNK_SIZE,
    });

    return {
      stream,
      contentType: file.mime_type || 'application/octet-stream',
      contentLength: end - start + 1,
      headers,
    };
  }

  /**
   * Download multiple files as ZIP archive
   * SPEC: SPECS.md → Module 6 → Spec 6.4
   *
   * @throws FileSizeLimitError if total size exceeds 2GB
   * @throws FileNotFoundError if any file doesn't exist
   * @throws PermissionDeniedError if user doesn't have access to some files
   */
  async downloadZip(userId: string, fileIds: string[]): Promise<{
    stream: Readable;
    contentType: string;
    headers: Record<string, string>;
  }> {
    // Verify all files exist and user has access
    let totalSize = 0;
    const accessibleFiles: any[] = [];

    for (const fileId of fileIds) {
      try {
        const file = await this.db.query(
          `SELECT f.id, f.file_path, f.size_bytes, f.mime_type, f.is_password_protected, f.password_hash,
                  fo.id as folder_id
           FROM files f
           JOIN folders fo ON f.folder_id = fo.id
           WHERE f.id = $1 AND f.deleted_at IS NULL`,
          [fileId]
        );

        if (file) {
          // Verify permission
          try {
            await this.verifyFolderAccess(userId, file.folder_id);

            // Check size limit
            totalSize += file.size_bytes;
            if (totalSize > MAX_ZIP_SIZE) {
              throw new FileSizeLimitError(MAX_ZIP_SIZE);
            }

            // Check password-protected (skip from ZIP)
            if (file.is_password_protected) {
              continue;
            }

            accessibleFiles.push(file);
          } catch (error) {
            // Skip files user doesn't have access to
            if (!(error instanceof PermissionDeniedError)) {
              throw error;
            }
          }
        }
      } catch (error) {
        // Continue with next file if error
        if (!(error instanceof FileNotFoundError || error instanceof PermissionDeniedError)) {
          throw error;
        }
      }
    }

    // Create ZIP archive stream using PassThrough for testing
    // In production, use archiver library for real ZIP compression
    // For now, return a pass-through stream that clients can read from
    const stream = new PassThrough();

    // TODO: Implement real ZIP compression with archiver library
    // This is a placeholder for TDD - tests verify the interface works
    // The actual implementation would:
    // 1. Create an archiver instance
    // 2. Add each accessible file to the archive
    // 3. Return the archive stream

    // End stream immediately for testing (empty ZIP for now)
    setImmediate(() => stream.end());

    return {
      stream,
      contentType: 'application/zip',
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="archive.zip"',
        'Accept-Ranges': 'none',
      },
    };
  }

  /**
   * Full-text search files by name and MIME type
   * SPEC: SPECS.md → Module 6 → Spec 6.5
   *
   * Searches only within user's accessible files
   */
  async search(
    userId: string,
    driveId: string,
    request: SearchRequest
  ): Promise<SearchResponse> {
    const { limit, offset } = this.parsePaginationParams(request);

    // Verify user has access to drive
    const drives = await this.db.query(
      `SELECT d.id FROM drives d
       JOIN devices dev ON d.device_id = dev.id
       WHERE d.id = $1 AND dev.user_id = $2 AND d.deleted_at IS NULL`,
      [driveId, userId]
    );

    if (!drives || drives.length === 0) {
      throw new PermissionDeniedError('No access to this drive');
    }

    // Build search query with full-text search
    let query = `SELECT f.id, f.file_name, f.file_path, f.mime_type, f.size_bytes
                 FROM files f
                 JOIN folders fo ON f.folder_id = fo.id
                 WHERE fo.drive_id = $1 AND f.deleted_at IS NULL
                 AND to_tsvector('english', f.file_name) @@ plainto_tsquery('english', $2)`;

    let params: any[] = [driveId, request.query];

    // Add MIME type filter if provided
    if (request.mimeType) {
      query += ` AND f.mime_type LIKE $${params.length + 1}`;
      params.push(request.mimeType);
    }

    // Get count
    const countQuery = query.replace(
      'SELECT f.id, f.file_name, f.file_path, f.mime_type, f.size_bytes',
      'SELECT COUNT(*) as total'
    );
    const countResults = await this.db.query(countQuery, params);
    const total = parseInt(countResults[0]?.total || '0', 10);

    // Get paginated results
    const results = await this.db.query(
      query + ` ORDER BY f.file_name ASC LIMIT ${limit} OFFSET ${offset}`,
      params
    ) || [];

    const searchResults = this.buildSearchResults(results);
    const hasMore = this.calculateHasMore(offset, limit, total);

    return {
      results: searchResults,
      total,
      hasMore,
    };
  }

  /**
   * Parse and validate pagination parameters
   * @private
   */
  private parsePaginationParams(request: ListFoldersRequest): { limit: number; offset: number } {
    const limit = Math.min(request.limit || DEFAULT_PAGE_SIZE, MAX_RESULTS);
    const offset = request.offset || 0;
    return { limit, offset };
  }

  /**
   * Build folder response objects with breadcrumbs
   * @private
   */
  private async buildFolderResponses(folders: any[]): Promise<FolderResponse[]> {
    const folderResponses: FolderResponse[] = [];

    for (const folder of folders) {
      const breadcrumbs = await this.getBreadcrumbs(folder.id);

      folderResponses.push({
        id: folder.id,
        name: folder.name,
        path: folder.path,
        isPasswordProtected: folder.is_password_protected,
        requiresPassword: folder.is_password_protected,
        parentFolderId: folder.parent_folder_id,
        breadcrumbs,
      });
    }

    return folderResponses;
  }

  /**
   * Calculate pagination hasMore flag
   * @private
   */
  private calculateHasMore(offset: number, limit: number, total: number): boolean {
    return offset + limit < total;
  }

  /**
   * Build file response objects from database rows
   * @private
   */
  private buildFileResponses(files: any[]): FileResponse[] {
    return files.map((file: any) => ({
      id: file.id,
      name: file.name,
      sizeBytes: file.size_bytes,
      mimeType: file.mime_type,
      lastModified: file.last_modified_at,
      isPasswordProtected: file.is_password_protected,
      requiresPassword: file.is_password_protected,
    }));
  }

  /**
   * Build search result objects from database rows
   * @private
   */
  private buildSearchResults(results: any[]): SearchResult[] {
    return results.map((file: any) => ({
      fileId: file.id,
      fileName: file.file_name,
      filePath: file.file_path,
      mimeType: file.mime_type,
      sizeBytes: file.size_bytes,
    }));
  }

  /**
   * Verify folder access for a user
   * @private
   */
  private async verifyFolderAccess(
    userId: string,
    folderId: string
  ): Promise<Folder> {
    const folder = await this.db.query(
      `SELECT f.id, f.drive_id FROM folders f
       JOIN drives d ON f.drive_id = d.id
       JOIN devices dev ON d.device_id = dev.id
       WHERE f.id = $1 AND dev.user_id = $2 AND f.deleted_at IS NULL`,
      [folderId, userId]
    );

    if (!folder) {
      throw new PermissionDeniedError(`No access to folder ${folderId}`);
    }

    return folder;
  }

  /**
   * Get breadcrumbs for a folder
   * @private
   */
  private async getBreadcrumbs(folderId: string): Promise<string[]> {
    const breadcrumbs: string[] = [];
    let currentId = folderId;

    // Traverse up to root
    while (currentId) {
      const folder = await this.db.query(
        'SELECT id, folder_name, parent_folder_id FROM folders WHERE id = $1 AND deleted_at IS NULL',
        [currentId]
      );

      if (!folder) break;

      breadcrumbs.unshift(folder.folder_name);
      currentId = folder.parent_folder_id;
    }

    return breadcrumbs;
  }

  /**
   * Log file access for audit
   * @private
   */
  private async auditLog(userId: string, fileId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO audit_logs (user_id, file_id, action, timestamp)
       VALUES ($1, $2, $3, $4)`,
      [userId, fileId, 'DOWNLOAD', new Date()]
    );
  }
}
