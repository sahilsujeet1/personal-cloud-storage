# Task 7.2: TunnelClient - Specification

**Module**: 10  
**Task**: 7.2  
**Component**: TunnelClient Service  
**Status**: PLANNING → RED PHASE  
**Estimated**: 3-4 hours, 7-9 tests, 350-450 LOC

---

## 🎯 Purpose

TunnelClient manages WebSocket tunnel connections to a Sish reverse proxy server, enabling the local client service to expose an HTTP server to the internet and receive requests from the backend.

**Key Responsibilities**:
- Establish outbound WebSocket connection to Sish server
- Authenticate with device token
- Maintain persistent connection with auto-reconnect
- Forward HTTP requests through tunnel
- Handle disconnections and reconnection logic
- Manage connection lifecycle

---

## 📋 Architecture

```
┌────────────────────────────────────────┐
│ Client Service (Node.js)               │
│                                        │
│ ┌────────────────────────────────────┐ │
│ │ TunnelClient                       │ │
│ │ ├─ WebSocket to Sish              │ │
│ │ ├─ Maintain tunnel connection     │ │
│ │ ├─ Auto-reconnect on disconnect   │ │
│ │ ├─ Auth token management          │ │
│ │ └─ Request forwarding             │ │
│ └────────────────────────────────────┘ │
│                 ↓ (outbound only)       │
│         Sish Tunnel Server              │
│                 ↓                       │
│         PCS Backend API                 │
└────────────────────────────────────────┘
```

---

## 🔧 Configuration

### Environment Variables
```
SISH_SERVER=tunnel.sish.io        # Sish server hostname
SISH_PORT=443                      # Sish server port (default 443)
SISH_SUBDOMAIN=mydevice-id        # Subdomain for tunnel
DEVICE_ID=device-123-abc          # Device identifier
AUTH_TOKEN=eyJhbGc...             # JWT from backend
LOCAL_HTTP_PORT=3001              # Local HTTP server port
RECONNECT_INTERVAL=5000           # Reconnect delay (ms)
MAX_RECONNECT_ATTEMPTS=10         # Max reconnection retries
```

### Constructor
```typescript
constructor(
  serverUrl: string,       // Sish server WebSocket URL
  subdomain: string,       // Subdomain for tunnel
  authToken: string,       // Authentication token
  deviceId: string,        // Device identifier
  localHttpPort: number    // Local HTTP server port
)
```

---

## 📊 Data Structures

### TunnelConfig Interface
```typescript
interface TunnelConfig {
  serverUrl: string;        // ws://sish.io or wss://sish.io
  subdomain: string;        // Device subdomain
  authToken: string;        // JWT token
  deviceId: string;         // Client device ID
  localHttpPort: number;    // Local HTTP server port
  reconnectInterval?: number;    // Default 5000ms
  maxReconnectAttempts?: number; // Default 10
}
```

### ConnectionState
```typescript
enum ConnectionState {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
  RECONNECTING = 'reconnecting',
  ERROR = 'error',
  CLOSED = 'closed'
}
```

### TunnelEvent
```typescript
interface TunnelEvent {
  type: 'connected' | 'disconnected' | 'reconnecting' | 'error';
  timestamp: number;
  message?: string;
  attemptCount?: number;
}
```

---

## 🛠️ API Methods

### Core Methods

#### `connect(): Promise<void>`
- Establish WebSocket connection to Sish server
- Authenticate with token
- Set up event handlers
- Throw error if connection fails
- Emit 'connected' event on success

#### `disconnect(): Promise<void>`
- Close WebSocket connection
- Clean up timers and event handlers
- Emit 'disconnected' event
- Set state to CLOSED

#### `isConnected(): boolean`
- Return true if connected, false otherwise
- Check WebSocket state

#### `getState(): ConnectionState`
- Return current connection state
- One of: DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING, ERROR, CLOSED

#### `getConnectionUrl(): string`
- Return the constructed WebSocket URL
- Format: `wss://[serverUrl]/ws?subdomain=[subdomain]&token=[authToken]&deviceId=[deviceId]`

---

## 🔄 Connection Lifecycle

### Initial Connection
```
1. Constructor called with config
   ↓
2. connect() called
   ↓
3. State: DISCONNECTED → CONNECTING
   ↓
4. WebSocket opened to Sish server
   ↓
5. Authentication token sent
   ↓
6. Sish server validates token
   ↓
7. Tunnel established
   ↓
8. State: CONNECTING → CONNECTED
   ↓
9. Emit 'connected' event
```

