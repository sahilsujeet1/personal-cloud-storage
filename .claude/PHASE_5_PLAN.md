# Phase 5: Client Service - Detailed Plan

**Status**: Planning ✅
**Focus**: Desktop Client Service Implementation  
**Duration**: Estimated 3-4 weeks (6-8 sessions)
**Modules**: 9-11

---

## 🎯 Phase 5 Overview

Phase 5 focuses on building the **Client Service** - a local desktop application that runs on user machines to:

1. **Monitor local file systems** for changes (creation, modification, deletion)
2. **Manage tunnel connections** to the backend via Sish
3. **Sync changes in real-time** with the backend
4. **Queue events offline** when disconnected
5. **Handle authentication** with backend APIs

This is the critical bridge between user machines and the PCS backend.

---

## 📦 Module Breakdown

### Module 9: File System Monitor Service
**Task**: 7.1 - FileSystemMonitor

**Responsibilities**:
- Watch local file system for changes
- Detect: file creation, modification, deletion
- Debounce rapid changes
- Ignore system files and temp directories
- Track file metadata (size, modified date, hash)

**Technologies**:
- chokidar (file system watcher)
- Node.js fs module
- crypto for file hashing

**Estimated**:
- 3-4 hours development
- 6-8 tests
- 300-400 LOC

---

### Module 10: Tunnel Client Service
**Task**: 7.2 - TunnelClient

**Responsibilities**:
- Establish outbound connection to Sish tunnel server
- Manage tunnel lifecycle
- Auto-reconnect on disconnect
- Expose local HTTP server to internet
- Handle authentication tokens

**Technologies**:
- ws library (WebSocket client)
- http module
- axios for HTTP requests

**Estimated**:
- 3-4 hours development
- 7-9 tests
- 350-450 LOC

---

### Module 11: Event Queue Service
**Task**: 7.3 - EventQueue

**Responsibilities**:
- Queue file change events locally (SQLite)
- Persist when offline
- Retry failed uploads
- Deduplication (same file multiple events)
- TTL cleanup (old events)

**Technologies**:
- SQLite (local database)
- Queue pattern
- TTL/expiry logic

**Estimated**:
- 3-4 hours development
- 6-7 tests
- 250-350 LOC

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────┐
│         Client Service (Node.js Desktop App)        │
├─────────────────────────────────────────────────────┤
│                                                       │
│  ┌──────────────────────────────────────────────┐   │
│  │ File System Monitor                          │   │
│  │ ├─ Watch /mnt/drives                         │   │
│  │ ├─ Detect changes (create/modify/delete)     │   │
│  │ ├─ Debounce rapid changes (500ms)            │   │
│  │ └─ Emit FileChangeEvent                      │   │
│  └────────────┬─────────────────────────────────┘   │
│               │                                       │
│  ┌────────────▼─────────────────────────────────┐   │
│  │ Event Queue (SQLite)                         │   │
│  │ ├─ Store pending events                      │   │
│  │ ├─ Retry on network failure                  │   │
│  │ ├─ Deduplicate events                        │   │
│  │ └─ Queue table schema                        │   │
│  └────────────┬─────────────────────────────────┘   │
│               │                                       │
│  ┌────────────▼─────────────────────────────────┐   │
│  │ Tunnel Client                                │   │
│  │ ├─ Connect to Sish server                    │   │
│  │ ├─ Maintain tunnel                           │   │
│  │ ├─ Auto-reconnect                            │   │
│  │ └─ Route API requests through tunnel         │   │
│  └────────────┬─────────────────────────────────┘   │
│               │                                       │
│  ┌────────────▼─────────────────────────────────┐   │
│  │ HTTP Server (localhost:3001)                 │   │
│  │ ├─ File access endpoints                     │   │
│  │ ├─ Drive listing                             │   │
│  │ └─ Folder navigation                         │   │
│  └──────────────────────────────────────────────┘   │
│                                                       │
└──────────────────────┬───────────────────────────────┘
                       │ Outbound only connection
                ┌──────▼──────────┐
                │ Sish Tunnel     │
                │ sish.io         │
                └──────┬──────────┘
                       │ Reverse proxy
                ┌──────▼──────────┐
                │ PCS Backend     │
                │ API Server      │
                └─────────────────┘
```

---

## 🔄 Data Flow

### File Change Detected

```
1. File System Monitor detects change
   ↓
2. Emit FileChangeEvent { type, path, hash }
   ↓
3. Event Queue stores event (SQLite)
   ↓
4. POST /api/v1/events to backend
   (via tunnel through Sish)
   ↓
5. Backend processes and broadcasts via WebSocket
   ↓
6. Frontend updates UI (real-time!)
```

### Offline Scenario

```
1. Network disconnected
   ↓
2. Event Queue buffers events in SQLite
   ↓
3. [User continues working...]
   ↓
4. Network restored, tunnel reconnects
   ↓
5. Event Queue retries buffered events
   ↓
6. Backend receives all queued events
   ↓
