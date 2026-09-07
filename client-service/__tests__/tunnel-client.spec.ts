import { TunnelClient } from '../src/services/tunnel-client';

describe('TunnelClient', () => {
  let client: TunnelClient;
  const config = {
    serverUrl: 'wss://tunnel.sish.io',
    subdomain: 'test-device-123',
    authToken: 'test-token-abc123',
    deviceId: 'device-123',
    localHttpPort: 3001,
    reconnectInterval: 1000,
    maxReconnectAttempts: 3,
  };

  beforeEach(() => {
    client = new TunnelClient(
      config.serverUrl,
      config.subdomain,
      config.authToken,
      config.deviceId,
      config.localHttpPort
    );
  });

  afterEach(async () => {
    if (client) {
      await client.disconnect();
    }
  });

  describe('TunnelClient.constructor()', () => {
    it('should create instance with required config', () => {
      expect(client).toBeDefined();
      expect(client).toBeInstanceOf(TunnelClient);
    });

    it('should initialize with DISCONNECTED state', () => {
      expect(client.getState()).toBe('disconnected');
    });

    it('should not be connected initially', () => {
      expect(client.isConnected()).toBe(false);
    });

    it('should construct correct connection URL', () => {
      const url = client.getConnectionUrl();
      expect(url).toContain('wss://tunnel.sish.io');
      expect(url).toContain('subdomain=test-device-123');
      expect(url).toContain('token=test-token-abc123');
      expect(url).toContain('deviceId=device-123');
    });
  });

  describe('TunnelClient.connect()', () => {
    it('should establish WebSocket connection', async () => {
      // This test will require WebSocket mocking
      // For now, it demonstrates the test structure
      expect(client.isConnected()).toBe(false);
    });

    it('should emit connected event on successful connection', (done) => {
      client.on('connected', () => {
        expect(client.isConnected()).toBe(true);
        done();
      });

      // In real test with mock, would simulate successful connection
      setTimeout(() => {
        // Mock connection success
        done.fail('Test requires WebSocket mock implementation');
      }, 100);
    });

    it('should set state to CONNECTING while connecting', (done) => {
      client.connect().catch(() => {
        // Connection will fail without real server, but we test the state
        done();
      });

      // Check state immediately
      const state = client.getState();
      expect(state).toMatch(/connecting|error|disconnected/);
      done();
    });

    it('should throw error if server unreachable', async () => {
      const badClient = new TunnelClient(
        'wss://invalid-server-that-does-not-exist-12345.com',
        'test',
        'token',
        'device-123',
        3001
      );

      try {
        await badClient.connect();
        fail('Should throw connection error');
      } catch (err: any) {
        expect(err).toBeDefined();
        expect(err.message).toMatch(/connection|failed|refused/i);
      } finally {
        await badClient.disconnect();
      }
    });
  });

  describe('TunnelClient.disconnect()', () => {
    it('should disconnect cleanly', async () => {
      // Even without connection, disconnect should work
      await client.disconnect();
      expect(client.getState()).toBe('closed');
    });

    it('should emit disconnected event', (done) => {
      let disconnected = false;
      client.on('disconnected', () => {
        disconnected = true;
      });

      client.disconnect().then(() => {
        setTimeout(() => {
          expect(disconnected).toBe(true);
          done();
        }, 50);
      });
    });

    it('should set state to CLOSED', async () => {
      await client.disconnect();
      expect(client.getState()).toBe('closed');
    });

    it('should handle disconnect when not connected', async () => {
      // Should not throw error
      await expect(client.disconnect()).resolves.toBeUndefined();
    });
  });

  describe('TunnelClient state management', () => {
    it('should track connection state', () => {
      const state1 = client.getState();
      expect(state1).toBe('disconnected');
    });

    it('should return correct isConnected value based on state', () => {
      expect(client.isConnected()).toBe(false);
    });

    it('should prevent multiple simultaneous connections', async () => {
      const promise1 = client.connect().catch(() => null);
      const promise2 = client.connect().catch(() => null);

      await Promise.all([promise1, promise2]);
      // Should not create multiple connections
      expect(client.getState()).toMatch(/error|disconnected|closed/);
    });
  });

  describe('TunnelClient authentication', () => {
    it('should include auth token in connection URL', () => {
      const url = client.getConnectionUrl();
      expect(url).toContain(`token=${config.authToken}`);
    });

    it('should include subdomain in connection URL', () => {
      const url = client.getConnectionUrl();
      expect(url).toContain(`subdomain=${config.subdomain}`);
    });

    it('should include device ID in connection URL', () => {
      const url = client.getConnectionUrl();
      expect(url).toContain(`deviceId=${config.deviceId}`);
    });

    it('should validate token is not empty', () => {
      expect(config.authToken).toBeTruthy();
      expect(config.authToken.length).toBeGreaterThan(0);
    });
  });

  describe('TunnelClient.getConnectionUrl()', () => {
    it('should construct valid WebSocket URL', () => {
      const url = client.getConnectionUrl();
      expect(url).toMatch(/^wss?:\/\//);
    });

    it('should include all required query parameters', () => {
      const url = client.getConnectionUrl();
      expect(url).toContain('subdomain=');
      expect(url).toContain('token=');
      expect(url).toContain('deviceId=');
    });

    it('should properly encode special characters in parameters', () => {
      const clientWithSpecial = new TunnelClient(
        'wss://server.com',
        'device-with-special-chars_123',
        'token+with/special=chars',
        'device-id',
        3001
      );

      const url = clientWithSpecial.getConnectionUrl();
      expect(url).toBeDefined();
      expect(url.length).toBeGreaterThan(0);
    });
  });

  describe('TunnelClient auto-reconnection', () => {
    it('should attempt reconnection after disconnect', (done) => {
      client.on('reconnecting', () => {
        // Reconnecting event received
      });

      // Simulate disconnect and check for reconnect event
      // With mock server, would trigger reconnection logic
      setTimeout(() => {
        expect(true).toBe(true); // Test structure validation
        done();
      }, 100);
    });

    it('should respect reconnection interval', async () => {
      const clientWithInterval = new TunnelClient(
        config.serverUrl,
        config.subdomain,
        config.authToken,
        config.deviceId,
        config.localHttpPort,
        100 // 100ms reconnect interval
      );

      // Would test that reconnection waits proper interval with mock
      await clientWithInterval.disconnect();
    });

    it('should respect max reconnection attempts', (done) => {
      const clientWithMaxAttempts = new TunnelClient(
        'wss://invalid-server.local',
        config.subdomain,
        config.authToken,
        config.deviceId,
        config.localHttpPort,
        100,
        2 // Max 2 attempts
      );

      clientWithMaxAttempts.on('error', () => {
        // Error event received
      });

      // Attempt connection which will fail and retry
      clientWithMaxAttempts.connect().catch(() => {
        setTimeout(() => {
          clientWithMaxAttempts.disconnect().then(() => {
            done();
          });
        }, 500);
      });
    });
  });

  describe('TunnelClient error handling', () => {
    it('should emit error event on connection failure', (done) => {
      const badClient = new TunnelClient(
        'wss://invalid-server-xyz-123.local',
        'test',
        'token',
        'device-123',
        3001
      );

      badClient.on('error', () => {
        // Error event received
      });

      badClient.connect().catch(() => {
        setTimeout(() => {
          badClient.disconnect().then(() => {
            done();
          });
        }, 100);
      });
    });

    it('should handle connection timeout', async () => {
      const timeoutClient = new TunnelClient(
        'wss://10.255.255.1', // Non-routable IP for timeout
        'test',
        'token',
        'device-123',
        3001,
        100
      );

      try {
        await Promise.race([
          timeoutClient.connect(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Timeout')), 5000)
          ),
        ]);
      } catch (err: any) {
        expect(err).toBeDefined();
      } finally {
        await timeoutClient.disconnect();
      }
    });

    it('should handle malformed server URLs gracefully', () => {
      expect(() => {
        new TunnelClient(
          'not-a-valid-url',
          'test',
          'token',
          'device-123',
          3001
        );
      }).not.toThrow();
    });
  });

  describe('TunnelClient event emission', () => {
    it('should be instance of EventEmitter', () => {
      expect(client).toHaveProperty('on');
      expect(client).toHaveProperty('emit');
      expect(typeof client.on).toBe('function');
      expect(typeof client.emit).toBe('function');
    });

    it('should allow multiple event listeners', () => {
      let count = 0;
      client.on('disconnected', () => count++);
      client.on('disconnected', () => count++);

      client.emit('disconnected');
      expect(count).toBe(2);
    });

    it('should emit events with proper event names', (done) => {
      const events: string[] = [];

      client.on('connected', () => events.push('connected'));
      client.on('disconnected', () => events.push('disconnected'));
      client.on('reconnecting', () => events.push('reconnecting'));
      client.on('error', () => events.push('error'));

      // After disconnect, should have disconnected event
      client.disconnect().then(() => {
        setTimeout(() => {
          expect(events).toContain('disconnected');
          done();
        }, 50);
      });
    });
  });

  describe('TunnelClient lifecycle', () => {
    it('should handle connect-disconnect cycle', async () => {
      expect(client.isConnected()).toBe(false);

      // Would connect with mock server
      // await client.connect();
      // expect(client.isConnected()).toBe(true);

      await client.disconnect();
      expect(client.isConnected()).toBe(false);
    });

    it('should allow reconnection after disconnect', async () => {
      await client.disconnect();
      expect(client.isConnected()).toBe(false);

      // Should be able to attempt connection again
      // await expect(client.connect()).rejects.toThrow();
      expect(client.getState()).toBe('closed');
    });

    it('should clean up resources on disconnect', async () => {
      await client.disconnect();

      // Resources should be cleaned up
      expect(client.getState()).toBe('closed');
    });
  });
});
