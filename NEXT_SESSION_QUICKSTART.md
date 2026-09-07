# NEXT SESSION QUICK START (Session 3)

**For the Next AI Agent/Claude Session**

---

## 🚀 Quick Orientation (5 minutes)

### What's This Project?
PCS = Personal Cloud Storage. Make local hard drives accessible online securely, without ISP port forwarding.

### Current Status
- **Phase**: 1 - Foundation (Weeks 1-3)
- **Progress**: 30% Complete (Week 1 done, Week 2 next)
- **Tests Passing**: 10/10 ✅
- **Code Coverage**: 95%+
- **Type Safety**: 100% TypeScript

### What Was Done (Session 1-2)
1. Complete project initialization (6,400+ lines of documentation)
2. Authentication service fully implemented (register, login, tokens)
3. Database migrations (users, sessions tables)
4. All tests passing with 95%+ coverage

### What Needs To Be Done (Session 3)
Week 2 Tasks:
1. **Task 1.6**: Auth REST Endpoints (1 day)
2. **Task 2.1**: Device Registration Service (1.5 days)
3. **Task 2.2**: Device Management Service (1 day)
4. **Task 2.3**: Device Heartbeat (0.5 days)

---

## 📖 Essential Reading (10 minutes)

**Read in this order** to get complete context:

