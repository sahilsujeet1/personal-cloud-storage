# PCS Installation and Setup Guide

**Status**: Ready for Development & Testing  
**Date**: 2026-09-07  
**Phase**: Phase 1 Complete - Phase 2 Ready

---

## Prerequisites

### System Requirements
- **Node.js**: 20.0.0 or higher
- **npm**: 9.0.0 or higher
- **Docker**: Latest version (for PostgreSQL & Redis)
- **Docker Compose**: Latest version
- **Git**: Latest version
- **Operating System**: Windows, macOS, or Linux

### Verification
```bash
node --version      # v20.0.0+
npm --version       # 9.0.0+
docker --version    # Docker version 20.0.0+
docker-compose --version  # Docker Compose version 2.0.0+
git --version       # git version 2.0.0+
```

---

## Installation Steps

### Step 1: Clone and Navigate
```bash
cd "/c/Users/Sahil Kumar/Desktop/MyProjects"
cd PCS
```

### Step 2: Install Dependencies

All dependencies have been installed with legacy peer deps to handle compatibility:

```bash
# Root dependencies (already done)
npm install --legacy-peer-deps

# Backend dependencies (already done)
cd backend && npm install --legacy-peer-deps && cd ..

# Client-service dependencies (already done)
cd client-service && npm install --legacy-peer-deps && cd ..

# Frontend (when ready)
cd frontend && npm install && cd ..
```

### Step 3: Environment Setup

Copy `.env.example` files to `.env` for each service:

```bash
# Root environment
cp .env.example .env

# Backend environment
cp backend/.env.example backend/.env

# Client-service environment (when ready)
cp client-service/.env.example client-service/.env
```

The `.env.local` file is already created with development defaults.

---

## Running the Project

### Option 1: Using Docker Compose (Recommended)

```bash
# Start PostgreSQL and Redis
docker-compose -f docker-compose.dev.yml up -d

# This starts:
# - PostgreSQL on port 5432
# - Redis on port 6379
# - (Backend can be started separately or in container)

# Verify services are running
docker-compose -f docker-compose.dev.yml ps

# Stop services
docker-compose -f docker-compose.dev.yml down
```

### Option 2: Local Development (No Docker)

**Requires local PostgreSQL and Redis installations**

```bash
# Start PostgreSQL (local)
# Make sure PostgreSQL is running on localhost:5432

# Start Redis (local)
# Make sure Redis is running on localhost:6379

# Start backend
npm run dev:backend

# Start client-service (in another terminal)
npm run dev:client-service
```

---

## Database Setup

### Running Migrations

```bash
# Run all pending migrations
npm run migrate

# Rollback last migration
npm run migrate:rollback

# Reset development database (CAUTION: deletes all data)
npm run db:reset:dev
```

### Current Migrations
1. `001_create_users_table.sql` - User accounts
2. `002_create_sessions_table.sql` - Session management
3. `003_create_devices_table.sql` - Device registration
4. `004_create_tunnel_configurations_table.sql` - Tunnel setup
5. `005_create_drives_table.sql` - Drive enumeration
6. `006_create_folders_table.sql` - Folder hierarchy (Phase 2)
7. `007_create_files_table.sql` - File metadata (Phase 2)

---

## Available Commands

### Development
```bash
# Start all services
npm run dev

# Start specific service
npm run dev:backend      # Backend API only (port 3001)
npm run dev:frontend     # Frontend only (when ready)
npm run dev:client-service  # Client service only

# Watch for changes
npm run test:watch       # Auto-run tests on file changes
npm run type-check       # TypeScript checking
```

### Testing
```bash
# Run all tests
npm test

# Unit tests only
npm run test:unit

# Integration tests
npm run test:integration

# With coverage report
npm run test:coverage

# Watch mode
npm run test:watch

# Run specific test file
npm test -- auth.service.spec.ts
```

