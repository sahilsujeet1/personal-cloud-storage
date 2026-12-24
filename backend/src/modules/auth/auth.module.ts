/**
 * Auth Module
 * NestJS module configuration for authentication
 *
 * Exports: AuthService, JwtAuthGuard
 */

import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './jwt-auth.guard';

@Module({
  imports: [],
  providers: [AuthService, JwtAuthGuard],
  controllers: [AuthController],
  exports: [AuthService, JwtAuthGuard], // Export for use in other modules
})
export class AuthModule {}
