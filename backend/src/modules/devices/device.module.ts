/**
 * Device Module
 * Device pairing, management, and remote file access through the relay.
 *
 * Exports: DeviceRegistrationService, DeviceService
 */

import { Module } from '@nestjs/common';
import { RelayModule } from '../relay/relay.module';
import { DeviceRegistrationService } from './device-registration.service';
import { DeviceService } from './device.service';
import { DeviceController } from './device.controller';
import { RemoteFsController } from './remote-fs.controller';
import { FileStreamController } from './file-stream.controller';
import { PairingStore } from './pairing.store';

@Module({
  imports: [RelayModule],
  providers: [DeviceRegistrationService, DeviceService, PairingStore],
  controllers: [DeviceController, RemoteFsController, FileStreamController],
  exports: [DeviceRegistrationService, DeviceService],
})
export class DeviceModule {}
