/**
 * SyncService - Spec 7.3: WebSocket Broadcasting
 *
 * Broadcasts file change events to subscribed clients with permission filtering.
 * Handles 1000+ concurrent subscribers with <100ms latency.
 */

import { EventEmitter } from 'events';
import { SyncEvent } from './file-system-monitor';

export interface SubscriberEntry {
  userId: string;
  channel: string;
  emit: (event: any) => void;
}

export interface PermissionChecker {
  canRead(userId: string, deviceId: string): Promise<boolean>;
}

export interface ChannelStats {
  channel: string;
  subscriberCount: number;
}

export class SyncService extends EventEmitter {
  private subscribers: Map<string, Map<string, SubscriberEntry>> = new Map(); // channel -> userId -> subscriber
  private permissionChecker: PermissionChecker | null = null;

  constructor(permissionChecker?: PermissionChecker) {
    super();
    this.permissionChecker = permissionChecker || null;
  }

  /**
   * Extract device ID from channel name (device:123:changes -> 123)
   */
  private extractDeviceId(channel: string): string | null {
    const match = channel.match(/^device:([^:]+):changes$/);
    return match ? match[1] : null;
  }

  /**
   * Check if a subscriber matches a channel pattern
   * Supports wildcards: device:*:changes
   */
  private matchesChannel(subscribedChannel: string, eventChannel: string): boolean {
    if (subscribedChannel === eventChannel) {
      return true;
    }

    // Support wildcard subscriptions
    if (subscribedChannel === 'device:*:changes' && eventChannel.match(/^device:.+:changes$/)) {
      return true;
    }

    return false;
  }

  /**
   * Subscribe a client to channel updates
   */
  public subscribe(
    userId: string,
    channel: string,
    emitFn: (event: any) => void
  ): void {
    if (!this.subscribers.has(channel)) {
      this.subscribers.set(channel, new Map());
    }

    const channelSubscribers = this.subscribers.get(channel)!;
    channelSubscribers.set(userId, {
      userId,
      channel,
      emit: emitFn,
    });

    this.emit('subscribed', { userId, channel });
  }

  /**
   * Unsubscribe a client from channel updates
   */
  public unsubscribe(userId: string, channel: string): void {
    const channelSubscribers = this.subscribers.get(channel);
    if (channelSubscribers) {
      channelSubscribers.delete(userId);

      if (channelSubscribers.size === 0) {
        this.subscribers.delete(channel);
      }
    }

    this.emit('unsubscribed', { userId, channel });
  }

  /**
   * Broadcast event to all subscribed clients
   * Performs permission checks and filters by authorization
   */
  public async broadcast(channel: string, event: SyncEvent): Promise<void> {
    const deviceId = this.extractDeviceId(channel);
    if (!deviceId) {
      this.emit('error', { error: new Error(`Invalid channel: ${channel}`) });
      return;
    }

    const failedUsers: string[] = [];
    let broadcastCount = 0;

    // Iterate through all subscriptions
    for (const [subscribedChannel, subscribers] of this.subscribers) {
      // Check if this subscription matches the event channel
      if (!this.matchesChannel(subscribedChannel, channel)) {
        continue;
      }

      // Broadcast to matching subscribers
      for (const [userId, subscriber] of subscribers) {
        try {
          // Check permission if checker available
          if (this.permissionChecker) {
            const hasPermission = await this.permissionChecker.canRead(userId, deviceId);
            if (!hasPermission) {
              continue;
            }
          }

          // Send event to subscriber
          subscriber.emit(event);
          broadcastCount++;
        } catch (error) {
          // Log error but continue broadcasting to other users
          failedUsers.push(userId);
          this.emit('broadcast-error', { error, userId, channel });
        }
      }
    }

    if (broadcastCount > 0) {
      this.emit('broadcasted', { channel, count: broadcastCount });
    }

    if (failedUsers.length > 0) {
      this.emit('broadcast-partial', { channel, failedUsers });
    }
  }

  /**
   * Get number of subscribers for a channel
   */
  public getSubscriberCount(channel: string): number {
    const subscribers = this.subscribers.get(channel);
    return subscribers ? subscribers.size : 0;
  }

  /**
   * Get all active channels and their subscriber counts
   */
  public getChannelStats(): ChannelStats[] {
    return Array.from(this.subscribers.entries()).map(([channel, subscribers]) => ({
      channel,
      subscriberCount: subscribers.size,
    }));
  }

  /**
   * Get service status
   */
  public getStatus(): {
    isRunning: boolean;
    subscriberCount: number;
    channels: ChannelStats[];
    totalSubscriptions: number;
  } {
    const channels = this.getChannelStats();
    const totalSubscriptions = channels.reduce((sum, c) => sum + c.subscriberCount, 0);

    return {
      isRunning: true,
      subscriberCount: channels.length,
      channels,
      totalSubscriptions,
    };
  }

  /**
   * Unsubscribe all clients from a specific channel
   */
  public unsubscribeAll(channel: string): number {
    const subscribers = this.subscribers.get(channel);
    const count = subscribers ? subscribers.size : 0;

    this.subscribers.delete(channel);
    this.emit('unsubscribed-all', { channel, count });

    return count;
  }

  /**
   * Unsubscribe all clients from all channels (shutdown)
   */
  public async shutdown(): Promise<void> {
    const channels = Array.from(this.subscribers.keys());

    for (const channel of channels) {
      this.unsubscribeAll(channel);
    }

    this.subscribers.clear();
    this.emit('shutdown');
  }
}
