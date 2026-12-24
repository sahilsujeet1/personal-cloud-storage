/**
 * Main Application Module
 * Bootstraps all feature modules for the PCS backend
 */

import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { DeviceModule } from './modules/devices/device.module';
import { RelayModule } from './modules/relay/relay.module';
import { SharingModule } from './modules/sharing/sharing.module';
import { UploadsModule } from './modules/uploads/uploads.module';

@Module({
  imports: [
    DatabaseModule,
    // Feature modules
    AuthModule,
    RelayModule,
    DeviceModule,
    SharingModule,
    UploadsModule,
    // StorageModule (DB-indexed file access) is superseded by live browsing
    // through the relay (DeviceModule → RemoteFsController) and not mounted.
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
