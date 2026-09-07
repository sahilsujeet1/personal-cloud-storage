---
name: phase-1-implementation-plan
description: Week-by-week breakdown of Phase 1 Foundation implementation
metadata:
  type: project
  date_created: 2026-09-07
---

## Phase 1: Foundation Implementation Plan

**Duration**: Weeks 1-3  
**Goal**: Build authentication, device registration, and basic API  
**Status**: Ready to implement

---

## Week 1: Database & Authentication Foundation

### Goal
Get database schema + AuthService working with tests passing

### Tasks

#### Task 1.1: PostgreSQL Migration - Users Table
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 4 → Database Schema → Users Table

```
GIVEN: Migration file for users table
WHEN: Migration runs
THEN: 
  - Table created with correct columns
  - Indexes on email and username
  - Unique constraints enforced
  - NOT NULL constraints on required fields
```

**Implementation**:
- Create `backend/migrations/001_create_users_table.sql`
- Create NestJS migration runner if not exists
- Verify with `npm run migrate`

**Testing**:
```bash
# After migration
npm test -- database.schema.spec.ts
```

---

#### Task 1.2: PostgreSQL Migration - Sessions Table
**Time**: 0.5 day  
**TDD Specs**: SPECS.md → Module 4 → Database Schema

Similar to Task 1.1 but for sessions (TTL tracking, user_id FK)

---

#### Task 1.3: AuthService - User Registration
**Time**: 2 days  
**TDD Specs**: SPECS.md → Module 1 → Spec 1.1 & 1.2

**Tests to implement**:
```typescript
// backend/tests/unit/auth.service.spec.ts
describe('AuthService.register()', () => {
  it('should create new user with valid email and password');
  it('should reject duplicate email addresses');
  it('should validate email format');
  it('should enforce minimum password length (8 characters)');
  it('should require password strength (uppercase, lowercase, number)');
  it('should require unique username');
  it('should create user record in database');
  it('should hash password (not plaintext)');
});
```

**Implementation Steps** (TDD):
1. Write all tests (copy from SPECS.md)
2. Run tests → RED (all fail)
3. Implement AuthService.register()
4. Tests → GREEN
5. Refactor code
6. Tests still → GREEN
7. Commit with message referencing SPECS

---

#### Task 1.4: AuthService - User Login
**Time**: 1.5 days  
**TDD Specs**: SPECS.md → Module 1 → Spec 1.2

**Tests to implement**:
```typescript
describe('AuthService.login()', () => {
  it('should return JWT token on valid credentials');
  it('should reject invalid email');
  it('should reject wrong password');
  it('should implement rate limiting (5 attempts, 15 min lockout)');
  it('should reset rate limit counter on successful login');
  it('should create session in database');
});
```

---

#### Task 1.5: JWT Token Management
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 1 → Spec 1.3 & 1.4

Implement token generation, refresh, and verification

---

#### Task 1.6: Auth REST Endpoints
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 5 → Auth Endpoints

```
POST /api/v1/auth/register
POST /api/v1/auth/login
POST /api/v1/auth/refresh
POST /api/v1/auth/logout
GET /api/v1/auth/me
```

**Testing**:
```bash
npm run test:integration -- auth.controller.spec.ts
```

---

### Week 1 Deliverables
- ✅ PostgreSQL users and sessions tables
- ✅ AuthService with all methods implemented
- ✅ JWT token generation and validation
- ✅ Rate limiting on login
- ✅ Auth REST endpoints
- ✅ Integration tests passing (> 80% coverage)
- ✅ All tests from SPECS.md passing

### Week 1 Success Criteria
```bash
npm run test:coverage
# Should show:
# - auth.service.ts: 85%+
# - auth.controller.ts: 90%+
# - Overall: 85%+

npm run test -- auth
# All auth tests should pass
```

---

## Week 2: Device Registration & Management

### Goal
Implement device registration flow and device API endpoints

### Tasks

#### Task 2.1: PostgreSQL Migrations - Devices & Drives Tables
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 4 → Devices & Drives Tables

Create tables:
- `devices` (user_id FK, device_type, device_uuid, registration_code, etc.)
- `drives` (device_id FK, mount_point, total_size, used_size, etc.)

---

#### Task 2.2: DeviceService - Registration Initialization
**Time**: 1.5 days  
**TDD Specs**: SPECS.md → Module 2 → Spec 2.1

```typescript
describe('DeviceRegistrationService.initializeRegistration()', () => {
  it('should generate 6-digit alphanumeric registration code');
  it('should store code in Redis with 1 hour expiry');
  it('should return registration token (JWT)');
  it('should reject duplicate device UUID');
  it('should support Windows, macOS, and Linux');
});
```

---

#### Task 2.3: DeviceService - Registration Confirmation
**Time**: 1.5 days  
**TDD Specs**: SPECS.md → Module 2 → Spec 2.2

```typescript
describe('DeviceRegistrationService.confirmRegistration()', () => {
  it('should validate registration code matches');
  it('should reject expired registration code');
  it('should create device record in database');
  it('should hash device password if provided');
  it('should allow optional device password');
  it('should generate unique device ID (UUID)');
  it('should create tunnel configuration entry');
});
```

---

#### Task 2.4: DeviceService - Device Management
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 2 → Spec 2.3

```typescript
describe('DeviceService', () => {
  it('should list all devices for authenticated user');
  it('should indicate device online status');
  it('should return only user\'s own devices');
  it('should allow user to rename device');
  it('should unregister device and remove tunnel');
});
```

---

#### Task 2.5: Device Heartbeat Service
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 2 → Spec 2.4

```typescript
describe('DeviceService.recordHeartbeat()', () => {
  it('should update last_seen_at timestamp');
  it('should mark device ACTIVE if heartbeat recent');
  it('should mark device INACTIVE if no heartbeat for 5+ minutes');
});
```

