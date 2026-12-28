/**
 * Server Module
 * Server identity and the addresses at which it can be reached on the local network.
 */

import { Module } from '@nestjs/common';
import { ServerController } from './server.controller';

@Module({
  controllers: [ServerController],
})
export class ServerModule {}
