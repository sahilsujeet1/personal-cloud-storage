/**
 * Main Application Module
 * Bootstraps all feature modules for the PCS backend
 */

import { Module } from '@nestjs/common';
import { AuthModule } from './modules/auth/auth.module';
import { DeviceModule } from './modules/devices/device.module';
import { StorageModule } from './modules/storage/storage.module';

@Module({
  imports: [
    // Feature modules
    AuthModule,
    DeviceModule,
    StorageModule,
    // TODO: TunnelingModule
    // TODO: SyncModule
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
