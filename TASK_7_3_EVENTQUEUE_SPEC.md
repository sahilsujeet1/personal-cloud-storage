# Task 7.3: EventQueue Service Specification

**Status**: Specification Phase (RED tests to follow)  
**Module**: Client Service (9-11)  
**Date**: September 8, 2026  

---

## Executive Summary

EventQueue is a local persistence layer that buffers file change events to SQLite when the tunnel is unavailable, and retries them when connectivity is restored. It provides offline-first sync with deduplication, TTL cleanup, and retry logic.

---

## Purpose & Motivation

When the TunnelClient disconnects, we need to:
1. **Buffer events** - Store file changes to local database
2. **Retry on reconnect** - Forward buffered events when connection restored
3. **Deduplicate** - Don't send duplicate changes for same file
4. **Cleanup** - Remove old events after TTL expires
5. **Rate limit** - Avoid overwhelming server with retry bursts

Without EventQueue, events generated while offline are lost, creating sync inconsistencies.

---

## Architecture

```
FileSystemMonitor
      ↓ (FileChangeEvent)
   EventQueue
      ├─ SQLite database (/data/events.db)
      ├─ Queue buffer (in-memory pending)
      ├─ Deduplication map
      └─ Retry scheduler
         ↓ (send to TunnelClient)
      Backend API
```

### Data Flow

1. **Event Reception**: FileSystemMonitor emits FileChangeEvent
2. **Queue Storage**: EventQueue stores in SQLite with metadata
3. **Deduplication**: Check existing events for same file
4. **Persistence**: Save to disk immediately
5. **Retry Loop**: Attempt to send buffered events
6. **Cleanup**: Remove events older than TTL

---

## Core Concepts

### Events

```typescript
interface QueuedEvent {
  id: string;              // UUID
  type: 'create' | 'modify' | 'delete';
  filePath: string;
  fileSize: number;
  sha256: string;
  timestamp: number;       // ms since epoch
  attempts: number;        // retry count
  lastAttempt?: number;    // last retry timestamp
  ttl: number;             // ms until auto-removal
  status: 'pending' | 'sent' | 'failed';
}
```

### Queue States

- **pending**: In queue, awaiting retry
- **sent**: Successfully delivered
- **failed**: Retry limit exceeded

### Storage

SQLite database with events table:
```sql
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  filePath TEXT NOT NULL,
  fileSize INTEGER,
  sha256 TEXT,
  timestamp INTEGER NOT NULL,
  attempts INTEGER DEFAULT 0,
  lastAttempt INTEGER,
  ttl INTEGER NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(filePath, timestamp, type)
);
```

---

## Public API

### Constructor

```typescript
constructor(dbPath: string, batchSize: number = 50, ttlMs: number = 86400000)
// dbPath: Path to SQLite database file
// batchSize: Max events to send per retry batch (50)
// ttlMs: Time-to-live for events (24 hours default)
```

### Methods

#### `enqueue(event: FileChangeEvent): Promise<void>`
Add a file change event to the queue.

**Behavior**:
- Validate event structure
- Check deduplication (same file + type within 1s)
- Store in SQLite with pending status
- Emit 'enqueued' event
- Throw if database error

**Example**:
```typescript
await eventQueue.enqueue({
  type: 'modify',
  filePath: '/data/file.txt',
  fileSize: 1024,
  sha256: 'abc123...',
  timestamp: Date.now(),
  deviceId: 'device-123'
});
```

