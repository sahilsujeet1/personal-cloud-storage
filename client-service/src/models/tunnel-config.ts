export interface TunnelConfig {
  deviceId: string;
  authToken: string;
  backendUrl: string;
  sishServer: string;
  sishSubdomain: string;
  localPort: number;
}

export interface TunnelStatus {
  connected: boolean;
  tunnelUrl?: string;
  lastConnectedAt?: number;
  lastDisconnectedAt?: number;
}
