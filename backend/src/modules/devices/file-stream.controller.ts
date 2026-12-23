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

import { Controller, Get, Headers, Param, Query, Res, UnauthorizedException } from '@nestjs/common';
import { Response } from 'express';
import { verifyToken } from '../auth/tokens';
import { RelayRegistry } from '../relay/relay.registry';
import { DeviceService } from './device.service';
import { toHttpException } from './device-errors';
import { streamFile } from './file-stream';
import { validateFile } from './remote-fs.controller';

interface FileAccessClaims {
  sub: string;
  deviceId: string;
  root: string;
  path: string;
}

@Controller('v1/files/stream')
export class FileStreamController {
  constructor(
    private deviceService: DeviceService,
    private relay: RelayRegistry
  ) {}

  // :name only makes the URL end in the real file name (nicer for players and downloads)
  @Get(':token/:name')
  async stream(
    @Res() res: Response,
    @Param('token') token: string,
    @Query('download') download?: string,
    @Headers('range') rangeHeader?: string
  ): Promise<void> {
    const claims = this.verify(token);
    validateFile(claims.root, claims.path);

    try {
      await this.deviceService.assertOwnsDevice(claims.sub, claims.deviceId);
    } catch (error) {
      throw toHttpException(error);
    }

    await streamFile({
      res,
      relay: this.relay,
      deviceId: claims.deviceId,
      root: claims.root,
      path: claims.path,
      rangeHeader,
      download: !!download,
    });
  }

  private verify(token: string): FileAccessClaims {
    try {
      const claims = verifyToken(token, 'file-access');
      if (typeof claims.deviceId === 'string' && typeof claims.root === 'string' && typeof claims.path === 'string') {
        return claims as unknown as FileAccessClaims;
      }
    } catch {
      // fall through
    }
    throw new UnauthorizedException({ error: 'This link is invalid or has expired', code: 'INVALID_LINK' });
  }
}
