/**
 * File Stream Controller
 * Serves signed file links created by POST /devices/:id/files/link.
 *
 * - GET /api/v1/files/stream/:token/:name[?download=1]   (Range supported)
 *
 * No Authorization header: the token in the URL is the credential. It is
 * scoped to one file, expires, and ownership is re-checked on every request,
 * so removing the device (or losing access) stops existing links.
 */

import { Controller, ForbiddenException, Get, Headers, HttpException, HttpStatus, NotFoundException, Param, Query, Res, UnauthorizedException } from '@nestjs/common';
import { Response } from 'express';
import { verifyToken } from '../auth/tokens';
import { isSessionActive } from '../auth/sessions';
import { RelayRegistry } from '../relay/relay.registry';
import { DeviceService } from './device.service';
import { toHttpException } from './device-errors';
import { streamFile } from './file-stream';
import { StorageDeviceService } from './storage-device.service';
import { validateFile } from './remote-fs.controller';
import { DatabaseService } from '../../database/database.service';
import { assertShareActive } from '../sharing/share-access';
import { ShareGoneError } from '../sharing/sharing.types';

interface FileAccessClaims {
  sub: string;
  deviceId: string;
  root: string;
  path: string;
  shareId?: string; // set for links opened through a share
  dl?: boolean; // false when the share doesn't allow downloads
  sv?: unknown; // [storageId, passwordVersion][] of protected storages unlocked when the link was made
}

@Controller('v1/files/stream')
export class FileStreamController {
  constructor(
    private deviceService: DeviceService,
    private relay: RelayRegistry,
    private db: DatabaseService,
    private storage: StorageDeviceService
  ) {}

  // :name only makes the URL end in the real file name (nicer for players and downloads)
  @Get(':token/:name')
  async stream(
    @Res() res: Response,
    @Param('token') token: string,
    @Query('download') download?: string,
    @Headers('range') rangeHeader?: string,
    @Query('preview') preview?: string
  ): Promise<void> {
    const claims = await this.verify(token);
    validateFile(claims.root, claims.path);

    try {
      await this.deviceService.assertOwnsDevice(claims.sub, claims.deviceId);
    } catch (error) {
      throw toHttpException(error);
    }

    // Links from a share stop working as soon as it is revoked or expires
    if (claims.shareId) {
      try {
        await assertShareActive(this.db, claims.shareId);
      } catch (error) {
        const body = { error: (error as Error).message, code: (error as any).code };
        throw error instanceof ShareGoneError ? new HttpException(body, HttpStatus.GONE) : new NotFoundException(body);
      }
      if (claims.dl === false && download) {
        throw new ForbiddenException({ error: 'The owner turned off downloads for this link', code: 'DOWNLOAD_DISABLED' });
      }
    } else {
      // The owner's own links stop working when a storage password is set or changed
      try {
        await this.storage.assertLinkAccess(claims.deviceId, claims.root, claims.sv);
      } catch (error) {
        throw toHttpException(error);
      }
    }

    await streamFile({
      res,
      relay: this.relay,
      deviceId: claims.deviceId,
      root: claims.root,
      path: claims.path,
      rangeHeader,
      download: !!download,
      preview: preview ? Number(preview) : undefined,
    });
  }

  private async verify(token: string): Promise<FileAccessClaims> {
    try {
      const claims = verifyToken(token, 'file-access');
      const sessionOk = typeof claims.sid !== 'string' || (await isSessionActive(claims.sid)); // signed out: links end too
      if (sessionOk && typeof claims.deviceId === 'string' && typeof claims.root === 'string' && typeof claims.path === 'string') {
        return claims as unknown as FileAccessClaims;
      }
    } catch {
      // fall through
    }
    throw new UnauthorizedException({ error: 'This link is invalid or has expired', code: 'INVALID_LINK' });
  }
}