---

#### Task 2.6: Device Registration REST Endpoints
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 5 → Device Endpoints

```
POST /api/v1/devices/register-init
POST /api/v1/devices/register-confirm
GET /api/v1/devices
GET /api/v1/devices/{deviceId}
PUT /api/v1/devices/{deviceId}
DELETE /api/v1/devices/{deviceId}
POST /api/v1/devices/{deviceId}/heartbeat
```

---

### Week 2 Deliverables
- ✅ PostgreSQL devices and drives tables
- ✅ DeviceService with all methods
- ✅ Device registration flow (init + confirm)
- ✅ Device online/offline status tracking
- ✅ Device REST endpoints
- ✅ Integration tests (> 80% coverage)
- ✅ All tests from SPECS.md passing

---

## Week 3: Device Discovery & API Integration

### Goal
Implement local drive detection and complete Phase 1 testing

### Tasks

#### Task 3.1: Client Service - Device Discovery Service
**Time**: 1.5 days  
**TDD Specs**: SPECS.md → Module 3 → Spec 3.1

```typescript
describe('DeviceDiscoveryService.detectDrives()', () => {
  it('should enumerate all mounted drives on Windows');
  it('should enumerate mounted drives on macOS');
  it('should enumerate mounted drives on Linux');
  it('should detect drive total and used space in bytes');
  it('should detect file system type');
  it('should exclude system drives from being registered');
  it('should handle disconnected/unmounted drives gracefully');
});
```

**Implementation**:
- Use `node-disk-info` or similar library
- Test on Windows, macOS, Linux
- Return array of drives with metadata

---

#### Task 3.2: Drive Listing Endpoint
**Time**: 1 day  
**TDD Specs**: SPECS.md → Module 5 (extend API endpoints)

```
GET /api/v1/devices/{deviceId}/drives
```

Returns:
```json
{
  "drives": [
    {
      "id": "uuid",
      "mountPoint": "C:\\",
      "driveName": "C:",
      "totalSize": 500000000000,
      "usedSize": 250000000000,
      "fileSystem": "NTFS"
    }
  ]
}
```

---

#### Task 3.3: Integration Testing & Validation
**Time**: 2 days

Test all Phase 1 modules together:
- User can register
- User can login
- User can add device (registration flow)
- Device can send heartbeat
- Frontend can fetch device list with drives

**Test scenarios**:
```bash
# 1. User flow
npm test -- user-registration.integration.spec.ts
npm test -- user-login.integration.spec.ts

# 2. Device flow
npm test -- device-registration.integration.spec.ts
npm test -- device-online-status.integration.spec.ts

# 3. Full integration
npm test -- integration
```

---

#### Task 3.4: Load Testing & Performance Validation
**Time**: 1 day

Test with 1000 concurrent users:
```bash
# Using k6 or similar
k6 run tests/load/phase-1-load-test.js
```

Success criteria:
- API latency < 100ms (p95)
- Error rate < 0.1%
- Database queries < 10ms (indexed)

---

### Week 3 Deliverables
- ✅ Device discovery service (all OSes)
- ✅ Drive listing endpoint
- ✅ Complete Phase 1 integration tests
- ✅ Load testing results
- ✅ Performance benchmarks
- ✅ All tests passing (> 80% coverage)
- ✅ Ready for Phase 2

---

## Daily Workflow Template

### Morning: Check in with SPECS
```bash
# Read the feature spec
cat .claude/SPECS.md | grep -A 50 "Task Name"

# Understand what tests are needed
# Reference exact line numbers
```

### Development: TDD Cycle
```bash
# 1. Start watch mode
npm run test:watch -- my-feature.spec.ts

# 2. Write tests (copy from SPECS.md)
# Edit: backend/tests/unit/my-feature.spec.ts

# 3. See tests fail (RED)
# Tests run automatically in watch mode

# 4. Implement feature
# Edit: backend/src/modules/feature/feature.service.ts

# 5. See tests pass (GREEN)
# Automatically re-runs

# 6. Refactor code
# Improve while keeping tests green

# 7. All tests pass?
npm run test:coverage
```

### End of Day: Commit
```bash
# Stage changes
git add .

# Commit with SPECS reference
git commit -m "feat(module): implement feature

Implement feature per SPECS.md

- What was implemented
- Which tests now pass

Tests: X/X passing
- ✓ Test name 1
- ✓ Test name 2
"

# Push
git push origin feat/your-feature
```

---

## Handling Blockers

### If database query is slow
1. Check if column is indexed
2. Add index if missing
3. Re-run test
4. Verify with `EXPLAIN ANALYZE`

### If test keeps failing
1. Re-read SPECS.md requirement
2. Check test is correct
3. Debug with console.log
4. Fix implementation
5. Verify test passes

### If test won't run
1. Check database is running: `npm run health-check`
2. Check Redis is running: `redis-cli ping`
3. Reset test database: `npm run db:reset:test`
4. Re-run test

---

## Phase 1 Success Criteria (Final)

```
✅ All tests passing: npm test → 0 failures
✅ Coverage > 80%: npm run test:coverage
✅ Code quality: npm run lint → 0 errors
✅ Type check: npm run type-check → 0 errors
✅ Load test results: < 100ms latency, < 0.1% error
✅ Git history clean: 3+ commits per week
✅ All features from SPECS.md implemented
✅ No hardcoded secrets, no passwords in code
```

**When all ✅ checks pass: Phase 1 Complete! Move to Phase 2.**

---

**Created**: 2026-09-07  
**Updated**: As implementation progresses  
**Next Phase**: Phase 2 - Storage Access (Weeks 4-6)

