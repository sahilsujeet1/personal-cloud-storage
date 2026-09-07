/**
 * Device Controller
 * TDD Implementation: SPECS.md → Module 5 → Spec 5.2: Device Endpoints
 *
 * REST API endpoints for:
 * - Device registration initialization
 * - Device registration confirmation
 * - List devices
 * - Get device details
 * - Update device
 * - Delete device
 * - Record heartbeat
 */

import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UseGuards,
  Request,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { DeviceRegistrationService } from './device-registration.service';
import { DeviceService } from './device.service';
import {
  InitializeRegistrationRequest,
  InitializeRegistrationResponse,
  ConfirmRegistrationRequest,
  ConfirmRegistrationResponse,
  GetDeviceResponse,
  UpdateDeviceRequest,
  UpdateDeviceResponse,
  DeleteDeviceResponse,
  RecordHeartbeatRequest,
  RecordHeartbeatResponse,
  DeviceNotFoundError,
  ForbiddenError,
  InvalidRegistrationCodeError,
  RegistrationExpiredError,
  DeviceAlreadyRegisteredError,
} from './device.types';

// Simple JWT guard (will be replaced with @nestjs/jwt in production)
export class JwtGuard {
  canActivate(): boolean {
    return true;
  }
}

@Controller('/api/v1/devices')
export class DeviceController {
  constructor(
    private deviceRegistrationService: DeviceRegistrationService,
    private deviceService: DeviceService
  ) {}

