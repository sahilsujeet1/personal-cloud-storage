/**
 * Remote File System Controller
 * Browses and streams files from a device's drives through the relay.
 *
 * - GET /api/v1/devices/:deviceId/drives
 * - GET /api/v1/devices/:deviceId/files?root=&path=          directory listing
 * - GET /api/v1/devices/:deviceId/files/content?root=&path=  file bytes (Range supported)
 *
 * Password-protected devices need `X-Device-Unlock: <unlock token>`.
 * Files are read-only in this version.
 */

import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RelayRegistry } from '../relay/relay.registry';
import { DriveInfo, ListResult } from '../relay/relay.protocol';
import { DeviceService } from './device.service';
import { toHttpException } from './device-errors';
import { parseRangeHeader } from './http-range';
import { contentTypeFor } from './mime';

const MAX_PATH_LENGTH = 4096;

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
    this.validateLocation(root, path);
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
    this.validateLocation(root, path);
    if (!path) {
      throw new BadRequestException({ error: 'path is required', code: 'BAD_REQUEST' });
    }

    const range = parseRangeHeader(rangeHeader);
    if (range === 'invalid') {
      throw new HttpException(
        { error: 'Invalid Range header', code: 'RANGE_NOT_SATISFIABLE' },
        HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE
      );
    }

    let opened;
    try {
      await this.deviceService.assertCanAccess(req.user.userId, deviceId, unlockToken);
      opened = await this.relay.get(deviceId).openRead(root, path, range);
    } catch (error) {
      throw toHttpException(error);
    }

    const { meta, stream } = opened;
    const length = Math.max(0, meta.end - meta.start + 1);
    const disposition = download ? 'attachment' : 'inline';

    res.status(range ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK);
    res.setHeader('Content-Type', contentTypeFor(meta.name));
    res.setHeader('Content-Length', String(length));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Last-Modified', new Date(meta.modifiedAt).toUTCString());
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(meta.name)}`
    );
    // User files are untrusted content served from the API origin
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    if (range) {
      res.setHeader('Content-Range', `bytes ${meta.start}-${meta.end}/${meta.totalSize}`);
    }

    res.on('close', () => stream.destroy()); // client went away → cancel on the agent
    stream.on('error', () => res.destroy()); // agent failed mid-stream → abort response
    stream.pipe(res);
  }

  private validateLocation(root: string, path: string): void {
    if (!root || typeof root !== 'string' || typeof path !== 'string') {
      throw new BadRequestException({ error: 'root is required', code: 'BAD_REQUEST' });
    }
    if (path.length > MAX_PATH_LENGTH || path.includes('\0')) {
      throw new BadRequestException({ error: 'Invalid path', code: 'BAD_REQUEST' });
    }
  }
}
