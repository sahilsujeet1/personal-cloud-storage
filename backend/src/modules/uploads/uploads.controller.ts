/**
 * Uploads Controller
 *
 * - POST   /api/v1/devices/:deviceId/uploads    start {root, path, name, size} → {upload, chunkSize, received}
 * - PUT    /api/v1/uploads/:id/chunks           raw chunk bytes, index in X-Chunk-Index (one URL per upload:
 *                                                one CORS preflight); base64 text with X-Chunk-Encoding: base64
 * - PUT    /api/v1/uploads/:id/chunks/:index    same, index in the URL
 * - POST   /api/v1/uploads/:id/resume           → {upload, chunkSize, received}
 * - POST   /api/v1/uploads/:id/pause            {error?}
 * - POST   /api/v1/uploads/:id/complete         → upload (finalName = name on the PC)
 * - DELETE /api/v1/uploads/:id                  cancel (removes what was received)
 * - GET    /api/v1/uploads                      history (latest 200)
 * - DELETE /api/v1/uploads                      clear finished uploads from the history
 *
 * X-Device-Unlock / X-Storage-Unlock apply as for other file operations.
 */

import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Request as ExpressRequest } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { toHttpException } from '../devices/device-errors';
import { CreateUploadInput, MAX_UPLOAD_CHUNK_BYTES, UploadError, UploadsService } from './uploads.service';

async function handle<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UploadError) {
      const body = { error: error.message, code: error.code };
      if (error.status === 404) throw new NotFoundException(body);
      if (error.status === 409) throw new ConflictException(body);
      throw new BadRequestException(body);
    }
    throw toHttpException(error);
  }
}

@Controller('v1')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post('devices/:deviceId/uploads')
  create(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: CreateUploadInput,
    @Headers('x-device-unlock') device?: string,
    @Headers('x-storage-unlock') storage?: string
  ) {
    return handle(() => this.uploads.create(req.user.userId, deviceId, body, { device, storage }));
  }

  @Put('uploads/:id/chunks')
  chunkByHeader(
    @Req() req: ExpressRequest & { user: { userId: string } },
    @Param('id') id: string,
    @Headers('x-chunk-index') index?: string,
    @Headers('x-chunk-encoding') encoding?: string,
    @Headers('x-device-unlock') device?: string,
    @Headers('x-storage-unlock') storage?: string
  ) {
    return this.chunk(req, id, index ?? '', encoding, device, storage);
  }

  @Put('uploads/:id/chunks/:index')
  chunk(
    @Req() req: ExpressRequest & { user: { userId: string } },
    @Param('id') id: string,
    @Param('index') index: string,
    @Headers('x-chunk-encoding') encoding?: string,
    @Headers('x-device-unlock') device?: string,
    @Headers('x-storage-unlock') storage?: string
  ) {
    return handle(async () => {
      if (!/^\d+$/.test(index)) throw new UploadError('BAD_REQUEST', 'Missing or invalid chunk index');
      const raw = req.body;
      if (!Buffer.isBuffer(raw)) throw new UploadError('BAD_REQUEST', 'Send the chunk as the request body');
      // Phones send base64 text (React Native can't send binary bodies reliably)
      const data = encoding === 'base64' ? Buffer.from(raw.toString('ascii'), 'base64') : raw;
      if (data.length > MAX_UPLOAD_CHUNK_BYTES) throw new UploadError('BAD_REQUEST', 'Chunk too large');
      return this.uploads.chunk(req.user.userId, id, Number(index), data, { device, storage });
    });
  }

  @Post('uploads/:id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@Request() req: any, @Param('id') id: string, @Headers('x-device-unlock') device?: string, @Headers('x-storage-unlock') storage?: string) {
    return handle(() => this.uploads.resume(req.user.userId, id, { device, storage }));
  }

  @Post('uploads/:id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@Request() req: any, @Param('id') id: string, @Body() body: { error?: string }) {
    return handle(() => this.uploads.pause(req.user.userId, id, body?.error));
  }

  @Post('uploads/:id/complete')
  @HttpCode(HttpStatus.OK)
  complete(@Request() req: any, @Param('id') id: string, @Headers('x-device-unlock') device?: string, @Headers('x-storage-unlock') storage?: string) {
    return handle(() => this.uploads.complete(req.user.userId, id, { device, storage }));
  }

  @Delete('uploads/:id')
  cancel(@Request() req: any, @Param('id') id: string) {
    return handle(() => this.uploads.cancel(req.user.userId, id));
  }

  @Get('uploads')
  list(@Request() req: any) {
    return handle(() => this.uploads.list(req.user.userId));
  }

  @Delete('uploads')
  clear(@Request() req: any) {
    return handle(() => this.uploads.clearFinished(req.user.userId));
  }
}
