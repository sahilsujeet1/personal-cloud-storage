/**
 * Storage Controller
 * TDD Implementation: SPECS.md → Module 6 → Storage Access Service
 *
 * REST API endpoints for:
 * - Folder listing with pagination (Spec 6.1)
 * - File listing with filtering and sorting (Spec 6.2)
 * - File streaming and downloads (Spec 6.3)
 * - Batch ZIP downloads (Spec 6.4)
 * - Full-text file search (Spec 6.5)
 *
 * All endpoints require JWT authentication via @UseGuards(JwtAuthGuard)
 */

import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { FileAccessService } from './file-access.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ListFoldersRequest, ListFilesRequest, SearchRequest } from './storage.types';

// DTO: ZIP download request
export interface DownloadZipRequest {
  fileIds: string[];
}

@Controller('/api/v1/storage')
@UseGuards(JwtAuthGuard)
export class StorageController {
  constructor(private fileAccessService: FileAccessService) {}

  /**
   * GET /api/v1/storage/folders/:folderId
   * List subfolders in a parent folder
   * SPEC: SPECS.md → Module 6 → Spec 6.1
   *
   * Query params:
   * - limit: number (default 20, max 100)
   * - offset: number (default 0)
   *
   * @returns { folders: FolderResponse[], total: number, hasMore: boolean }
   */
  @Get('/folders/:folderId')
  async listFolders(
    @Request() req: any,
    @Param('folderId') folderId: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number
  ) {
    const userId = req.user?.userId;
    const request: ListFoldersRequest = {
      limit: limit ? parseInt(String(limit)) : undefined,
      offset: offset ? parseInt(String(offset)) : undefined,
    };

    return this.fileAccessService.listFolders(userId, folderId, request);
  }

  /**
   * GET /api/v1/storage/folders/:folderId/files
   * List files in a folder
   * SPEC: SPECS.md → Module 6 → Spec 6.2
   *
   * Query params:
   * - limit: number (default 20, max 100)
   * - offset: number (default 0)
   * - mimeType: string (optional, e.g. "image/*", "text/plain")
   * - sort: string (default "name_asc", options: name_asc/desc, size_asc/desc, modified_asc/desc)
   *
   * @returns { files: FileResponse[], total: number, hasMore: boolean }
   */
  @Get('/folders/:folderId/files')
  async listFiles(
    @Request() req: any,
    @Param('folderId') folderId: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('mimeType') mimeType?: string,
    @Query('sort') sort?: string
  ) {
    const userId = req.user?.userId;
    const request: ListFilesRequest = {
      limit: limit ? parseInt(String(limit)) : undefined,
      offset: offset ? parseInt(String(offset)) : undefined,
      mimeType,
      sort: sort as any,
    };

    return this.fileAccessService.listFiles(userId, folderId, request);
  }

  /**
   * GET /api/v1/storage/files/:fileId/download
   * Download file with streaming
   * SPEC: SPECS.md → Module 6 → Spec 6.3
   *
   * Query params:
   * - password: string (optional, for password-protected files)
   *
   * Headers:
   * - Range: bytes=start-end (optional, for resumable downloads)
   *
   * @returns File stream with proper headers
   * @throws FileNotFoundError if file doesn't exist
   * @throws PermissionDeniedError if user doesn't have READ permission
   * @throws PasswordRequiredError if password-protected and not provided
   * @throws InvalidPasswordError if wrong password
   */
  @Get('/files/:fileId/download')
  async downloadFile(
    @Request() req: any,
    @Res() res: Response,
    @Param('fileId') fileId: string,
    @Query('password') password?: string
  ) {
    const userId = req.user?.userId;

    // TODO: Parse Range header for resumable downloads
    // const rangeHeader = req.headers.range;

    const result = await this.fileAccessService.downloadFile(userId, fileId, password);

    // Set response headers
    Object.entries(result.headers).forEach(([key, value]) => {
      res.setHeader(key, value);
    });

    // Stream file to response
    result.stream.pipe(res);
  }

  /**
   * POST /api/v1/storage/zip
   * Download multiple files as ZIP archive
   * SPEC: SPECS.md → Module 6 → Spec 6.4
   *
   * Body:
   * ```json
   * {
   *   "fileIds": ["file-id-1", "file-id-2", ...]
   * }
   * ```
   *
   * @returns ZIP stream
   * @throws FileSizeLimitError if total size exceeds 2GB
   * @throws FileNotFoundError if any file doesn't exist
   * @throws PermissionDeniedError if user doesn't have access to some files
   */
  @Post('/zip')
  @HttpCode(HttpStatus.OK)
  async downloadZip(
    @Request() req: any,
    @Res() res: Response,
    @Body() body: DownloadZipRequest
  ) {
    const userId = req.user?.userId;
    const fileIds = body.fileIds || [];

    const result = await this.fileAccessService.downloadZip(userId, fileIds);

    // Set response headers
    Object.entries(result.headers).forEach(([key, value]) => {
      res.setHeader(key, value);
    });

    // Stream ZIP to response
    result.stream.pipe(res);
  }

  /**
   * GET /api/v1/storage/search
   * Full-text search files by name and MIME type
   * SPEC: SPECS.md → Module 6 → Spec 6.5
   *
   * Query params:
   * - query: string (required, search term)
   * - driveId: string (required, drive to search in)
   * - mimeType: string (optional, filter by file type)
   * - limit: number (default 100, max 100)
   * - offset: number (default 0)
   *
   * @returns { results: SearchResult[], total: number, hasMore: boolean }
   */
  @Get('/search')
  async search(
    @Request() req: any,
    @Query('query') query: string,
    @Query('driveId') driveId: string,
    @Query('mimeType') mimeType?: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number
  ) {
    const userId = req.user?.userId;
    const request: SearchRequest = {
      query,
      mimeType,
      limit: limit ? parseInt(String(limit)) : undefined,
      offset: offset ? parseInt(String(offset)) : undefined,
    };

    return this.fileAccessService.search(userId, driveId, request);
  }
}
