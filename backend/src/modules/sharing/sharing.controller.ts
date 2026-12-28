/**
 * Sharing endpoints
 *
 * Owner (JWT):
 * - POST   /api/v1/shares                 create {deviceId, items[], access, emails[], allowDownload, expiresInDays}
 * - GET    /api/v1/shares                 links I shared
 * - GET    /api/v1/shares/received        links shared with me (by my email)
 * - PATCH  /api/v1/shares/:id             change access / people / download / expiry
 * - DELETE /api/v1/shares/:id             stop sharing (revoke)
 *
 * Link holders (sign-in optional; restricted links need an invited email):
 * - GET    /api/v1/shared/:token
 * - GET    /api/v1/shared/:token/items/:index/files?path=
 * - POST   /api/v1/shared/:token/link     {index, path} → signed stream link
 */

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { RateLimitInterceptor } from '../../common/interceptors/rate-limit.interceptor';
import { toHttpException } from '../devices/device-errors';
import { SharingService } from './sharing.service';
import {
  CreateShareInput,
  NotInvitedError,
  ShareGoneError,
  ShareNotFoundError,
  ShareValidationError,
  SharingError,
  SignInRequiredError,
  UpdateShareInput,
} from './sharing.types';

export function toShareHttpException(error: unknown): unknown {
  if (error instanceof SharingError) {
    const body = { error: error.message, code: error.code };
    if (error instanceof ShareValidationError) return new BadRequestException(body);
    if (error instanceof ShareNotFoundError) return new NotFoundException(body);
    if (error instanceof ShareGoneError) return new HttpException(body, HttpStatus.GONE);
    if (error instanceof SignInRequiredError) return new UnauthorizedException(body);
    if (error instanceof NotInvitedError) return new ForbiddenException(body);
  }
  return toHttpException(error);
}

async function handle<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw toShareHttpException(error);
  }
}

@Controller('v1/shares')
@UseGuards(JwtAuthGuard)
@UseInterceptors(RateLimitInterceptor)
export class SharesController {
  constructor(private readonly sharing: SharingService) {}

  @Post()
  @RateLimit(30, 60_000)
  create(
    @Request() req: any,
    @Body() body: CreateShareInput,
    @Headers('x-device-unlock') unlockToken?: string,
    @Headers('x-storage-unlock') storageUnlock?: string
  ) {
    return handle(() => this.sharing.create(req.user.userId, body, unlockToken, storageUnlock));
  }

  @Get()
  list(@Request() req: any) {
    return handle(() => this.sharing.listOwned(req.user.userId));
  }

  @Get('received')
  received(@Request() req: any) {
    return handle(() => this.sharing.listReceived(req.user.userId));
  }

  @Patch(':id')
  @RateLimit(30, 60_000)
  update(@Request() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateShareInput) {
    return handle(() => this.sharing.update(req.user.userId, id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async revoke(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) {
    await handle(() => this.sharing.revoke(req.user.userId, id));
    return { success: true };
  }
}

@Controller('v1/shared/:token')
@UseGuards(OptionalJwtGuard)
@UseInterceptors(RateLimitInterceptor)
export class SharedController {
  constructor(private readonly sharing: SharingService) {}

  @Get()
  @RateLimit(120, 60_000)
  view(@Request() req: any, @Param('token') token: string) {
    return handle(() => this.sharing.view(token, req.user?.userId ?? null));
  }

  @Get('items/:index/files')
  @RateLimit(240, 60_000)
  list(
    @Request() req: any,
    @Param('token') token: string,
    @Param('index', ParseIntPipe) index: number,
    @Query('path') path = ''
  ) {
    return handle(() => this.sharing.list(token, req.user?.userId ?? null, index, path));
  }

  @Post('link')
  @HttpCode(HttpStatus.OK)
  @RateLimit(600, 60_000)
  link(@Request() req: any, @Param('token') token: string, @Body() body: { index?: number; path?: string }) {
    const index = Number(body?.index);
    if (!Number.isInteger(index) || index < 0) {
      throw new BadRequestException({ error: 'index is required', code: 'VALIDATION_ERROR' });
    }
    return handle(() => this.sharing.link(token, req.user?.userId ?? null, index, body?.path ?? ''));
  }
}
