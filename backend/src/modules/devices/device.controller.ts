/**
 * Device Controller
 * TDD Implementation: SPECS.md → Module 5 → Spec 5.2: Device Endpoints
 *
 * Agent-facing (no user auth, rate limited):
 * - POST /api/v1/devices/register-init     start pairing, returns code
 * - POST /api/v1/devices/register-status   poll; returns device token once confirmed
 *
 * User-facing (JWT):
 * - POST   /api/v1/devices/register-confirm   claim a device by its code
 * - GET    /api/v1/devices
 * - GET    /api/v1/devices/:deviceId
 * - PUT    /api/v1/devices/:deviceId           rename
 * - DELETE /api/v1/devices/:deviceId           soft delete + disconnect agent
 * - POST   /api/v1/devices/:deviceId/unlock    device password → unlock token
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { RateLimitInterceptor } from '../../common/interceptors/rate-limit.interceptor';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DeviceRegistrationService } from './device-registration.service';
import { DeviceService } from './device.service';
import { toHttpException } from './device-errors';
import {
  ConfirmRegistrationRequest,
  ConfirmRegistrationResponse,
  DeleteDeviceResponse,
  GetDeviceResponse,
  InitializeRegistrationRequest,
  InitializeRegistrationResponse,
  RegistrationStatusResponse,
  UnlockDeviceResponse,
  UpdateDeviceRequest,
  UpdateDeviceResponse,
} from './device.types';

const MINUTE = 60_000;

@Controller('v1/devices')
@UseInterceptors(RateLimitInterceptor)
export class DeviceController {
  constructor(
    private deviceRegistrationService: DeviceRegistrationService,
    private deviceService: DeviceService
  ) {}

  @Post('register-init')
  @HttpCode(HttpStatus.OK)
  @RateLimit(10, MINUTE)
  async registerInit(
    @Body() request: InitializeRegistrationRequest
  ): Promise<InitializeRegistrationResponse> {
    return this.handle(() => this.deviceRegistrationService.initializeRegistration(request ?? {}));
  }

  @Post('register-status')
  @HttpCode(HttpStatus.OK)
  @RateLimit(60, MINUTE)
  async registerStatus(
    @Body() body: { registrationToken?: string }
  ): Promise<RegistrationStatusResponse> {
    return this.handle(() =>
      this.deviceRegistrationService.getRegistrationStatus(body?.registrationToken || '')
    );
  }

  @Post('register-confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @RateLimit(10, MINUTE)
  async registerConfirm(
    @Request() req: any,
    @Body() request: ConfirmRegistrationRequest
  ): Promise<ConfirmRegistrationResponse> {
    return this.handle(() =>
      this.deviceRegistrationService.confirmRegistration(req.user.userId, request ?? {})
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async getDevices(@Request() req: any): Promise<GetDeviceResponse[]> {
    return this.handle(() => this.deviceService.getDevices(req.user.userId));
  }

  @Get(':deviceId')
  @UseGuards(JwtAuthGuard)
  async getDevice(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string
  ): Promise<GetDeviceResponse> {
    return this.handle(() => this.deviceService.getDevice(req.user.userId, deviceId));
  }

  @Put(':deviceId')
  @UseGuards(JwtAuthGuard)
  async updateDevice(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() request: UpdateDeviceRequest
  ): Promise<UpdateDeviceResponse> {
    return this.handle(() =>
      this.deviceService.updateDevice(req.user.userId, deviceId, request ?? {})
    );
  }

  @Delete(':deviceId')
  @UseGuards(JwtAuthGuard)
  async deleteDevice(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string
  ): Promise<DeleteDeviceResponse> {
    return this.handle(() => this.deviceService.deleteDevice(req.user.userId, deviceId));
  }

  @Post(':deviceId/unlock')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @RateLimit(10, MINUTE)
  async unlock(
    @Request() req: any,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { password?: string }
  ): Promise<UnlockDeviceResponse> {
    return this.handle(() =>
      this.deviceService.unlock(req.user.userId, deviceId, body?.password || '')
    );
  }

  private async handle<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      throw toHttpException(error);
    }
  }
}
