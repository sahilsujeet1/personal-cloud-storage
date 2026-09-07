# Quick Start Guide: PCS Project

Welcome to PCS (Personal Cloud Storage)! This guide will help you get up and running quickly.

## 📍 You Are Here

- **Project Directory**: `/c/Users/Sahil Kumar/Desktop/MyProjects/PCS`
- **Git Status**: ✅ Initialized with first commit
- **Documentation**: ✅ Complete and ready
- **Status**: 🏗️ Phase 1 Foundation - Ready for implementation

---

## 📚 Essential Files to Read First

Read these in order to understand the project:

1. **[README.md](README.md)** (5 min read)
   - Project overview
   - Quick start commands
   - Technology stack

2. **[.claude/CLAUDE.md](.claude/CLAUDE.md)** (10 min read)
   - Project context for AI agents
   - Architecture overview
   - Key technologies explained

3. **[.claude/SPECS.md](.claude/SPECS.md)** (30 min read)
   - **CRITICAL**: TDD test specifications
   - Every module has detailed specs
   - Read this before coding ANY feature

4. **[.claude/DEVELOPMENT.md](.claude/DEVELOPMENT.md)** (20 min read)
   - Coding standards and conventions
   - TDD workflow examples
   - Git workflow and commit messages

5. **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** (20 min read)
   - Detailed system design
   - Component architecture
   - Data flow diagrams

---

## 🚀 Getting Started (Development Setup)

### Prerequisites

```bash
# Check Node.js (need 20+)
node --version
# Expected: v20.0.0 or higher

# Check npm
npm --version
# Expected: npm 9.0.0 or higher

# Check PostgreSQL
psql --version
# Expected: psql (PostgreSQL) 14+

# Check Redis
redis-cli --version
# Expected: redis-cli (7.0.0)
```

### Installation Steps

```bash
# 1. Navigate to project
cd "/c/Users/Sahil Kumar/Desktop/MyProjects/PCS"

# 2. Install dependencies
npm run install:all
# This installs root + backend + frontend + client-service

# 3. Setup environment
cp .env.example .env
cp .env.example backend/.env
cp .env.example frontend/.env
cp .env.example client-service/.env

# 4. Start Docker services (PostgreSQL, Redis)
docker-compose -f infrastructure/docker-compose.dev.yml up -d

# 5. Run database migrations
npm run migrate

# 6. Start all services
npm run dev
```

### Verify Services Running

```bash
# In separate terminal window, run health check
npm run health-check:all

# Expected output:
# ✓ Backend running at http://localhost:3001
# ✓ Frontend running at http://localhost:3000
# ✓ Client service running at http://localhost:9090
```

---

## 🧪 Understanding TDD (Critical!)

This project uses **Test-Driven Development (TDD)** exclusively.

### The TDD Cycle

```
1. RED: Write failing test
   ↓
2. GREEN: Write minimal code to pass test
   ↓
3. REFACTOR: Improve code while keeping tests green
   ↓
4. COMMIT: Commit when tests pass
```

### Example: Implementing User Registration

