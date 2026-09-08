import WebSocket from 'ws';
import { EventEmitter } from 'events';

type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'closed';

/**
 * TunnelClient manages WebSocket connection to Sish tunnel server.
 * Handles auto-reconnection, authentication, and event emission.
 */
export class TunnelClient extends EventEmitter {
  private serverUrl: string;
  private subdomain: string;
  private authToken: string;
  private deviceId: string;
  private localHttpPort: number;
  private reconnectInterval: number;
  private maxReconnectAttempts: number;

  private ws: WebSocket | null = null;
  private state: ConnectionState = 'disconnected';
  private reconnectAttempts: number = 0;
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private connectPromise: Promise<void> | null = null;
  private connectResolve: (() => void) | null = null;
  private connectReject: ((error: Error) => void) | null = null;

  constructor(
    serverUrl: string,
    subdomain: string,
    authToken: string,
    deviceId: string,
    localHttpPort: number,
    reconnectInterval: number = 3000,
    maxReconnectAttempts: number = 5
  ) {
    super();
    this.serverUrl = serverUrl;
    this.subdomain = subdomain;
    this.authToken = authToken;
    this.deviceId = deviceId;
    this.localHttpPort = localHttpPort;
    this.reconnectInterval = reconnectInterval;
    this.maxReconnectAttempts = maxReconnectAttempts;
  }

  /**
   * Get the current connection state.
   */
  getState(): ConnectionState {
    return this.state;
  }