  /**
   * POST /api/v1/devices/register-init
   * SPEC: SPECS.md → Module 5 → Spec 5.2
   *
   * Initialize device registration
   * Returns 6-digit code and registration token
   * Status: 200 OK
   *
   * @throws ValidationError (400) - Invalid device type or missing fields
   * @throws DeviceAlreadyRegisteredError (409) - Device UUID already registered
   */
  @Post('register-init')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  async initializeRegistration(
    @Body() request: InitializeRegistrationRequest,
    @Request() req: any
  ): Promise<InitializeRegistrationResponse> {
    try {
      // Validate request
      if (!request.deviceName || !request.deviceType || !request.deviceUuid) {
        throw new BadRequestException(
          'deviceName, deviceType, and deviceUuid are required'
        );
      }

      // Extract user ID from JWT (in production: from auth guard)
      const userId = req.user?.id || 'test-user-id';

      // Call registration service
      const result = await this.deviceRegistrationService.initializeRegistration(
        userId,
        request
      );

      return result;
    } catch (error) {
      // Handle device already registered (409)
      if (error instanceof DeviceAlreadyRegisteredError) {
        throw new ConflictException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle validation errors (400)
      if (error instanceof Error && error.message.includes('Invalid device type')) {
        throw new BadRequestException({
          error: error.message,
          code: 'INVALID_DEVICE_TYPE',
        });
      }

      throw error;
    }
  }

  /**
   * POST /api/v1/devices/register-confirm
   * SPEC: SPECS.md → Module 5 → Spec 5.2
   *
   * Confirm device registration with code
   * Creates device record and tunnel configuration
   * Status: 200 OK
   *
   * @throws InvalidRegistrationCodeError (400) - Invalid or expired code
   * @throws RegistrationExpiredError (400) - Code older than 1 hour
   */
  @Post('register-confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  async confirmRegistration(
    @Body() request: ConfirmRegistrationRequest,
    @Request() req: any
  ): Promise<ConfirmRegistrationResponse> {
    try {
      // Validate request
      if (!request.registrationCode) {
        throw new BadRequestException('registrationCode is required');
      }

      // Extract user ID from JWT
      const userId = req.user?.id || 'test-user-id';

      // Call registration service
      const result = await this.deviceRegistrationService.confirmRegistration(
        userId,
        request
      );

      return result;
    } catch (error) {
      // Handle invalid code (400)
      if (error instanceof InvalidRegistrationCodeError) {
        throw new BadRequestException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle expired code (400)
      if (error instanceof RegistrationExpiredError) {
        throw new BadRequestException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }

  /**
   * GET /api/v1/devices
   * SPEC: SPECS.md → Module 5 → Spec 5.2
   *
   * List all devices for authenticated user
   * Returns devices sorted by lastSeenAt (newest first)
   * Status: 200 OK
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  async getDevices(@Request() req: any): Promise<{ devices: GetDeviceResponse[] }> {
    try {
      // Extract user ID from JWT
      const userId = req.user?.id || 'test-user-id';

      // Call device service
      const devices = await this.deviceService.getDevices(userId);

      return { devices };
    } catch (error) {
      throw error;
    }
  }

  /**
   * GET /api/v1/devices/{deviceId}
   * SPEC: SPECS.md → Module 5 → Spec 5.2
   *
   * Get single device details with drives
   * Status: 200 OK
   * Status: 403 Forbidden if device not owned by user
   * Status: 404 Not Found if device doesn't exist
   */
  @Get(':deviceId')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  async getDevice(
    @Param('deviceId') deviceId: string,
    @Request() req: any
  ): Promise<GetDeviceResponse> {
    try {
      // Extract user ID from JWT
      const userId = req.user?.id || 'test-user-id';

      // Call device service
      const device = await this.deviceService.getDevice(userId, deviceId);

      return device;
    } catch (error) {
      // Handle device not found (404)
      if (error instanceof DeviceNotFoundError) {
        throw new NotFoundException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle forbidden (403)
      if (error instanceof ForbiddenError) {
        throw new ForbiddenException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }

  /**
   * PUT /api/v1/devices/{deviceId}
   * SPEC: SPECS.md → Module 5 → Spec 5.2 (implied)
   *
   * Update device (rename)
   * Status: 200 OK
   * Status: 403 Forbidden if not device owner
   * Status: 404 Not Found if device doesn't exist
   */
  @Put(':deviceId')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  async updateDevice(
    @Param('deviceId') deviceId: string,
    @Body() request: UpdateDeviceRequest,
    @Request() req: any
  ): Promise<UpdateDeviceResponse> {
    try {
      // Validate request
      if (!request.name) {
        throw new BadRequestException('name is required');
      }

      // Extract user ID from JWT
      const userId = req.user?.id || 'test-user-id';

      // Call device service
      const device = await this.deviceService.updateDevice(userId, deviceId, request);

      return device;
    } catch (error) {
      // Handle device not found (404)
      if (error instanceof DeviceNotFoundError) {
        throw new NotFoundException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle forbidden (403)
      if (error instanceof ForbiddenError) {
        throw new ForbiddenException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }

  /**
   * DELETE /api/v1/devices/{deviceId}
   * SPEC: SPECS.md → Module 5 → Spec 5.2 (implied)
   *
   * Delete device (soft delete)
   * Status: 200 OK
   * Status: 403 Forbidden if not device owner
   * Status: 404 Not Found if device doesn't exist
   */
  @Delete(':deviceId')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  async deleteDevice(
    @Param('deviceId') deviceId: string,
    @Request() req: any
  ): Promise<DeleteDeviceResponse> {
    try {
      // Extract user ID from JWT
      const userId = req.user?.id || 'test-user-id';

      // Call device service
      const result = await this.deviceService.deleteDevice(userId, deviceId);

      return result;
    } catch (error) {
      // Handle device not found (404)
      if (error instanceof DeviceNotFoundError) {
        throw new NotFoundException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle forbidden (403)
      if (error instanceof ForbiddenError) {
        throw new ForbiddenException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }

  /**
   * POST /api/v1/devices/{deviceId}/heartbeat
   * SPEC: SPECS.md → Module 5 → Spec 5.2
   *
   * Record device heartbeat
   * Updates device online/offline status
   * Status: 200 OK
   * Status: 404 Not Found if device doesn't exist
   */
  @Post(':deviceId/heartbeat')
  @HttpCode(HttpStatus.OK)
  async recordHeartbeat(
    @Param('deviceId') deviceId: string,
    @Body() request: RecordHeartbeatRequest
  ): Promise<RecordHeartbeatResponse> {
    try {
      // Validate request
      if (!request.status || !['online', 'offline'].includes(request.status)) {
        throw new BadRequestException('status must be "online" or "offline"');
      }

      // Call device service (no auth required for heartbeat from device)
      const result = await this.deviceService.recordHeartbeat(deviceId, request);

      return result;
    } catch (error) {
      // Handle device not found (404)
      if (error instanceof DeviceNotFoundError) {
        throw new NotFoundException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }
}
