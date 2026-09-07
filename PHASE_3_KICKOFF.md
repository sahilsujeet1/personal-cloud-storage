# Phase 3 Kickoff: Tunneling & Real-time Sync (Weeks 7-9)

**Date**: September 7, 2026  
**Status**: 🚀 READY TO START  
**Previous Phase**: Phase 2 ✅ 100% Complete (Module 6: 190 tests, 4,220 LOC)

---

## 🎯 Phase 3 Goals

Implement real-time file synchronization and WebSocket broadcasting so that:

1. **File System Monitoring**: Client detects local file changes instantly
2. **Event Transmission**: Changes sent to backend within 2 seconds
3. **WebSocket Broadcasting**: All connected clients see updates in real-time
4. **Queue Management**: Offline events are queued and replayed on reconnect
5. **Permission-based Delivery**: Only authorized users receive change notifications

---

## 📦 Phase 3 Breakdown: Module 7 (3 Tasks)

### Task 5.1: File System Monitoring (Spec 7.1)

**What**: Detect file changes on the client using chokidar

**SPECS**:
- ✅ Detect file creation, modification, deletion
- ✅ Batch rapid events (debounce 500ms)
- ✅ Ignore temporary files (.tmp, .swp)
- ✅ Emit structured events with metadata

**Tests**: `backend/tests/integration/sync.spec.ts` (File System section)

**Estimated**: 8-10 tests, 2-3 hours

**Deliverables**:
- FileSystemMonitorService class
- Event watching with chokidar
- Debouncing logic
- File filtering

---

### Task 5.2: Event Transmission to Backend (Spec 7.2)

**What**: Send detected events to backend API with offline queueing

**SPECS**:
- ✅ POST events to `/api/v1/sync/events` within 2 seconds
- ✅ Queue events locally if offline (SQLite)
- ✅ Replay on reconnect (FIFO order)
- ✅ Prevent duplicate transmission

**Tests**: `backend/tests/integration/sync.spec.ts` (Transmission section)

**Estimated**: 10-12 tests, 3-4 hours

**Deliverables**:
- Event transmission API integration
- Local event queue (SQLite)
- Offline detection and handling
- Deduplication logic

---

### Task 5.3: WebSocket Broadcasting (Spec 7.3)

**What**: Broadcast file changes to all subscribed clients via WebSocket

**SPECS**:
- ✅ Push changes to `device:{id}:changes` subscribers
- ✅ Permission-based filtering (only authorized users)
- ✅ Handle 1000+ concurrent subscribers with <100ms latency
- ✅ Clean up subscriptions on disconnect

**Tests**: `backend/tests/integration/sync.spec.ts` (Broadcasting section)

**Estimated**: 10-12 tests, 3-4 hours

**Deliverables**:
- SyncService with broadcast logic
- WebSocket event subscription/unsubscription
- Permission filtering
- Connection cleanup

---

## 📊 Phase 3 Metrics

| Task | Spec | Estimated Tests | Estimated Hours | Status |
|------|------|-----------------|-----------------|--------|
| 5.1 | 7.1 | 8-10 | 2-3h | ⏳ READY |
| 5.2 | 7.2 | 10-12 | 3-4h | ⏳ READY |
| 5.3 | 7.3 | 10-12 | 3-4h | ⏳ READY |
| **TOTAL** | - | **28-34** | **8-11h** | ⏳ READY |

---

## 🧪 TDD Workflow (Phase 3)

For EACH task (5.1, 5.2, 5.3):

### Phase 1: RED
```
1. Read Spec 7.X in SPECS.md
2. Write failing tests in sync.spec.ts
3. All tests should fail initially
4. Commit: "test(sync): activate 7.X tests (RED)"
```

### Phase 2: GREEN
```
1. Implement SyncService methods
2. Make all tests pass
3. Verify: npm test -- sync.spec.ts
4. Commit: "feat(sync): implement 7.X (GREEN)"
```

### Phase 3: REFACTOR
```
1. Review code quality
2. Extract helpers, improve readability
3. Keep tests green
4. Commit: "refactor(sync): improve 7.X implementation"
```

---

## 🗂️ Project Structure (Phase 3)

### New Modules to Create

```
backend/src/modules/sync/
├── sync.service.ts              ← Main service
├── file-system-monitor.ts       ← File watching
├── event-transmission.ts        ← Queue & transmission
├── websocket-broadcast.ts       ← WebSocket logic
└── types/
    └── sync.types.ts            ← Type definitions

backend/tests/integration/
└── sync.spec.ts                 ← All tests (RED/GREEN/REFACTOR)
```

### Database Changes

May need to add:
- `sync_events` table (event queue)
- `sync_subscriptions` table (WebSocket subscribers)
- Indexes on `deviceId`, `userId`, `createdAt`

---

## 🔑 Key Technologies (Phase 3)

| Technology | Purpose | Notes |
|-----------|---------|-------|
| **Chokidar** | File system watching | Lightweight, cross-platform |
| **WebSocket** | Real-time broadcasting | Socket.io or native WS |
| **SQLite** | Local event queue | Client-side persistence |
| **PostgreSQL** | Event history | Server-side storage |
| **Redis** | Subscription cache | Fast lookups for authorized users |