  /**
   * Check if currently connected to the tunnel.
   */
  isConnected(): boolean {
    return this.state === 'connected' && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /**
   * Construct the WebSocket connection URL with authentication parameters.
   */
  getConnectionUrl(): string {
    const params = new URLSearchParams();
    params.append('subdomain', this.subdomain);
    params.append('token', this.authToken);
    params.append('deviceId', this.deviceId);
    params.append('port', this.localHttpPort.toString());

    return `${this.serverUrl}?${params.toString()}`;
  }

  /**
   * Establish WebSocket connection to tunnel server.
   */
  async connect(): Promise<void> {
    if (this.connectPromise) {
      return this.connectPromise;
    }

    if (this.state === 'connecting' || this.state === 'connected') {
      return;
    }

    this.connectPromise = new Promise((resolve, reject) => {
      this.connectResolve = resolve;
      this.connectReject = reject;
      this.setState('connecting');

      try {
        this.createWebSocketConnection(resolve, reject);
      } catch (err) {
        this.setState('error');
        reject(this.normalizeError(err));
      }
    });

    return this.connectPromise;
  }

  /**
   * Disconnect from tunnel server.
   */
  async disconnect(): Promise<void> {
    // Clear any pending reconnect timeout
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    // Close WebSocket if open
    if (this.ws) {
      try {
        // Remove all listeners to prevent unhandled errors
        this.ws.removeAllListeners();
        // Terminate the WebSocket
        this.ws.terminate?.();
      } catch (err) {
        // Ignore errors during disconnect
        try {
          if (this.ws.readyState !== WebSocket.CLOSED && this.ws.readyState !== WebSocket.CLOSING) {
            this.ws.close();
          }
        } catch (e) {
          // ignore
        }
      }
    }

    this.ws = null;
    this.setState('closed');
    this.emit('disconnected');
  }

  /**
   * Handle WebSocket open event.
   */
  private handleOpen(): void {
    this.setState('connected');
    this.reconnectAttempts = 0;
    this.connectPromise = null;

    if (this.connectResolve) {
      this.connectResolve();
      this.connectResolve = null;
    }

    this.emit('connected');
  }

  /**
   * Handle WebSocket close event.
   */
  private handleClose(): void {
    if (this.state === 'closed') {
      return; // Already manually disconnected
    }

    // Only attempt reconnect if we were connected before
    const wasConnected = this.state === 'connected';
    this.setState('disconnected');
    this.connectPromise = null;

    if (wasConnected && this.reconnectAttempts < this.maxReconnectAttempts) {
      this.scheduleReconnect();
    } else if (wasConnected) {
      this.setState('error');
      this.emit('error', new Error('Max reconnection attempts reached'));
    }
  }

  /**
   * Handle WebSocket error event.
   */
  private handleError(event: WebSocket.ErrorEvent): void {
    const error = this.normalizeError(event.error || new Error('WebSocket error'));
    const isConnecting = this.state === 'connecting';

    this.setState('error');

    if (this.connectReject && isConnecting) {
      this.connectReject(error);
      this.connectReject = null;
    }

    this.connectPromise = null;
    this.emit('error', error);
  }

  /**
   * Handle WebSocket message event.
   */
  private handleMessage(event: WebSocket.MessageEvent): void {
    try {
      const data = JSON.parse(event.data as string);
      this.emit('message', data);
    } catch (err) {
      // Ignore invalid JSON messages
    }
  }

  /**
   * Schedule a reconnection attempt.
   */
  private scheduleReconnect(): void {
    this.reconnectAttempts++;
    this.setState('reconnecting');
    this.emit('reconnecting', { attempt: this.reconnectAttempts, maxAttempts: this.maxReconnectAttempts });

    this.reconnectTimeout = setTimeout(() => {
      this.connect().catch(() => {
        // Error already emitted by handleError
      });
    }, this.reconnectInterval);
  }

  /**
   * Normalize error messages to be user-friendly.
   */
  private normalizeError(err: unknown): Error {
    let error = err instanceof Error ? err : new Error(String(err));
    const msg = error.message || String(error);

    if (msg.includes('ENOTFOUND') || msg.includes('getaddrinfo') || msg.includes('ECONNREFUSED')) {
      return new Error(`Connection failed: ${msg}`);
    }

    if (!msg.match(/connection|failed|refused|timeout/i)) {
      return new Error(`Connection error: ${msg}`);
    }

    return error;
  }

  /**
   * Create WebSocket connection with event listeners and timeout.
   */
  private createWebSocketConnection(_resolve: () => void, reject: (err: Error) => void): void {
    const url = this.getConnectionUrl();
    this.ws = new WebSocket(url);

    const handleOpen = this.handleOpen.bind(this);
    const handleClose = this.handleClose.bind(this);
    const handleError = (event: WebSocket.ErrorEvent) => this.handleError(event);
    const handleMessage = this.handleMessage.bind(this);

    this.ws.addEventListener('open', handleOpen);
    this.ws.addEventListener('close', handleClose);
    this.ws.addEventListener('error', handleError);
    this.ws.addEventListener('message', handleMessage);

    const timeout = setTimeout(() => {
      if (this.state === 'connecting') {
        this.cleanupWebSocketListeners(handleOpen, handleClose, handleError, handleMessage);
        reject(new Error('Connection timeout'));
      }
    }, 10000);

    const clearTimeout_ = () => clearTimeout(timeout);
    this.ws.addEventListener('open', clearTimeout_);
    this.ws.addEventListener('error', clearTimeout_);
  }

  /**
   * Clean up WebSocket event listeners.
   */
  private cleanupWebSocketListeners(
    handleOpen: () => void,
    handleClose: () => void,
    handleError: (event: WebSocket.ErrorEvent) => void,
    handleMessage: (event: WebSocket.MessageEvent) => void
  ): void {
    if (!this.ws) return;

    try {
      this.ws.removeEventListener('open', handleOpen);
      this.ws.removeEventListener('close', handleClose);
      this.ws.removeEventListener('error', handleError);
      this.ws.removeEventListener('message', handleMessage);
      this.ws.close();
    } catch (e) {
      // ignore
    }
  }

  /**
   * Update the connection state.
   */
  private setState(newState: ConnectionState): void {
    if (this.state !== newState) {
      this.state = newState;
    }
  }
}
