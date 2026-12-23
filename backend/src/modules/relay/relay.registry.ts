/**
 * RelayRegistry
 * Tracks which devices currently have an agent connected to this instance.
 */

import { Injectable } from '@nestjs/common';
import { AgentConnection, RelayRequestError } from './agent-connection';

@Injectable()
export class RelayRegistry {
  private connections = new Map<string, AgentConnection>();

  register(connection: AgentConnection): void {
    const previous = this.connections.get(connection.deviceId);
    this.connections.set(connection.deviceId, connection);
    // A device keeps one live connection; a reconnect replaces the old one
    if (previous && previous !== connection) {
      previous.close(4000, 'Replaced by a newer connection');
    }
  }

  unregister(connection: AgentConnection): void {
    if (this.connections.get(connection.deviceId) === connection) {
      this.connections.delete(connection.deviceId);
    }
  }

  isOnline(deviceId: string): boolean {
    return this.connections.get(deviceId)?.isOpen ?? false;
  }

  /**
   * @throws RelayRequestError('DEVICE_OFFLINE') if no agent is connected
   */
  get(deviceId: string): AgentConnection {
    const connection = this.connections.get(deviceId);
    if (!connection || !connection.isOpen) {
      throw new RelayRequestError('DEVICE_OFFLINE', 'Device is offline');
    }
    return connection;
  }

  disconnect(deviceId: string, reason = 'Device removed'): void {
    const connection = this.connections.get(deviceId);
    if (connection) {
      this.connections.delete(deviceId);
      connection.close(4001, reason);
    }
  }
}
