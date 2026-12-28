/**
 * Device Module
 * Device pairing, management, and remote file access through the relay.
 *
 * Exports: DeviceRegistrationService, DeviceService, StorageDeviceService
 */

import { Module } from '@nestjs/common';
import { RelayModule } from '../relay/relay.module';
import { DeviceRegistrationService } from './device-registration.service';
import { DeviceService } from './device.service';
import { DeviceController } from './device.controller';
import { RemoteFsController } from './remote-fs.controller';
import { FileStreamController } from './file-stream.controller';
import { PairingStore } from './pairing.store';
import { StorageDeviceService } from './storage-device.service';
import { HostAgentService } from './host-agent.service';
import { StorageController } from './storage.controller';

@Module({
  imports: [RelayModule],
  providers: [DeviceRegistrationService, DeviceService, StorageDeviceService, HostAgentService, PairingStore],
  controllers: [DeviceController, RemoteFsController, FileStreamController, StorageController],
  exports: [DeviceRegistrationService, DeviceService, StorageDeviceService],
})
export class DeviceModule {}
