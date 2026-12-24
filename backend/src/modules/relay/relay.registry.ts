/**
 * RelayRegistry
 * Tracks which devices currently have an agent connected to this instance.
 *
 * Events (for the current connection of a device only):
 * - 'storage' (deviceId, connection, StorageEvent): the agent reported its disks and shares
 * - 'gone'    (deviceId, connection): the connection ended or was replaced
 */

import { EventEmitter } from 'events';
import { Injectable } from '@nestjs/common';
import { AgentConnection, RelayRequestError } from './agent-connection';
import { StorageEvent } from './relay.protocol';

@Injectable()
export class RelayRegistry extends EventEmitter {
  private connections = new Map<string, AgentConnection>();

  register(connection: AgentConnection): void {
    const previous = this.connections.get(connection.deviceId);
    this.connections.set(connection.deviceId, connection);
    connection.on('storage', (event: StorageEvent) => {
      if (this.isCurrent(connection)) this.emit('storage', connection.deviceId, connection, event);
    });
    // A device keeps one live connection; a reconnect replaces the old one
    if (previous && previous !== connection) {
      previous.close(4000, 'Replaced by a newer connection');
    }
  }

  unregister(connection: AgentConnection): void {
    if (this.connections.get(connection.deviceId) === connection) {
      this.connections.delete(connection.deviceId);
    }
    this.emit('gone', connection.deviceId, connection);
  }

  isCurrent(connection: AgentConnection): boolean {
    return this.connections.get(connection.deviceId) === connection;
  }

  /** The live connection, or undefined (no throw). */
  find(deviceId: string): AgentConnection | undefined {
    const connection = this.connections.get(deviceId);
    return connection?.isOpen ? connection : undefined;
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
      this.emit('gone', deviceId, connection);
    }
  }
}
