/**
 * Storage Controller — disks and folders shared by the user's computers.
 *
 * - GET    /api/v1/storage              storages + newly attached disks + out-of-date agents
 * - POST   /api/v1/storage              register a disk {deviceId, volumeKey, name?, password?, confirmSystem?}
 *                                       or claim a share {deviceId, rootId} to rename/protect it
 * - PATCH  /api/v1/storage/:id          {name?, password?, currentPassword?}
 * - DELETE /api/v1/storage/:id          stop sharing (needs the storage unlocked if protected)
 * - POST   /api/v1/storage/:id/unlock   {password} → unlock token (send as X-Storage-Unlock)
 * - POST   /api/v1/storage/server       add this server's computer back (its owner, after removing it)
 *
 * X-Device-Unlock may list several device unlock tokens (comma separated) on GET.
 */

import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post, Request, UseGuards, UseInterceptors } from '@nestjs/common';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { RateLimitInterceptor } from '../../common/interceptors/rate-limit.interceptor';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { toHttpException } from './device-errors';
import { StorageDeviceService } from './storage-device.service';
import { RegisterStorageInput, UpdateStorageInput } from './storage.types';

const MINUTE = 60_000;

async function handle<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toHttpException(error);
  }
}

@Controller('v1/storage')
@UseGuards(JwtAuthGuard)
@UseInterceptors(RateLimitInterceptor)
export class StorageController {
  constructor(private readonly storage: StorageDeviceService) {}

  @Get()
  overview(@Request() req: any, @Headers('x-device-unlock') deviceUnlock?: string) {
    return handle(() => this.storage.overview(req.user.userId, deviceUnlock));
  }

  @Post()
  @RateLimit(20, MINUTE)
  register(
    @Request() req: any,
    @Body() body: RegisterStorageInput,
    @Headers('x-device-unlock') device?: string,
    @Headers('x-storage-unlock') storage?: string
  ) {
    return handle(() => this.storage.register(req.user.userId, body || {}, { device, storage }));
  }

  @Post('server')
  @HttpCode(HttpStatus.OK)
  @RateLimit(10, MINUTE)
  restoreServer(@Request() req: any) {
    return handle(() => this.storage.restoreHost(req.user.userId));
  }

  @Patch(':id')
  @RateLimit(20, MINUTE)
  update(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateStorageInput,
    @Headers('x-device-unlock') device?: string,
    @Headers('x-storage-unlock') storage?: string
  ) {
    return handle(() => this.storage.update(req.user.userId, id, body || {}, { device, storage }));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async remove(
    @Request() req: any,
    @Param('id') id: string,
    @Headers('x-device-unlock') device?: string,
    @Headers('x-storage-unlock') storage?: string
  ) {
    await handle(() => this.storage.unregister(req.user.userId, id, { device, storage }));
    return { success: true };
  }

  @Post(':id/unlock')
  @HttpCode(HttpStatus.OK)
  @RateLimit(10, MINUTE)
  unlock(@Request() req: any, @Param('id') id: string, @Body() body: { password?: string }) {
    return handle(() => this.storage.unlock(req.user.userId, id, body?.password || ''));
  }
}
