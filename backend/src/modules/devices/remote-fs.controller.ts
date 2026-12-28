/**
 * Remote File System Controller
 * Browses and streams files from a device's drives through the relay.
 *
 * - GET  /api/v1/devices/:deviceId/drives
 * - GET  /api/v1/devices/:deviceId/files?root=&path=          directory listing
 * - GET  /api/v1/devices/:deviceId/files/search?root=&path=&q=  names containing every word, below path
 * - GET  /api/v1/devices/:deviceId/files/content?root=&path=  file bytes (Range supported)
 * - POST /api/v1/devices/:deviceId/files/link                 signed stream link
 * - POST /api/v1/devices/:deviceId/files/links                many signed links (thumbnails)
 * - GET  /api/v1/devices/:deviceId/shared-folders             shares + drives/folders found on the PC
 * - POST /api/v1/devices/:deviceId/shared-folders             share a folder   {path, name?}
 * - DELETE /api/v1/devices/:deviceId/shared-folders/:shareId  stop sharing a folder
 * - GET  /api/v1/devices/:deviceId/local-folders?path=        folder picker (names of sub-folders only)
 * - POST /api/v1/devices/:deviceId/files/mkdir|rename|delete|copy|move|stat   file operations
 *
 * Password-protected devices need `X-Device-Unlock: <unlock token>`; password-protected
 * storages need `X-Storage-Unlock: <token>[,<token>…]` (see StorageDeviceService).
 */

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Delete,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { signToken } from '../auth/tokens';
import { RelayRegistry } from '../relay/relay.registry';
import { DetectedLocation, DriveInfo, ListResult, SearchResult, LocalFolderListing, PropertiesResult, RelayOperation } from '../relay/relay.protocol';
import { DeviceService } from './device.service';
import { toHttpException } from './device-errors';
import { streamFile } from './file-stream';
import { DriveView, StorageDeviceService } from './storage-device.service';

const MAX_PATH_LENGTH = 4096;
// Long enough to watch a film in one sitting; each Range request re-checks ownership
export const STREAM_LINK_EXPIRY_SECONDS = 4 * 60 * 60;

const MAX_BATCH_LINKS = 500;
const SEARCH_TIMEOUT_MS = 20_000; // the agent stops itself after 10 s
const MAX_ITEMS_PER_OPERATION = 1000;
// Copying/moving/deleting large folders can take a while on the PC
const FILE_OPERATION_TIMEOUT_MS = 10 * 60 * 1000;

export interface StreamLinksResponse {
  links: Record<string, string>; // path → url relative to the API base
  expiresIn: number;
  thumbnails: boolean; // false: the computer makes no thumbnails (PCS_THUMBNAILS=off) — show icons
}

export interface StreamLinkResponse {
  url: string; // relative to the API base, e.g. /v1/files/stream/<token>/<name>
  expiresIn: number;
}

@Controller('v1/devices/:deviceId')
@UseGuards(JwtAuthGuard)
export class RemoteFsController {
  constructor(
    private deviceService: DeviceService,
    private relay: RelayRegistry,
    private storage: StorageDeviceService
  ) {}

