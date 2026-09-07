/**
 * Auth Module
 * NestJS module configuration for authentication
 *
 * Exports: AuthService, AuthController
 */

import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';

@Module({
  imports: [],
  providers: [AuthService],
  controllers: [AuthController],
  exports: [AuthService], // Export for use in other modules
})
export class AuthModule {}