### Code Quality
```bash
# Linting
npm run lint            # Check for linting errors
npm run lint:fix        # Auto-fix linting issues

# Type checking
npm run type-check      # TypeScript strict mode

# Formatting
npm run format          # Format code with Prettier
```

### Database
```bash
# Migrations
npm run migrate         # Apply pending migrations
npm run migrate:rollback  # Rollback last migration

# Database reset
npm run db:reset:dev    # Reset development database (CAUTION!)
npm run db:reset:test   # Reset test database

# Seed with test data
npm run db:seed         # Load test data (when ready)
```

### Build
```bash
# Build all services
npm run build

# Build specific service
npm run build:backend
npm run build:frontend
npm run build:client-service
```

---

## Quick Start (5 minutes)

```bash
# 1. Navigate to project
cd "/c/Users/Sahil Kumar/Desktop/MyProjects/PCS"

# 2. Start Docker services
docker-compose -f docker-compose.dev.yml up -d

# 3. Run migrations
npm run migrate

# 4. Start backend (in one terminal)
npm run dev:backend

# 5. Run tests (in another terminal)
npm test

# 6. Check backend health
curl http://localhost:3001/health
```

---

## Service Endpoints

### Backend API (Port 3001)
- **Health Check**: `GET http://localhost:3001/health`
- **Auth Endpoints**: `/api/v1/auth/*`
- **Device Endpoints**: `/api/v1/devices/*`

### Database (Port 5432)
- **Type**: PostgreSQL
- **User**: `pcs_user`
- **Password**: `pcs_password`
- **Database**: `pcs_dev`

### Cache (Port 6379)
- **Type**: Redis
- **Access**: `redis://localhost:6379`

---

## Troubleshooting

### PostgreSQL Connection Failed
```bash
# Check if PostgreSQL is running
docker-compose -f docker-compose.dev.yml ps

# If not running, start it
docker-compose -f docker-compose.dev.yml up -d postgres

# Check logs
docker-compose -f docker-compose.dev.yml logs postgres
```

### Redis Connection Failed
```bash
# Check if Redis is running
docker-compose -f docker-compose.dev.yml ps

# If not running, start it
docker-compose -f docker-compose.dev.yml up -d redis

# Test connection
redis-cli ping
```

### Tests Failing
```bash
# Reset test database
npm run db:reset:test

# Run tests again
npm test:unit

# Check test logs
npm run test:coverage
```

### Port Already in Use
```bash
# Find process using port 3001
lsof -i :3001

# Kill the process
kill -9 <PID>

# Or use different port
PORT=3002 npm run dev:backend
```

---

## Directory Structure

```
PCS/
├── backend/                    # Node.js API server
│   ├── src/                   # Source code
│   │   ├── modules/          # Feature modules
│   │   │   ├── auth/        # Authentication
│   │   │   ├── devices/     # Device management
│   │   │   ├── storage/     # File access (Phase 2)
│   │   │   └── ...
│   │   ├── main.ts          # Entry point
│   │   └── app.module.ts    # Root module
│   ├── tests/                # Test files
│   │   ├── unit/
│   │   └── integration/
│   ├── migrations/           # Database migrations
│   ├── package.json
│   ├── tsconfig.json
│   └── Dockerfile
│
├── client-service/           # Local device service
│   ├── src/
│   │   ├── services/        # Drive detection, etc.
│   │   └── types/
│   └── tests/
│
├── frontend/                 # React Native app (Phase 4)
│   ├── src/
│   └── ...
│
├── docker-compose.dev.yml   # Development services
├── .env.local               # Development environment
└── scripts/                 # Utility scripts
    └── start-dev.sh        # Start development environment
```

---

## Testing

### Run All Tests
```bash
npm test

# Output:
# ✅ PASS backend/tests/unit/auth.service.spec.ts
# ✅ PASS backend/tests/integration/auth.controller.spec.ts
# ✅ PASS backend/tests/integration/device.controller.spec.ts
# ✅ PASS backend/tests/integration/device-discovery.spec.ts
# ... 70+ tests passing
```

