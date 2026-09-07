import io, { Socket } from 'socket.io-client';

export interface WebSocketEvent {
  type: string;
  data: any;
  timestamp: number;
}

export type EventHandler = (data: any) => void;

export class WebSocketService {
  private socket: Socket | null = null;
  private baseURL = process.env.REACT_APP_API_URL || 'http://localhost:3000';
  private handlers: Map<string, Set<EventHandler>> = new Map();

  /**
   * Connect to WebSocket server
   * Should be called once after authentication
   */
  async connect(token: string): Promise<void> {
    if (this.socket?.connected) {
      return;
    }

    this.socket = io(this.baseURL, {
      auth: {
        token,
      },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
    });

    this.socket.on('connect', () => {
      console.log('WebSocket connected');
    });

    this.socket.on('disconnect', () => {
      console.log('WebSocket disconnected');
    });

    this.socket.on('error', (error) => {
      console.error('WebSocket error:', error);
    });
  }

  /**
   * Subscribe to a channel/event
   */
  subscribe(channel: string, handler: EventHandler): void {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
    }

    const handlers = this.handlers.get(channel)!;
    handlers.add(handler);

    if (this.socket) {
      this.socket.on(channel, handler);
    }
  }

  /**
   * Unsubscribe from a channel/event
   */
  unsubscribe(channel: string, handler?: EventHandler): void {
    if (!this.handlers.has(channel)) {
      return;
    }

    const handlers = this.handlers.get(channel)!;

    if (handler) {
      handlers.delete(handler);
      if (this.socket) {
        this.socket.off(channel, handler);
      }
    } else {
      // Remove all handlers for this channel
      handlers.forEach((h) => {
        if (this.socket) {
          this.socket.off(channel, h);
        }
      });
      handlers.clear();
    }
  }

  /**
   * Emit an event to the server
   */
  emit(event: string, data: any): void {
    if (this.socket) {
      this.socket.emit(event, data);
    }
  }

  /**
   * Check if socket is connected
   */
  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  /**
   * Disconnect from WebSocket server
   */
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.handlers.clear();
    }
  }

  /**
   * Subscribe to device status changes
   */
  subscribeToDeviceStatus(deviceId: string, handler: EventHandler): void {
    this.subscribe(`device:${deviceId}:status`, handler);
  }

  /**
   * Unsubscribe from device status
   */
  unsubscribeFromDeviceStatus(deviceId: string, handler?: EventHandler): void {
    this.unsubscribe(`device:${deviceId}:status`, handler);
  }

  /**
   * Subscribe to device file changes
   */
  subscribeToDeviceChanges(deviceId: string, handler: EventHandler): void {
    this.subscribe(`device:${deviceId}:changes`, handler);
  }

  /**
   * Unsubscribe from device changes
   */
  unsubscribeFromDeviceChanges(deviceId: string, handler?: EventHandler): void {
    this.unsubscribe(`device:${deviceId}:changes`, handler);
  }
}

export const websocketService = new WebSocketService();