#### `dequeue(count?: number): Promise<QueuedEvent[]>`
Get pending events (doesn't remove them).

**Behavior**:
- Return up to `count` pending events (default: batchSize)
- Ordered by timestamp (oldest first)
- Don't remove from queue (caller does that)
- Include retry count metadata

#### `remove(eventIds: string[]): Promise<void>`
Mark events as sent/remove from queue.

**Behavior**:
- Update status to 'sent' in database
- Remove from in-memory pending list
- Emit 'processed' event
- Batch delete for efficiency

#### `failed(eventId: string, error?: Error): Promise<void>`
Mark event as failed and increment retry count.

**Behavior**:
- Increment attempts counter
- Update lastAttempt timestamp
- If maxRetries exceeded, move to 'failed' status
- Schedule next retry
- Emit 'retry' event with backoff info

#### `cleanup(): Promise<number>`
Remove expired events from queue.

**Behavior**:
- Delete events where created_at + ttl < now
- Return count of removed events
- Run automatically on interval
- Can be called manually

#### `getStats(): QueueStats`
Get queue statistics.

**Returns**:
```typescript
interface QueueStats {
  total: number;           // Total events in queue
  pending: number;         // Awaiting delivery
  sent: number;            // Successfully delivered
  failed: number;          // Max retries exceeded
  size: number;            // Total size in bytes
  oldest: number;          // Oldest event timestamp
  newestt: number;         // Newest event timestamp
}
```

#### `start(): Promise<void>`
Initialize database and start background cleanup/retry.

**Behavior**:
- Create SQLite database if needed
- Create tables if not exist
- Load pending events from disk
- Start cleanup interval (every 1 hour)
- Start retry scheduler
- Emit 'started' event

#### `stop(): Promise<void>`
Gracefully shutdown queue.

**Behavior**:
- Stop retry scheduler
- Stop cleanup interval
- Flush any pending writes
- Close database connection
- Emit 'stopped' event

---

## Event Emission

EventQueue extends EventEmitter and emits:

### 'enqueued'
```typescript
eventQueue.on('enqueued', (event: QueuedEvent) => {});
// Fired when event added to queue
```

### 'retry'
```typescript
eventQueue.on('retry', (info: {
  eventId: string;
  attempt: number;
  nextRetryIn: number; // ms
}) => {});
// Fired when retry scheduled
```

### 'processed'
```typescript
eventQueue.on('processed', (eventIds: string[]) => {});
// Fired when events marked as sent
```

### 'cleanup'
```typescript
eventQueue.on('cleanup', (count: number) => {});
// Fired when expired events removed (count removed)
```

### 'error'
```typescript
eventQueue.on('error', (error: Error) => {});
// Fired on database/critical errors
```

---

## Configuration & Defaults

```typescript
const queue = new EventQueue('./data/events.db', {
  batchSize: 50,           // Events per batch
  ttlMs: 86400000,         // 24 hours
  maxRetries: 3,           // Attempts before giving up
  retryDelayMs: 5000,      // Initial retry delay (ms)
  retryBackoffFactor: 2,   // Exponential backoff multiplier
  cleanupIntervalMs: 3600000, // Cleanup every 1 hour
});
```

---

## Deduplication Strategy

Same event = (filePath, type, timestamp within 1s)

When new event arrives:
1. Check if same filePath with same type within last 1s
2. If yes: skip (increment counter only)
3. If no: add to queue

**Rationale**: Prevents duplicate syncs for rapid changes to same file (editors write multiple times).

---

## Retry Logic

Exponential backoff with jitter:

```typescript
// Attempt 1: 5s delay
// Attempt 2: 10s delay (5s * 2)
// Attempt 3: 20s delay (10s * 2)
// Attempt 4: Failure (max retries = 3)

delay = baseDelay * (backoffFactor ^ (attempt - 1))
jitter = Math.random() * delay * 0.1  // ±10% randomization
```

---

## Integration with TunnelClient

EventQueue should emit events that TunnelClient can listen to:

```typescript
const queue = new EventQueue(...);
const tunnel = new TunnelClient(...);

queue.on('retry', async (info) => {
  if (tunnel.isConnected()) {
    const events = await queue.dequeue(50);
    // Send to backend
  }
});

tunnel.on('connected', async () => {
  const stats = queue.getStats();
  if (stats.pending > 0) {
    // Flush pending events
  }
});
```

---

## Storage Location

SQLite database stored at: `./data/events.db` (relative to client service)

Benefits:
- Persists across app restarts
- Atomic transactions
- Efficient querying
- Standard SQL interface
- Built-in locking

---

## Error Handling

### Database Errors
- Connection failures → emit 'error', don't crash
- Constraint violations → log, skip event
- Disk full → emit 'error', pause new enqueues

### Retry Failures
- Network errors → exponential backoff
- Auth errors → stop retrying, emit 'error'
- Timeout → treat as temporary, retry

### Cleanup Errors
- DB access issues → log, continue
- Don't stop main loop

---

## Performance Considerations

### Database Optimization
- Index on (filePath, timestamp, type)
- Index on status for queries
- Batch writes with transactions
- Vacuum periodically

### Memory Usage
- Keep max 1000 pending events in memory
- Lazy load from disk as needed
- Clear in-memory cache when full

### Cleanup Strategy
- Run cleanup in background (1 hour interval)
- Don't block main event loop
- Stagger with other background tasks

---

## Test Requirements (RED Phase)

### Constructor Tests (3)
1. Create with default config
2. Create with custom config  
3. Validate db path parameter

### Enqueue Tests (5)
1. Enqueue single event
2. Enqueue multiple events
3. Deduplicate duplicate events
4. Store metadata correctly
5. Emit 'enqueued' event

### Dequeue Tests (4)
1. Dequeue pending events
2. Dequeue respects batch size
3. Dequeue returns oldest first
4. Dequeue when empty returns []

### Remove Tests (3)
1. Remove single event
2. Remove multiple events
3. Emit 'processed' event

### Failed Tests (3)
1. Mark event as failed
2. Increment retry count
3. Emit 'retry' event

### Cleanup Tests (3)
1. Remove expired events
2. Keep non-expired events
3. Return count removed

### Stats Tests (2)
1. Get queue statistics
2. Stats include all fields

### Lifecycle Tests (2)
1. Start/stop database
2. Load events on start

### Integration Tests (2)
1. TunnelClient integration
2. FileSystemMonitor integration

**Total: 27 tests expected**

---

## Success Criteria

✅ All 27 tests passing  
✅ 0 database errors in stress testing  
✅ Deduplication prevents >90% of duplicates  
✅ Cleanup removes all expired events  
✅ Retry backoff prevents server overwhelm  
✅ SQLite database created and persisted  
✅ No memory leaks in long-running tests  
✅ TypeScript strict mode compliance  

---

## Dependencies

- `sqlite3` ^5.1.6 - SQLite driver
- `uuid` ^9.0.0 - Event ID generation (already available)
- `events` - Built-in EventEmitter (Node.js standard)

---

## Files to Create/Modify

### Create
- `client-service/src/services/event-queue.ts` - Main implementation

### Modify
- `.claude/PHASE_5_PLAN.md` - Update with Task 7.3 progress
- `client-service/__tests__/event-queue.spec.ts` - RED phase tests

---

## Next Steps

1. **RED Phase**: Write 27 comprehensive tests
2. **GREEN Phase**: Implement EventQueue to pass all tests
3. **REFACTOR Phase**: Optimize code and clean up
4. **COMMIT**: Atomic git commit with clear message

---

## Related Tasks

- **Task 7.1** (FileSystemMonitor): Source of events for EventQueue
- **Task 7.2** (TunnelClient): Consumer of queued events  
- **Integration**: Wire EventQueue between Monitor and Client

---

**Specification Status**: COMPLETE ✅  
**Estimated Implementation Time**: 3-4 hours  
**Ready for RED Phase**: YES
