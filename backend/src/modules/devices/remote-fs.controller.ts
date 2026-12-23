/**
 * Remote File System Controller
 * Browses and streams files from a device's drives through the relay.
 *
 * - GET  /api/v1/devices/:deviceId/drives
 * - GET  /api/v1/devices/:deviceId/files?root=&path=          directory listing
 * - GET  /api/v1/devices/:deviceId/files/content?root=&path=  file bytes (Range supported)
 * - POST /api/v1/devices/:deviceId/files/link                 signed stream link
 *
 * Password-protected devices need `X-Device-Unlock: <unlock token>`.
 * Files are read-only in this version.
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
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { signToken } from '../auth/tokens';
import { RelayRegistry } from '../relay/relay.registry';
import { DriveInfo, ListResult } from '../relay/relay.protocol';
import { DeviceService } from './device.service';
import { toHttpException } from './device-errors';
import { streamFile } from './file-stream';

const MAX_PATH_LENGTH = 4096;
// Long enough to watch a film in one sitting; each Range request re-checks ownership
export const STREAM_LINK_EXPIRY_SECONDS = 4 * 60 * 60;

export interface StreamLinkResponse {
  url: string; // relative to the API base, e.g. /v1/files/stream/<token>/<name>
  expiresIn: number;
}

@Controller('v1/devices/:deviceId')
@UseGuards(JwtAuthGuard)
export class RemoteFsController {
  constructor(
    private deviceService: DeviceService,
    private relay: RelayRegistry
  ) {}

  @Get('drives')
  async drives(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Headers('x-device-unlock') unlockToken?: string
  ): Promise<{ drives: DriveInfo[] }> {
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      const drives = await this.relay.get(deviceId).request<DriveInfo[]>({ op: 'drives' });
      return { drives };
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
    @Headers('x-device-unlock') unlockToken?: string
  ): Promise<ListResult> {
    validateLocation(root, path);
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      return await this.relay.get(deviceId).request<ListResult>({ op: 'list', root, path });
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
    @Headers('x-device-unlock') unlockToken?: string
  ): Promise<void> {
    validateFile(root, path);
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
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
    @Headers('x-device-unlock') unlockToken?: string
  ): Promise<StreamLinkResponse> {
    const root = body?.root as string;
    const path = body?.path as string;
    validateFile(root, path);

    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
    } catch (error) {
      throw toHttpException(error);
    }

    const token = signToken(
      { sub: req.user.userId, type: 'file-access', deviceId, root, path },
      STREAM_LINK_EXPIRY_SECONDS
    );
    const name = path.split('/').filter(Boolean).pop() || 'file';
    return {
      url: `/v1/files/stream/${token}/${encodeURIComponent(name)}`,
      expiresIn: STREAM_LINK_EXPIRY_SECONDS,
    };
  }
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