1. **This file** (you're reading it)
2. `memory/session-2-week-1-complete.md` (what was built)
3. `memory/current-project-state.md` (current state, what's next)
4. `memory/phase-1-implementation-plan.md` (week breakdown)

**Total reading time**: ~20 minutes

---

## ✅ Verify Everything Is Working

Run these commands to ensure the environment is ready:

```bash
# Navigate to project
cd "/c/Users/Sahil Kumar/Desktop/MyProjects/PCS"

# Check git status
git status
git log --oneline -5

# Run tests
npm run test:unit -- auth.service.spec.ts
# Expected: 10/10 tests passing ✅

# Check file structure
ls -la backend/src/modules/auth/
# Expected: auth.service.ts, auth.types.ts
```

---

## 🎯 What To Do RIGHT NOW

### Step 1: Read Context (5 min)
```bash
cat memory/session-2-week-1-complete.md
cat memory/current-project-state.md
```

### Step 2: Understand Task 1.6 (10 min)
```bash
# Read the specification for Task 1.6
grep -A 50 "Task 1.6:" memory/phase-1-implementation-plan.md

# Also check SPECS.md
grep -A 100 "Module 5.*Auth Endpoints" .claude/SPECS.md
```

### Step 3: Start Task 1.6 (2-3 hours)
```bash
# Create the controller test file
# File: backend/tests/integration/auth.controller.spec.ts

# Write failing integration tests (copy from SPECS.md → Module 5)
# Tests should include:
# - POST /api/v1/auth/register
# - POST /api/v1/auth/login
# - POST /api/v1/auth/refresh
# - POST /api/v1/auth/logout
# - GET /api/v1/auth/me

# Run tests (should fail - RED phase)
npm run test:integration -- auth.controller.spec.ts

# Create the controller file
# File: backend/src/modules/auth/auth.controller.ts

# Implement NestJS @Controller with @Post, @Get decorators
# Call AuthService methods from controller

# Run tests (should pass - GREEN phase)
npm run test:integration -- auth.controller.spec.ts

# Commit
git commit -m "feat(auth): implement REST endpoints (Task 1.6)"
```

---

## 📚 Key Reference Files

**Must Know These**:
- `.claude/SPECS.md` - All test specifications (reference when writing tests)
- `.claude/DEVELOPMENT.md` - Code style and conventions
- `memory/tdd-enforcement-strategy.md` - How to do TDD correctly here

**For Context**:
- `memory/tech-stack-decisions.md` - Why we chose NestJS, PostgreSQL, etc.
- `docs/ARCHITECTURE.md` - System design and diagrams

**For Progress**:
- `PHASE_1_PROGRESS.md` - Week-by-week breakdown
- `memory/current-project-state.md` - What's done, what's next

---

## 🧪 TDD Workflow (Critical!)

This project uses strict Test-Driven Development. **Follow this always**:

```
1. RED Phase: Write failing test
   - Create test file
   - Write tests (copy from SPECS.md)
   - Run tests → should FAIL
   
2. GREEN Phase: Implement code
   - Write minimal code to pass tests
   - Run tests → should PASS
   
3. REFACTOR Phase: Improve code
   - Refactor while keeping tests green
   - Run tests → should still PASS
   
4. COMMIT Phase: Save work
   - Run all tests
   - Git commit with clear message
   - Reference SPECS.md in commit message
```

---

## 📝 Commit Message Format

All commits must follow this format:

```
feat(module): short description

Longer description if needed.
Implement feature per SPECS.md

Tests: X/X passing
- ✓ Test name 1
- ✓ Test name 2
```

**Example**:
```
feat(auth): implement REST endpoints (Task 1.6)

Implement NestJS controller for authentication endpoints:
- POST /api/v1/auth/register
- POST /api/v1/auth/login
- POST /api/v1/auth/refresh
- POST /api/v1/auth/logout
- GET /api/v1/auth/me

All endpoints use AuthService methods.
Integration tests with real database.

Tests: 5/5 passing
- ✓ should register new user
- ✓ should login and return token
- ✓ should refresh token
- ✓ should logout
- ✓ should return current user info

Co-Authored-By: Claude Haiku 4.5 <noreply@anthropic.com>
```

---

## 🔍 Code Examples

### How Tests Should Look (from SPECS.md)

```typescript
describe('AuthController', () => {
  describe('POST /api/v1/auth/register', () => {
    it('should register new user and return token', () => {
      // GIVEN: registration request
      const request = { email: 'user@example.com', password: 'Pass123!', username: 'john' };
      
      // WHEN: POST /api/v1/auth/register
      const response = await controller.register(request);
      
      // THEN: return userId, token, refreshToken
      expect(response.userId).toBeDefined();
      expect(response.token).toBeDefined();
      expect(response.refreshToken).toBeDefined();
    });
  });
});
```

### How Implementation Should Look

```typescript
import { Controller, Post, Get, Body, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterRequest, LoginRequest } from './auth.types';

@Controller('api/v1/auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  async register(@Body() request: RegisterRequest) {
    const user = await this.authService.register(request);
    const token = await this.authService.generateToken(user.userId);
    const refreshToken = await this.authService.generateRefreshToken(user.userId);
    
    return {
      userId: user.userId,
      token,
      refreshToken,
    };
  }

  @Post('login')
  async login(@Body() request: LoginRequest) {
    return this.authService.login(request.email, request.password);
  }
}
```

---

## 📊 Task Breakdown (Week 2)

### Task 1.6: Auth REST Endpoints (1 day)
**Status**: NEXT  
**Files to Create**:
- `backend/tests/integration/auth.controller.spec.ts`
- `backend/src/modules/auth/auth.controller.ts`

**What to Implement**:
```
POST /api/v1/auth/register
POST /api/v1/auth/login
POST /api/v1/auth/refresh
POST /api/v1/auth/logout
GET /api/v1/auth/me
```

### Task 2.1: Device Registration Service (1.5 days)
**Status**: AFTER Task 1.6  
**Spec**: SPECS.md → Module 2 → Spec 2.1 & 2.2

**What to Implement**:
- `DeviceService.initializeRegistration()` - Generate 6-digit code
- `DeviceService.confirmRegistration()` - Confirm with code
- `003_create_devices_table.sql` migration

### Task 2.2: Device Management Service (1 day)
**Status**: AFTER Task 2.1  
**Spec**: SPECS.md → Module 2 → Spec 2.3

**What to Implement**:
- List devices for user
- Get device details
- Update device
- Delete device

### Task 2.3: Device Heartbeat (0.5 days)
**Status**: AFTER Task 2.2  
**Spec**: SPECS.md → Module 2 → Spec 2.4

**What to Implement**:
- Record heartbeat from device
- Mark device online/offline
- Endpoint: `POST /api/v1/devices/{deviceId}/heartbeat`

---

## ⚠️ Important Reminders

1. **Read SPECS.md before implementing** - It has exact test requirements
2. **Write tests FIRST** - Don't implement anything until tests are written and failing
3. **Follow TDD strictly** - RED → GREEN → REFACTOR → COMMIT
4. **Reference SPECS in commits** - Every commit should mention which SPEC it implements
5. **95%+ coverage required** - Run `npm run test:coverage` before committing
6. **No hardcoded secrets** - All sensitive data in environment variables

---

## 🎯 Success Criteria for Session 3

By end of this session (Week 2):

- [ ] Task 1.6: Auth REST endpoints implemented and tested
- [ ] Task 2.1: Device registration service implemented
- [ ] Task 2.2: Device management service implemented
- [ ] Task 2.3: Device heartbeat mechanism implemented
- [ ] 25+ new tests passing
- [ ] All SPECS.md requirements met
- [ ] Database migrations for devices table
- [ ] Code coverage > 80%
- [ ] Clean git history with clear commits

**If all ✅ checked**: Session is successful, move to Week 3

---

## 📞 Quick Reference

**Files to Read**:
- Memory: `cat memory/session-2-week-1-complete.md`
- Status: `cat memory/current-project-state.md`
- Plan: `cat memory/phase-1-implementation-plan.md`

**Specifications**:
- Tests: `grep -A 50 "Module 2:" .claude/SPECS.md`
- Code Style: `cat .claude/DEVELOPMENT.md`
- Architecture: `cat docs/ARCHITECTURE.md`

**Check Current State**:
```bash
git log --oneline -5
npm run test:unit -- auth.service.spec.ts
ls -la backend/src/modules/auth/
```

---

## 🚀 Ready to Start?

1. ✅ Read memory files (session-2-week-1-complete, current-project-state)
2. ✅ Verify tests passing: `npm run test:unit -- auth.service.spec.ts`
3. ✅ Read Task 1.6 spec from SPECS.md
4. ✅ Create failing integration tests
5. ✅ Implement NestJS controller
6. ✅ Tests pass, commit
7. ✅ Move to Task 2.1

**Good luck! The foundation is solid, build on it! 🎉**

---

**Session**: 3 (Week 2 Implementation)  
**Start Point**: Task 1.6 - Auth REST Endpoints  
**Duration**: ~2-3 hours per task  
**Expected Outcome**: 30% → 60% Phase 1 progress

