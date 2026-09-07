/**
 * Storage Module
 * NestJS module registration for storage/file access service
 *
 * Exports:
 * - FileAccessService (service)
 * - StorageController (REST endpoints)
 */

import { Module } from '@nestjs/common';
import { FileAccessService } from './file-access.service';
import { StorageController } from './storage.controller';

@Module({
  controllers: [StorageController],
  providers: [FileAccessService],
  exports: [FileAccessService],
})
export class StorageModule {}
