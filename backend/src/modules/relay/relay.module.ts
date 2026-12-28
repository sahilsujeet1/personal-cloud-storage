/**
 * Relay Module
 * WebSocket relay that lets the backend reach agents running behind NAT.
 *
 * Exports: RelayRegistry (used by devices to proxy file requests)
 */

import { Module } from '@nestjs/common';
import { RelayGateway } from './relay.gateway';
import { RelayRegistry } from './relay.registry';

@Module({
  providers: [RelayRegistry, RelayGateway],
  exports: [RelayRegistry],
})
export class RelayModule {}