7. Frontend sync catches up
```

---

## 🧪 Test Strategy

### Module 9: FileSystemMonitor Tests
- Watch local directory
- Detect file creation
- Detect file modification
- Detect file deletion
- Debounce rapid changes
- Ignore system files
- Track file metadata

### Module 10: TunnelClient Tests
- Connect to tunnel server
- Maintain connection
- Auto-reconnect on disconnect
- Authentication with token
- Forward HTTP requests
- Handle connection errors

### Module 11: EventQueue Tests
- Store events in SQLite
- Retrieve pending events
- Retry failed uploads
- Deduplicate events
- TTL cleanup
- Handle database errors

---

## 📋 Implementation Checklist

### Phase 5, Task 7.1: FileSystemMonitor
- [ ] RED: Write failing tests
- [ ] GREEN: Implement FileSystemMonitor
- [ ] Implement file watching with chokidar
- [ ] Add debouncing logic
- [ ] Add metadata extraction
- [ ] Refactor: code quality review
- [ ] Commit with clear message

### Phase 5, Task 7.2: TunnelClient
- [ ] RED: Write failing tests
- [ ] GREEN: Implement TunnelClient
- [ ] WebSocket connection management
- [ ] Auto-reconnection logic
- [ ] Token-based authentication
- [ ] Refactor: code quality review
- [ ] Commit with clear message

### Phase 5, Task 7.3: EventQueue
- [ ] RED: Write failing tests
- [ ] GREEN: Implement EventQueue
- [ ] SQLite schema and migrations
- [ ] Queue CRUD operations
- [ ] Retry mechanism
- [ ] Deduplication logic
- [ ] Refactor: code quality review
- [ ] Commit with clear message

---

## 🛠️ Technology Stack

### Dependencies to Install
```json
{
  "chokidar": "^3.5.3",           // File system watcher
  "sqlite3": "^5.1.6",            // Local database
  "ws": "^8.13.0",                // WebSocket client
  "axios": "^1.6.0",              // HTTP client
  "dotenv": "^16.3.1",            // Environment variables
  "uuid": "^9.0.0",               // ID generation
  "typescript": "^5.2.2",          // Type safety
  "jest": "^29.7.0",              // Testing
  "ts-jest": "^29.1.1"            // TypeScript testing
}
```

### Project Structure
```
client-service/
├── src/
│   ├── services/
│   │   ├── file-system-monitor.ts  (Task 7.1)
│   │   ├── tunnel-client.ts         (Task 7.2)
│   │   └── event-queue.ts           (Task 7.3)
│   ├── models/
│   │   ├── file-change-event.ts
│   │   └── tunnel-config.ts
│   ├── config/
│   │   └── environment.ts
│   └── index.ts
├── __tests__/
│   ├── file-system-monitor.spec.ts
│   ├── tunnel-client.spec.ts
│   └── event-queue.spec.ts
├── package.json
├── tsconfig.json
├── jest.config.js
└── README.md
```

---

## 🎯 Success Criteria

### Phase 5 Complete When:
- ✅ All 3 modules implemented (Tasks 7.1, 7.2, 7.3)
- ✅ 20+ integration tests written and passing
- ✅ 1,000+ LOC production code
- ✅ Full offline support with event queueing
- ✅ WebSocket tunnel established and maintained
- ✅ File monitoring working on all platforms
- ✅ Clean git history with atomic commits
- ✅ Comprehensive documentation

### Integration Testing:
- ✅ Client service connects to backend
- ✅ File changes sync to frontend in real-time
- ✅ Offline events queue and replay
- ✅ Multiple clients sync with each other
- ✅ Large file uploads work
- ✅ Network interruptions handled gracefully

---

## 📈 Velocity Targets

### Per Task Estimate
- **Task 7.1**: 3-4 hours, 6-8 tests, 300-400 LOC
- **Task 7.2**: 3-4 hours, 7-9 tests, 350-450 LOC
- **Task 7.3**: 3-4 hours, 6-7 tests, 250-350 LOC

### Phase 5 Total
- **Duration**: 3 sessions (9-12 hours)
- **Tests**: 20+ integration tests
- **Code**: 1,000-1,200 LOC production
- **Quality**: >80% test coverage
- **Architecture**: Production-ready

---

## 🔗 Dependencies & Integration Points

### Backend Integration
- ✅ POST /api/v1/devices/{id}/events (event upload)
- ✅ GET /api/v1/auth/refresh (token refresh)
- ✅ WebSocket device:changes (receive updates)

### Frontend Integration
- ✅ Receive real-time file updates via WebSocket
- ✅ FileBrowserScreen uses these events
- ✅ Automatic UI refresh on file changes

### Environment Configuration
```
BACKEND_URL=https://pcs.example.com
DEVICE_ID=device-123-abc
AUTH_TOKEN=eyJhbGciOiJIUzI1NiIs...
SISH_SERVER=tunnel.sish.io
SISH_SUBDOMAIN=mydevice
MONITOR_PATHS=/mnt/drives
```

---

## 🚀 Ready to Start!

All prerequisites complete:
- ✅ Backend APIs ready (Modules 1-7)
- ✅ Frontend complete (Module 8)
- ✅ Architecture designed
- ✅ Test strategy defined
- ✅ TDD workflow proven
- ✅ Team familiar with patterns

**Next**: Start Session 19 with Task 7.1 (FileSystemMonitor) RED phase!

---

## 📚 Reference Materials

### Backend Integration
- Backend API specs in `.claude/SPECS.md` (Modules 1-7)
- Database schema in `backend/src/database/schema.sql`
- WebSocket events in `backend/src/modules/sync/`

### Frontend Reference
- React Native patterns in `frontend/src/`
- Service layer pattern in `frontend/src/services/`
- Testing patterns in `frontend/__tests__/`

### TDD Workflow
- See `.claude/DEVELOPMENT.md` for workflow
- RED-GREEN-REFACTOR-COMMIT cycle
- Atomic commits with full descriptions

---

**Phase 5 is ready to begin! Starting with Task 7.1: FileSystemMonitor**
