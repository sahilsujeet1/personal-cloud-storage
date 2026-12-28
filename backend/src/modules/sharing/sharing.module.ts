/**
 * Sharing Module
 * Links to files/folders with access control (invited emails or anyone with the link).
 */

import { Module } from '@nestjs/common';
import { DeviceModule } from '../devices/device.module';
import { RelayModule } from '../relay/relay.module';
import { SharingService } from './sharing.service';
import { MailService } from './mail.service';
import { SharedController, SharesController } from './sharing.controller';

@Module({
  imports: [DeviceModule, RelayModule],
  providers: [SharingService, MailService],
  controllers: [SharesController, SharedController],
})
export class SharingModule {}