  @Get('drives')
  async drives(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ drives: DriveView[] }> {
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      const drives = await this.relay.get(deviceId).request<DriveInfo[]>({ op: 'drives' });
      return { drives: await this.storage.describeDrives(req.user.userId, deviceId, drives, storageUnlock) };
    } catch (error) {
      throw toHttpException(error);
    }
  }

  @Get('files')
  async list(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Query('root') root: string,
    @Query('path') path = '',
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<ListResult> {
    validateLocation(root, path);
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      await this.storage.assertRootAccess(req.user.userId, deviceId, [root], storageUnlock);
      return await this.relay.get(deviceId).request<ListResult>({ op: 'list', root, path });
    } catch (error) {
      throw toHttpException(error);
    }
  }

  @Get('files/search')
  async search(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Query('root') root: string,
    @Query('path') path = '',
    @Query('q') query = '',
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<SearchResult> {
    validateLocation(root, path);
    if (typeof query !== 'string' || !query.trim() || query.length > 100) {
      throw new BadRequestException({ error: 'Enter 1 to 100 characters to search for', code: 'BAD_REQUEST' });
    }
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      await this.storage.assertRootAccess(req.user.userId, deviceId, [root], storageUnlock);
      return await this.relay.get(deviceId).request<SearchResult>({ op: 'search', root, path, query: query.trim() }, SEARCH_TIMEOUT_MS);
    } catch (error) {
      throw toHttpException(error);
    }
  }

  @Get('files/content')
  async content(
    @Request() req: any,
    @Res() res: Response,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Query('root') root: string,
    @Query('path') path: string,
    @Query('download') download?: string,
    @Headers('range') rangeHeader?: string,
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<void> {
    validateFile(root, path);
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      await this.storage.assertRootAccess(req.user.userId, deviceId, [root], storageUnlock);
    } catch (error) {
      throw toHttpException(error);
    }
    await streamFile({ res, relay: this.relay, deviceId, root, path, rangeHeader, download: !!download });
  }

  /**
   * Signed, time-limited link to one file. Media elements (<video>, <audio>,
   * <img>, PDF viewers) and browser downloads can't send an Authorization
   * header, so they use this URL instead.
   */
  @Post('files/link')
  async link(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; path?: string },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<StreamLinkResponse> {
    const root = body?.root as string;
    const path = body?.path as string;
    validateFile(root, path);

    let grants;
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      grants = await this.storage.assertRootAccess(req.user.userId, deviceId, [root], storageUnlock);
    } catch (error) {
      throw toHttpException(error);
    }

    return {
      url: signedStreamUrl(req.user.userId, deviceId, root, path, { ...(grants.length ? { sv: grants } : {}), ...sessionClaim(req) }),
      expiresIn: STREAM_LINK_EXPIRY_SECONDS,
    };
  }

  // ---- Shared-folder management -------------------------------------------

  @Get('shared-folders')
  async sharedFolders(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Headers('x-device-unlock') unlockToken?: string
  ): Promise<{ shared: DriveInfo[]; detected: DetectedLocation[] }> {
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      const agent = this.relay.get(deviceId);
      const [shared, detected] = await Promise.all([
        agent.request<DriveInfo[]>({ op: 'drives' }),
        agent.request<DetectedLocation[]>({ op: 'detect' }),
      ]);
      return { shared, detected };
    } catch (error) {
      throw toHttpException(error);
    }
  }

  @Post('shared-folders')
  async addSharedFolder(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { path?: string; name?: string },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ shared: DriveInfo[] }> {
    const path = body?.path;
    if (!path || typeof path !== 'string' || path.length > MAX_PATH_LENGTH || path.includes('\0')) {
      throw new BadRequestException({ error: 'Choose a folder to share', code: 'BAD_REQUEST' });
    }
    const name = typeof body?.name === 'string' ? body.name.slice(0, 100) : undefined;
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      // Sharing a folder inside (or around) a protected storage needs its password
      await this.storage.assertPathAccess(req.user.userId, deviceId, path, storageUnlock, 'overlap');
      const shared = await this.relay.get(deviceId).request<DriveInfo[]>({ op: 'addShare', path, name });
      return { shared };
    } catch (error) {
      throw toHttpException(error);
    }
  }

  @Delete('shared-folders/:shareId')
  async removeSharedFolder(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Param('shareId') shareId: string,
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ shared: DriveInfo[] }> {
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      await this.storage.assertRootAccess(req.user.userId, deviceId, [shareId], storageUnlock);
      const shared = await this.relay.get(deviceId).request<DriveInfo[]>({ op: 'removeShare', shareId });
      await this.storage.forgetRoot(deviceId, shareId);
      return { shared };
    } catch (error) {
      throw toHttpException(error);
    }
  }

  @Get('local-folders')
  async localFolders(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Query('path') path = '',
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<LocalFolderListing> {
    if (typeof path !== 'string' || path.length > MAX_PATH_LENGTH || path.includes('\0')) {
      throw new BadRequestException({ error: 'Invalid folder', code: 'BAD_REQUEST' });
    }
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      await this.storage.assertPathAccess(req.user.userId, deviceId, path, storageUnlock, 'inside');
      return await this.relay.get(deviceId).request<LocalFolderListing>({ op: 'localList', path });
    } catch (error) {
      throw toHttpException(error);
    }
  }

  // ---- File operations ----------------------------------------------------

  @Post('files/mkdir')
  async mkdir(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; path?: string; name?: string },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ name: string }> {
    validateLocation(body?.root, body?.path ?? '');
    return this.runOperation(req, deviceId, unlockToken, storageUnlock, {
      op: 'mkdir',
      root: body.root as string,
      path: body.path ?? '',
      name: requireName(body?.name),
    });
  }

  @Post('files/rename')
  async rename(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; path?: string; newName?: string },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ name: string }> {
    validateFile(body?.root, body?.path);
    return this.runOperation(req, deviceId, unlockToken, storageUnlock, {
      op: 'rename',
      root: body.root as string,
      path: body.path as string,
      newName: requireName(body?.newName),
    });
  }

  @Post('files/delete')
  async deleteItems(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; paths?: string[] },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ deleted: number }> {
    const paths = validatePaths(body?.root, body?.paths);
    return this.runOperation(req, deviceId, unlockToken, storageUnlock, { op: 'delete', root: body.root as string, paths });
  }

  @Post('files/copy')
  async copy(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; paths?: string[]; destRoot?: string; destPath?: string },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ names: string[] }> {
    const paths = validatePaths(body?.root, body?.paths);
    validateLocation(body?.destRoot, body?.destPath ?? '');
    return this.runOperation(req, deviceId, unlockToken, storageUnlock, {
      op: 'copy',
      root: body.root as string,
      paths,
      destRoot: body.destRoot as string,
      destPath: body.destPath ?? '',
    });
  }

  @Post('files/move')
  async move(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; paths?: string[]; destRoot?: string; destPath?: string },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<{ names: string[] }> {
    const paths = validatePaths(body?.root, body?.paths);
    validateLocation(body?.destRoot, body?.destPath ?? '');
    return this.runOperation(req, deviceId, unlockToken, storageUnlock, {
      op: 'move',
      root: body.root as string,
      paths,
      destRoot: body.destRoot as string,
      destPath: body.destPath ?? '',
    });
  }

  @Post('files/stat')
  async stat(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; paths?: string[] },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<PropertiesResult> {
    const paths = validatePaths(body?.root, body?.paths, true);
    return this.runOperation(req, deviceId, unlockToken, storageUnlock, { op: 'stat', root: body.root as string, paths });
  }

  private async runOperation<T>(
    req: any,
    deviceId: string,
    unlockToken: string | undefined,
    storageUnlock: string | undefined,
    operation: Exclude<Extract<RelayOperation, { root: string }>, { op: 'read' | 'list' | 'preview' | 'search' }>
  ): Promise<T> {
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      const roots = 'destRoot' in operation ? [operation.root, operation.destRoot] : [operation.root];
      await this.storage.assertRootAccess(req.user.userId, deviceId, roots, storageUnlock);
      return await this.relay.get(deviceId).request<T>(operation, FILE_OPERATION_TIMEOUT_MS);
    } catch (error) {
      throw toHttpException(error);
    }
  }

  /** Signed links for many files of one folder at once, e.g. image thumbnails. */
  @Post('files/links')
  async links(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { root?: string; paths?: string[] },
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ): Promise<StreamLinksResponse> {
    const root = body?.root as string;
    const paths = body?.paths;
    if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_BATCH_LINKS) {
      throw new BadRequestException({
        error: `paths must contain 1 to ${MAX_BATCH_LINKS} entries`,
        code: 'BAD_REQUEST',
      });
    }
    paths.forEach((path) => validateFile(root, path));

    let grants;
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      grants = await this.storage.assertRootAccess(req.user.userId, deviceId, [root], storageUnlock);
    } catch (error) {
      throw toHttpException(error);
    }

    const extra = { ...(grants.length ? { sv: grants } : {}), ...sessionClaim(req) };
    const links: Record<string, string> = {};
    for (const path of paths) {
      links[path] = signedStreamUrl(req.user.userId, deviceId, root, path, extra);
    }
    let thumbnails = true;
    try {
      thumbnails = !this.relay.get(deviceId).capabilities.has('no-thumbnails');
    } catch {
      // offline: the links will fail anyway
    }
    return { links, expiresIn: STREAM_LINK_EXPIRY_SECONDS, thumbnails };
  }
}