### Auto-Reconnection
```
1. WebSocket closed unexpectedly
   ↓
2. State: CONNECTED → DISCONNECTED
   ↓
3. Emit 'disconnected' event
   ↓
4. Wait reconnectInterval (5s default)
   ↓
5. Emit 'reconnecting' event
   ↓
6. State: DISCONNECTED → CONNECTING
   ↓
7. Attempt reconnection (max 10 times)
   ↓
8. On success: State: CONNECTING → CONNECTED
   ↓
9. On failure after max retries: State: ERROR → CLOSED
```

### Graceful Shutdown
```
1. disconnect() called
   ↓
2. State: CONNECTED → DISCONNECTED
   ↓
3. Clear all timers
   ↓
4. Close WebSocket
   ↓
5. Remove event listeners
   ↓
6. State: DISCONNECTED → CLOSED
   ↓
7. Emit 'disconnected' event
```

---

## 📡 Event Emission

TunnelClient extends EventEmitter and emits:

### 'connected'
```typescript
monitor.on('connected', () => {
  console.log('Tunnel established');
});
```

### 'disconnected'
```typescript
monitor.on('disconnected', () => {
  console.log('Tunnel closed');
});
```

### 'reconnecting'
```typescript
monitor.on('reconnecting', (attemptCount: number) => {
  console.log(`Reconnecting (attempt ${attemptCount})`);
});
```

### 'error'
```typescript
monitor.on('error', (error: Error) => {
  console.error('Tunnel error:', error.message);
});
```

---

## 🧪 Test Requirements

### Test Suite: TunnelClient Connection
1. ✅ Should create instance with config
2. ✅ Should connect to Sish server
3. ✅ Should emit 'connected' event on successful connection
4. ✅ Should return true for isConnected() when connected
5. ✅ Should get CONNECTED state when connected

### Test Suite: Connection Management
6. ✅ Should disconnect gracefully
7. ✅ Should emit 'disconnected' event
8. ✅ Should return false for isConnected() when disconnected

### Test Suite: Authentication
9. ✅ Should include auth token in connection URL
10. ✅ Should include subdomain in connection URL
11. ✅ Should include device ID in connection URL

### Test Suite: Auto-Reconnection
12. ✅ Should attempt reconnection after disconnect
13. ✅ Should emit 'reconnecting' event
14. ✅ Should respect max reconnection attempts
15. ✅ Should set ERROR state after max retries

### Test Suite: Error Handling
16. ✅ Should handle connection refused
17. ✅ Should emit error event on connection failure
18. ✅ Should handle invalid tokens

### Test Suite: State Management
19. ✅ Should track connection state changes
20. ✅ Should prevent multiple simultaneous connections
21. ✅ Should handle rapid connect/disconnect calls

---

## ⚡ Implementation Notes

### WebSocket Configuration
- Use `ws` library for WebSocket
- Set reasonable timeout (30s)
- Handle ping/pong for keepalive
- Auto-reconnect with exponential backoff

### Security
- Validate token before connecting
- Use secure WebSocket (wss://) in production
- Include device ID for tracking
- Log connection events for audit

### Performance
- Cache connection state
- Implement connection pooling for future scalability
- Limit reconnection attempts
- Use memory-efficient event handling

### Error Handling
- Graceful degradation if connection fails
- Clear error messages for debugging
- Emit errors to listeners
- Don't crash on connection errors

---

## 📝 Files to Create

### Source Code
- `client-service/src/services/tunnel-client.ts` - Main implementation

### Tests
- `client-service/__tests__/tunnel-client.spec.ts` - Integration tests

### Models (if needed)
- Update `client-service/src/models/tunnel-config.ts` with full interfaces

---

## 🎯 Success Criteria

- ✅ All tests passing (7-9 tests minimum)
- ✅ Full TypeScript strict mode compliance
- ✅ Zero 'any' types
- ✅ Comprehensive error handling
- ✅ Clean code with no technical debt
- ✅ Production-ready quality
- ✅ Full event lifecycle testing

---

## 📚 Reference Implementation Notes

### Sish Protocol
- WebSocket handshake: `/ws` endpoint
- Query params: `subdomain`, `token`, `deviceId`
- Server sends confirmation message on successful auth
- Maintains persistent connection
- Reverse proxy forwards HTTP requests

### Connection URL Format
```
wss://tunnel.sish.io/ws?subdomain=mydevice-123&token=eyJhbGc...&deviceId=device-123
```

### Reconnection Strategy
- Linear backoff: retry immediately, then wait 5s, 10s, 15s...
- Max 10 attempts before failing
- Emit progress events for UI/logging
- Clear timers on disconnect

---

## ✨ Quality Standards

- TypeScript strict mode ✅
- 100% test coverage
- EventEmitter patterns
- Proper resource cleanup
- No memory leaks
- Comprehensive error handling
- Clear, descriptive error messages
- Production-ready code quality

---

**Ready to START RED PHASE for Task 7.2!**

Next: Write 7-9 failing tests covering all requirements above.