See [.claude/DEVELOPMENT.md](.claude/DEVELOPMENT.md#step-by-step-example-implementing-user-registration) for a complete walkthrough with code examples.

### Key Rules

- ✅ **Always write tests first** (before implementation)
- ✅ **Reference SPECS.md** when writing tests
- ✅ **Keep tests running**: `npm run test:watch`
- ✅ **All tests must pass** before committing
- ✅ **Coverage > 80%** for all modules

---

## 📂 Project Structure Overview

```
PCS/
├── .claude/                    ← AI instructions & specs
│   ├── CLAUDE.md              (AI agent context)
│   ├── SPECS.md               (ALL TDD specifications)
│   ├── DEVELOPMENT.md         (Coding standards)
│   └── MEMORY.md              (Session memory index)
│
├── backend/                    ← Node.js API Server
│   ├── src/modules/           (Feature modules)
│   │   ├── auth/              (Login, registration, JWT)
│   │   ├── devices/           (Device management)
│   │   ├── storage/           (File access)
│   │   ├── tunneling/         (Sish integration)
│   │   └── sync/              (Real-time updates)
│   ├── tests/                 (All tests here)
│   │   ├── unit/              (Jest unit tests)
│   │   ├── integration/       (API endpoint tests)
│   │   └── e2e/               (End-to-end tests)
│   └── migrations/            (Database migrations)
│
├── frontend/                   ← React Native App
│   ├── src/screens/           (Screen components)
│   ├── src/services/          (API clients)
│   ├── src/redux/             (State management)
│   └── __tests__/             (Component tests)
│
├── client-service/            ← Local Device Service
│   ├── src/services/          (Drive detection, tunneling)
│   └── tests/                 (Service tests)
│
├── infrastructure/            ← DevOps
│   ├── docker/                (Docker Compose, Dockerfiles)
│   ├── kubernetes/            (K8s manifests)
│   └── monitoring/            (Prometheus, Grafana)
│
├── docs/                       ← Project Documentation
│   ├── ARCHITECTURE.md        (System design)
│   ├── API.md                 (Endpoint specs)
│   ├── DATABASE.md            (Schema docs)
│   └── SECURITY.md            (Security arch)
│
├── README.md                  ← Overview
├── .env.example               ← Environment template
├── package.json               ← Monorepo scripts
└── QUICK_START.md             ← This file
```

---

## 🏃 Common Commands

### Development

```bash
# Start all services
npm run dev

# Start specific service
npm run dev:backend     # Backend API only
npm run dev:frontend    # Frontend only
npm run dev:client-service  # Client service only

# Watch for changes
npm run test:watch      # Auto-run tests on file changes
npm run type-check      # TypeScript checking
```

### Testing

```bash
# Run all tests
npm test

# Unit tests only
npm run test:unit

# Integration tests (API endpoints)
npm run test:integration

# With coverage report
npm run test:coverage

# Run specific test file
npm test -- auth.service.spec.ts
```

### Database

```bash
# Apply all pending migrations
npm run migrate

# Rollback last migration
npm run migrate:rollback

# Reset development database
npm run db:reset:dev

# Seed with test data
npm run db:seed
```

### Code Quality

```bash
# Lint all files
npm run lint

# Auto-fix linting issues
npm run lint:fix

# Format code (Prettier)
npm run format

# Type checking
npm run type-check
```

### Build & Deploy

```bash
# Build all services
npm run build

# Build specific service
npm run build:backend
npm run build:frontend
npm run build:client-service

# Docker
npm run docker:build    # Build images
npm run docker:up       # Start containers
npm run docker:down     # Stop containers
```

---

## 📝 Working on Features (TDD Workflow)

### Step 1: Understand Requirements

```bash
# Read the specification for your feature
cat .claude/SPECS.md

# Search for your module (e.g., "AuthService")
# Copy the test specification exactly
```

### Step 2: Write Failing Tests

```bash
# Create test file: backend/tests/unit/auth.service.spec.ts
# Write tests from SPECS.md

# Run tests in watch mode
npm run test:watch -- auth.service.spec.ts

# See tests FAIL (red phase)
```

### Step 3: Implement Feature

```bash
# Create implementation: backend/src/modules/auth/auth.service.ts
# Write minimal code to make tests pass

# Watch tests pass (green phase)
# Tests should automatically re-run in watch mode
```

### Step 4: Refactor & Commit

```bash
# Improve code while keeping tests green (refactor phase)

# All tests passing?
npm run test:coverage

# Want to see only failures? Filter with pattern
npm test -- --testNamePattern="register"

# Commit when ready
git add .
git commit -m "feat(auth): implement user registration (TDD: AuthService.register specs passing)"
```

---

## 🔑 Key Concepts

### 1. Monorepo (Multiple Services in One Repo)

```
npm run install:all     # Install all workspaces
npm run dev             # Run all services
npm run build           # Build all services
npm run test            # Test all services

# Or work on specific workspace
npm run test --workspace backend
npm run dev:backend
npm run build:backend
```

### 2. TDD Cycle

```
Write Test (FAIL) → Write Code (PASS) → Refactor → Commit
```

Always follow SPECS.md when writing tests.

### 3. Environment Variables

Each service has its own `.env` file:
- `backend/.env` → API server configuration
- `frontend/.env` → React Native app configuration
- `client-service/.env` → Local device service configuration

Update these after `cp .env.example .env`

### 4. Git Workflow

```bash
# Create feature branch
git checkout -b feat/your-feature-name

# Make changes following TDD
# Tests passing?

# Commit with clear message
git commit -m "feat(module): description (TDD: spec reference)"

# Create PR for review
git push origin feat/your-feature-name
```

---

## 🆘 Troubleshooting

### Port Already in Use

```bash
# Kill process on port 3001
lsof -ti:3001 | xargs kill -9

# Or use different port
PORT=3002 npm run dev:backend
```

### Database Connection Failed

```bash
# Check PostgreSQL is running
docker ps | grep postgres

# Or start services
docker-compose -f infrastructure/docker-compose.dev.yml up -d postgres
```

### Redis Connection Refused

```bash
# Check Redis is running
redis-cli ping
# Expected: PONG

# Or start Redis
docker-compose -f infrastructure/docker-compose.dev.yml up -d redis
```

### Tests Failing After Schema Changes

```bash
# Reset test database
npm run db:reset:test

# Rerun tests
npm run test
```

### Migrations Not Found

```bash
# Make sure you're in the right directory
cd backend

# Run migrations from backend
npm run migrate

# Or from root
npm run migrate
```

---

## 📚 Documentation Hierarchy

Reading order (based on task):

### For Starting Development
1. README.md (overview)
2. .claude/CLAUDE.md (project context)
3. .claude/DEVELOPMENT.md (conventions)
4. Start with any module in SPECS.md

### For Understanding Architecture
1. docs/ARCHITECTURE.md (detailed design)
2. .claude/CLAUDE.md (high-level overview)
3. docs/API.md (when implementing endpoints)

### For Implementing Features
1. .claude/SPECS.md (specification for the feature)
2. .claude/DEVELOPMENT.md (coding standards)
3. docs/ARCHITECTURE.md (when understanding components)

### For Security & Performance
1. docs/SECURITY.md (security architecture)
2. ARCHITECTURE.md → Scalability & Performance sections
3. DEVELOPMENT.md → Performance Guidelines

---

## 🎯 Phase 1 Goals (Your First Tasks)

**Phase 1: Foundation (Weeks 1-3)**

Current: ✅ Project structure + documentation initialized

Next steps:
- [ ] Setup PostgreSQL migrations (database/schema)
- [ ] Implement AuthService (user registration, login)
- [ ] Implement DeviceService (device registration flow)
- [ ] Create API endpoints for auth and devices
- [ ] Write comprehensive tests for all above

### Start Here:

```bash
# Read authentication specification
cat .claude/SPECS.md | grep -A 200 "Module 1: Authentication"

# Create test file following SPECS.md
# Run: npm run test:watch
# Implement to pass tests
# Commit with reference to SPECS
```

---

## 📞 Quick References

### Test Example (from SPECS.md)

```typescript
describe('AuthService.register()', () => {
  it('should create new user with valid credentials', async () => {
    // GIVEN
    const registerData = {
      email: 'user@example.com',
      password: 'SecurePass123!',
      username: 'john_doe',
    };

    // WHEN
    const result = await authService.register(registerData);

    // THEN
    expect(result.userId).toBeDefined();
    expect(result.email).toBe('user@example.com');
  });
});
```

### Git Commit Template

```bash
git commit -m "feat(auth): implement user registration

Implement AuthService.register() per SPECS.md

- Hash passwords with bcrypt cost 12
- Validate email format
- Reject duplicate emails
- Create user in database

Tests: 4/4 passing
- ✓ should create user with valid credentials
- ✓ should reject duplicate emails
- ✓ should validate email format
- ✓ should hash password (not plaintext)
"
```

### API Endpoint Template

```typescript
@Post('/auth/register')
@HttpCode(201)
async register(@Body() registerRequest: RegisterRequest): Promise<RegisterResponse> {
  // Verify this matches SPECS.md requirements
  const user = await this.authService.register(registerRequest);
  return { userId: user.id, token: generateToken(user) };
}
```

---

## ✅ Success Criteria

You'll know you're ready when:

- ✅ Can run `npm run dev` without errors
- ✅ Frontend loads at http://localhost:3000
- ✅ Backend API responds at http://localhost:3001/health
- ✅ Client service responds at http://localhost:9090
- ✅ Can run `npm test` and tests pass
- ✅ Understand TDD workflow from DEVELOPMENT.md
- ✅ Can reference SPECS.md for any feature

---

## 🚀 Next Steps

1. **Setup environment** (follow Installation Steps above)
2. **Read SPECS.md** for Module 1 (AuthService)
3. **Create first test** following TDD cycle
4. **Implement AuthService** to pass tests
5. **Create first git commit** with clear message
6. **Repeat for next module**

---

## 📞 Support

- **Architecture Questions**: See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **API Specifications**: See [docs/API.md](docs/API.md) (when created)
- **Code Standards**: See [.claude/DEVELOPMENT.md](.claude/DEVELOPMENT.md)
- **TDD Specs**: See [.claude/SPECS.md](.claude/SPECS.md)
- **Project Context**: See [.claude/CLAUDE.md](.claude/CLAUDE.md)

---

**Last Updated**: 2026-09-07  
**Status**: 🏗️ Phase 1 Foundation - Initialization Complete  
**Ready to Start**: Yes! Pick any module from SPECS.md and follow TDD workflow

Good luck! 🎉