/** File links of a signed-in user end with their sign-in session (share links don't). */
const sessionClaim = (req: any) => (req.user?.sessionId ? { sid: req.user.sessionId } : {});

/** URL (relative to the API base) that streams one file without an auth header. */
export function signedStreamUrl(userId: string, deviceId: string, root: string, path: string, extra: Record<string, unknown> = {}): string {
  const token = signToken({ sub: userId, type: 'file-access', deviceId, root, path, ...extra }, STREAM_LINK_EXPIRY_SECONDS);
  const name = path.split('/').filter(Boolean).pop() || 'file';
  return `/v1/files/stream/${token}/${encodeURIComponent(name)}`;
}

export function validateLocation(root: unknown, path: unknown): void {
  if (!root || typeof root !== 'string' || typeof path !== 'string') {
    throw new BadRequestException({ error: 'root is required', code: 'BAD_REQUEST' });
  }
  if (path.length > MAX_PATH_LENGTH || path.includes('\0')) {
    throw new BadRequestException({ error: 'Invalid path', code: 'BAD_REQUEST' });
  }
}

export function validateFile(root: unknown, path: unknown): void {
  validateLocation(root, path ?? '');
  if (!path) {
    throw new BadRequestException({ error: 'path is required', code: 'BAD_REQUEST' });
  }
}

function requireName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim() || name.length > 255) {
    throw new BadRequestException({ error: 'Enter a name', code: 'INVALID_NAME' });
  }
  return name;
}

/** Validates a non-empty list of item paths in one share. */
function validatePaths(root: unknown, paths: unknown, allowRoot = false): string[] {
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_ITEMS_PER_OPERATION) {
    throw new BadRequestException({
      error: `Select 1 to ${MAX_ITEMS_PER_OPERATION} items`,
      code: 'BAD_REQUEST',
    });
  }
  for (const path of paths) {
    if (allowRoot) validateLocation(root, path);
    else validateFile(root, path);
  }
  return paths as string[];
}
