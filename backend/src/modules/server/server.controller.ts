/**
 * Server identity and local-network addresses, for apps that prefer a direct
 * connection on the same Wi-Fi and fall back to the internet address.
 *
 * - GET /api/v1/health            (public)  { status: 'ok', serverId, time } — "is a PCS server here?"
 * - GET /api/v1/server/info       (public)  { serverId }
 * - GET /api/v1/server/addresses  (signed in) { serverId, lanUrls }
 * - GET /api/v1/server/certificate (public)  the local https certificate, to install as trusted
 *   Private network addresses are only shown to signed-in users.
 */

import { Controller, Get, Header, NotFoundException, UseGuards } from '@nestjs/common';
import { networkInterfaces } from 'os';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { lanApiUrls, lanCertificatePem, lanHttpsPort, serverId } from './lan-addresses';

@Controller('v1')
export class ServerController {
  @Get('health')
  health(): { status: 'ok'; serverId: string; time: string } {
    return { status: 'ok', serverId: serverId(), time: new Date().toISOString() };
  }

  @Get('server/info')
  info(): { serverId: string } {
    return { serverId: serverId() };
  }

  /** Installing it as trusted on a device stops the browser's warning for the local https address. */
  @Get('server/certificate')
  @Header('Content-Type', 'application/x-x509-ca-cert')
  @Header('Content-Disposition', 'attachment; filename="pcs-local-network.crt"')
  certificate(): string {
    const pem = lanCertificatePem();
    if (!pem) throw new NotFoundException({ error: 'The local https address is turned off on this server', code: 'NOT_FOUND' });
    return pem;
  }

  @Get('server/addresses')
  @UseGuards(JwtAuthGuard)
  addresses(): { serverId: string; lanUrls: string[] } {
    return { serverId: serverId(), lanUrls: lanApiUrls(networkInterfaces(), process.env.PORT || 3001, process.env.LAN_URLS, lanHttpsPort()) };
  }
}
