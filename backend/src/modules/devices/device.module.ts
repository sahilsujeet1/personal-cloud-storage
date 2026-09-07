/**
 * Device Module
 * NestJS module configuration for device registration and management
 *
 * Exports: DeviceRegistrationService, DeviceService, DeviceController
 */

import { Module } from '@nestjs/common';
import { DeviceRegistrationService } from './device-registration.service';
import { DeviceService } from './device.service';
import { DeviceController } from './device.controller';

@Module({
  imports: [],
  providers: [DeviceRegistrationService, DeviceService],
  controllers: [DeviceController],
  exports: [DeviceRegistrationService, DeviceService],
})
export class DeviceModule {}