---

## ✅ Pre-requisites Check

Before starting Phase 3:

- [ ] Phase 2 (Module 6) is 100% complete ✅ (190 tests passing)
- [ ] `backend/src/modules/storage/` fully implemented ✅
- [ ] All storage tests passing ✅
- [ ] Database schema up-to-date ✅
- [ ] Git history is clean ✅

**Status**: All prerequisites met ✅

---

## 📋 Command Reference

### Run Tests
```bash
# Watch sync tests
cd backend && npm test -- sync.spec.ts --watch

# Run all sync tests once
cd backend && npm test -- sync.spec.ts

# Run with coverage
cd backend && npm test -- sync.spec.ts --coverage
```

### Development
```bash
# Watch TypeScript compilation
npm run build:watch

# Lint code
npm run lint

# Type check
npm run type-check
```

### Git Workflow
```bash
# Create phase branch (optional)
git checkout -b feat/phase-3-sync

# After each task
git add .
git commit -m "feat(sync): implement task 5.X (Spec 7.X) - RED/GREEN/REFACTOR complete"

# Push when phase complete
git push origin feat/phase-3-sync
```

---

## 🎓 Key Learnings from Phase 2 (Apply to Phase 3)

### 1. **Mock Management** ⭐
- **Learned**: Always recreate `jest.fn()` in `beforeEach`, don't just `.mockClear()`
- **Apply to Phase 3**: Use same pattern for WebSocket mocks and event queue mocks

### 2. **Test Isolation**
- **Learned**: Proper setup/teardown is critical for test stability
- **Apply to Phase 3**: Clear subscriptions, event queues between tests

### 3. **TDD Rhythm**
- **Learned**: RED → GREEN → REFACTOR works reliably
- **Apply to Phase 3**: Same discipline, no shortcuts

### 4. **Code Quality Over Refactoring**
- **Learned**: Well-written code works as-is, don't over-refactor
- **Apply to Phase 3**: Focus on correctness first, optimize if needed

---

## 🚀 Next Steps

### Session 10 Plan

**Start with Task 5.1: File System Monitoring**

1. **Create sync.spec.ts** with failing tests for Spec 7.1
2. **Write tests** for:
   - File creation detection
   - File modification detection
   - File deletion detection
   - Event batching/debouncing
   - Temporary file filtering
3. **Implement FileSystemMonitorService**
4. **Run tests** → all should pass
5. **Commit** with clear message

**Estimated**: 2-3 hours for Task 5.1

---

## 📖 Required Reading

Before starting Session 10, read:

1. **[SPECS.md](SPECS.md#spec-71-file-system-monitoring-client)** → Spec 7.1-7.3
2. **[DEVELOPMENT.md](DEVELOPMENT.md)** → Conventions
3. **[docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)** → System design
4. **[docs/DATABASE.md](../docs/DATABASE.md)** → Schema (if changes needed)

---

## 🔒 Security Checklist (Phase 3)

- [ ] WebSocket events include permission verification
- [ ] Only authorized users receive change notifications
- [ ] Event queue doesn't expose sensitive data
- [ ] File paths properly sanitized in events
- [ ] Offline queue is encrypted if stored to disk
- [ ] No plaintext credentials in WebSocket messages

---

## 📞 Quick Reference

**When implementing Task 5.X**:

1. ✅ Read Spec 7.X in SPECS.md
2. ✅ Write tests FIRST (RED)
3. ✅ Implement to pass tests (GREEN)
4. ✅ Refactor for quality (REFACTOR)
5. ✅ Ensure all tests pass
6. ✅ Commit with clear message
7. ✅ Update this document as you learn

---

## 📊 Phase 3 Progress Dashboard

```
Phase 2 (Module 6): ✅ COMPLETE
  Task 4.1 (Folder Listing):     ✅ 12 tests
  Task 4.2 (File Listing):       ✅ 27 tests
  Task 4.3 (File Streaming):     ✅ 53 tests
  Task 4.4 (ZIP Downloads):      ✅ 18 tests
  Task 4.5 (Search):            ✅ 80 tests
  TOTAL:                         ✅ 190 tests, 4,220 LOC

Phase 3 (Module 7): ⏳ READY TO START
  Task 5.1 (File Monitoring):    ⏳ ~8-10 tests
  Task 5.2 (Event Transmission): ⏳ ~10-12 tests
  Task 5.3 (WebSocket Broadcast):⏳ ~10-12 tests
  TOTAL:                         ⏳ ~28-34 tests
```

---

## 🎉 Conclusion

**Phase 2 is complete.** Module 6 delivered 190 passing tests and 4,220 lines of production code in 9 sessions.

**Phase 3 is ready to start.** Real-time sync will complete the backend's core functionality with WebSocket support and file change detection.

**TDD workflow proven effective.** Same approach will continue through Phase 3.

---

**Status**: 🚀 **Ready for Session 10**

*Generated September 7, 2026*
