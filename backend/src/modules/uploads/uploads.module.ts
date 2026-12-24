/**
 * Uploads Module
 * Chunked, resumable uploads from the app to folders on a PC, with history.
 */

import { Module } from '@nestjs/common';
import { DeviceModule } from '../devices/device.module';
import { RelayModule } from '../relay/relay.module';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Module({
  imports: [DeviceModule, RelayModule],
  providers: [UploadsService],
  controllers: [UploadsController],
})
export class UploadsModule {}
