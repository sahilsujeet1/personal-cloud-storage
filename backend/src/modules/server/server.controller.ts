/**
 * Server identity and local-network addresses, for apps that prefer a direct
 * connection on the same Wi-Fi and fall back to the internet address.
 *
 * - GET /api/v1/server/info       (public)  { serverId }
 * - GET /api/v1/server/addresses  (signed in) { serverId, lanUrls }
 *   Private network addresses are only shown to signed-in users.
 */

import { Controller, Get, UseGuards } from '@nestjs/common';
import { networkInterfaces } from 'os';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { lanApiUrls, serverId } from './lan-addresses';

@Controller('v1/server')
export class ServerController {
  @Get('info')
  info(): { serverId: string } {
    return { serverId: serverId() };
  }

  @Get('addresses')
  @UseGuards(JwtAuthGuard)
  addresses(): { serverId: string; lanUrls: string[] } {
    return { serverId: serverId(), lanUrls: lanApiUrls(networkInterfaces(), process.env.PORT || 3001) };
  }
}
