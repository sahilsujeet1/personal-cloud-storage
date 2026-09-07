/**
 * Main Application Module
 * Bootstraps all feature modules for the PCS backend
 */

import { Module } from '@nestjs/common';
import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [
    // Feature modules
    AuthModule,
    // TODO: DeviceModule
    // TODO: StorageModule
    // TODO: TunnelingModule
    // TODO: SyncModule
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