### Coverage Report
```bash
npm run test:coverage

# Opens coverage/index.html with detailed report
```

### Watch Mode
```bash
npm run test:watch -- auth.service.spec.ts

# Re-runs test whenever auth.service.ts or test file changes
```

---

## Deployment

### Production Build
```bash
# Build all services
npm run build

# Creates dist/ directories with compiled code
```

### Docker Deployment
```bash
# Build Docker image
docker build -t pcs-backend:latest backend/

# Run container
docker run -p 3001:3001 \
  -e DATABASE_URL=postgresql://... \
  -e REDIS_URL=redis://... \
  pcs-backend:latest
```

### Kubernetes Deployment
```bash
# Manifests in infrastructure/kubernetes/
kubectl apply -f infrastructure/kubernetes/production/

# Check deployment
kubectl get pods -l app=pcs-backend
```

---

## Development Workflow

### Adding a New Feature (TDD)

1. **Read SPECS.md** for the feature requirements
2. **Write failing test** in `tests/integration/`
3. **Implement the feature** in `src/modules/`
4. **Run tests** to verify
5. **Create git commit** with SPECS reference

Example:
```bash
# 1. Read specification
cat .claude/SPECS.md | grep -A 50 "Module 6"

# 2. Write failing tests
npm run test:watch -- file-access.spec.ts

# 3. Implement feature
# Edit backend/src/modules/storage/file-access.service.ts

# 4. Tests pass
# ✅ All tests passing

# 5. Commit
git commit -m "feat(storage): implement file listing (TDD: SPECS.md Module 6)"
```

---

## Documentation

### Key References
- **[README.md](README.md)** - Project overview
- **[QUICK_START.md](QUICK_START.md)** - Developer onboarding
- **[.claude/SPECS.md](.claude/SPECS.md)** - TDD specifications
- **[.claude/DEVELOPMENT.md](.claude/DEVELOPMENT.md)** - Code standards
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** - System design

### Project Status
- **[PHASE_1_COMPLETION_REPORT.md](PHASE_1_COMPLETION_REPORT.md)** - Phase 1 summary
- **[PHASE_2_KICKOFF.md](PHASE_2_KICKOFF.md)** - Phase 2 guide

---

## Common Issues and Solutions

### Issue: Dependencies Won't Install
**Solution**: Use `--legacy-peer-deps` flag
```bash
npm install --legacy-peer-deps
cd backend && npm install --legacy-peer-deps
```

### Issue: Database Migrations Won't Run
**Solution**: Ensure PostgreSQL is running and accessible
```bash
docker-compose -f docker-compose.dev.yml up -d postgres
npm run migrate
```

### Issue: Tests Timeout
**Solution**: Increase timeout or check if database is running
```bash
npm test -- --testTimeout=10000
```

### Issue: Port Already in Use
**Solution**: Use different port or kill existing process
```bash
PORT=3002 npm run dev:backend
```

---

## Next Steps

1. **Start development environment**: `docker-compose -f docker-compose.dev.yml up -d`
2. **Run migrations**: `npm run migrate`
3. **Start backend**: `npm run dev:backend`
4. **Run tests**: `npm test`
5. **Continue with Phase 2**: See [PHASE_2_KICKOFF.md](PHASE_2_KICKOFF.md)

---

## Support

For issues or questions:
- Check [QUICK_START.md](QUICK_START.md) for developer setup
- Read [.claude/DEVELOPMENT.md](.claude/DEVELOPMENT.md) for coding standards
- Review [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for system design
- Check existing tests in `backend/tests/` for examples

---

**Status**: ✅ Installation Ready  
**All Dependencies**: Installed  
**Database**: Ready to migrate  
**Services**: Ready to start  

Good luck! 🚀
