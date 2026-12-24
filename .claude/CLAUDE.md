# CLAUDE.md: PCS Project Context for AI Agents

> **⚠️ READ FIRST: [docs/AI_AGENT_CONTEXT.md](../docs/AI_AGENT_CONTEXT.md)** (verified 2026-12-23).
> The rest of this file is the original September 2026 plan and is partly outdated. Notably, the tunnel is a
> **built-in WebSocket relay** (not Sish). Earlier "100% complete" status claims elsewhere in the repo
> are false. Current status: `CURRENT_PROJECT_STATUS.md`.

This file provides complete context for Claude and other AI agents working on the PCS (Personal Cloud Storage) project.

## 🎯 Project Overview

**Name**: PCS (Personal Cloud Storage)  
**Goal**: Transform local hard drives into secure cloud storage accessible online without ISP port forwarding  
**Users Target**: 100,000+ concurrent users  
**Status**: 🏗️ Phase 1 - Foundation (Weeks 1-3)  
**Last Updated**: 2026-09-07

## 📦 What is PCS?

A full-stack distributed system that allows users to:

1. **Register local hard drives** connected to Windows/macOS/Linux machines
2. **Access storage online** from anywhere via web/mobile apps
3. **Protect files and folders** with individual passwords
4. **Share resources** with expiring links and granular permissions
5. **Stream media** (videos, images, documents, etc.) directly from local storage
6. **Sync changes in real-time** across all connected clients

### The Key Innovation: ISP Port-Free Tunneling

**Problem**: ISP routers don't allow inbound port opening  
**Solution**: Use open-source **Sish** for reverse tunneling
- Client devices initiate **outbound-only** connections
- Inbound traffic routes through Sish relay servers
- No port forwarding needed, works behind any firewall

## 🏗️ Architecture at a Glance

```
┌─────────────────────────────────────────────────────┐
│     Frontend: React Native (Web/iOS/Android)        │
│     Hosting: Vercel/Netlify (Free tier)             │
└────────────────────┬────────────────────────────────┘
                     │ HTTPS
          ┌──────────▼──────────┐
          │  Load Balancer      │
          │  (Nginx/HAProxy)    │
          └──────────┬──────────┘
                     │
┌────────────────────▼──────────────────────────────┐
│    Backend: Node.js + NestJS + TypeScript          │
│    ┌────────────────────────────────────────────┐  │
│    │ Modules (see DEVELOPMENT.md for details):  │  │
│    │ • Authentication (JWT, sessions)           │  │
│    │ • Device Registration & Management         │  │
│    │ • File Access & Streaming                  │  │
│    │ • Real-time Sync (WebSocket)               │  │
│    │ • Tunnel Coordination (Sish)               │  │
│    │ • Access Control (ACL, permissions)        │  │
│    └────────────────────────────────────────────┘  │
└────────────────┬───────────────────┬───────────────┘
                 │                   │
         ┌───────▼────────┐   ┌──────▼──────────┐
         │   PostgreSQL   │   │  Redis Cache   │
         │   (Primary DB) │   │  (Sessions)    │
         └────────────────┘   └────────────────┘
```

## 📂 Project Structure Summary

```
PCS/
├── .claude/                  ← YOU ARE HERE
│   ├── CLAUDE.md            (this file - AI context)
│   ├── SPECS.md             (TDD test specifications)
│   ├── DEVELOPMENT.md       (coding standards & workflows)
│   └── MEMORY.md            (persistent context for future sessions)
│
├── backend/                  (Node.js backend service)
│   ├── src/modules/
│   │   ├── auth/            (TDD: User registration, JWT, sessions)
│   │   ├── devices/         (TDD: Device registration & management)
│   │   ├── storage/         (TDD: File access, streaming, search)
│   │   ├── tunneling/       (TDD: Sish tunnel coordination)
│   │   └── sync/            (TDD: Real-time file sync)
│   ├── tests/
│   └── docs/
│
├── frontend/                 (React Native + Expo)
│   ├── src/
│   │   ├── screens/
│   │   ├── services/
│   │   └── redux/
│   └── docs/
│
├── client-service/           (Local device service)
│   ├── src/
│   │   ├── services/
│   │   │   ├── device-discovery.ts
│   │   │   ├── tunnel-client.ts
│   │   │   └── file-system-monitor.ts
│   │   └── config/
│   └── tests/
│
├── infrastructure/           (DevOps)
│   ├── docker/              (Docker Compose, Dockerfiles)
│   ├── kubernetes/          (K8s manifests)
│   └── monitoring/          (Prometheus, Grafana)
│
├── docs/                     (Project documentation)
│   ├── ARCHITECTURE.md      (detailed system design)
│   ├── API.md               (REST API & WebSocket specs)
│   ├── SECURITY.md          (security architecture)
│   └── DATABASE.md          (schema design & queries)
│
├── README.md                 (quick start guide)
├── .env.example              (template for environment vars)
└── .gitignore
```

## 🧪 TDD Approach (Critical)

**This project MUST follow strict Test-Driven Development (TDD)**:

### Development Cycle
1. **Read SPECS.md** for the module's test specifications
2. **Write failing tests** first (red phase)
3. **Implement code** to make tests pass (green phase)
4. **Refactor** while keeping tests green (refactor phase)
5. **Commit** with tests passing

### Example Workflow
```
User Request: "Implement user registration endpoint"
  ↓
Read: SPECS.md → AuthService → User Registration tests
  ↓
Write: auth.service.spec.ts with failing tests
  ↓
Implement: auth.service.ts to pass tests
  ↓
Tests pass → git commit
```

**All test specifications are in [SPECS.md](SPECS.md)** — read it before implementing ANY feature.

## 📋 Current Phase (Phase 1: Foundation)

**Duration**: Weeks 1-3  
**Goals**:
- [x] Project structure created
- [ ] Database schema implemented
- [ ] Authentication module (TDD)
- [ ] Device registration (TDD)
- [ ] Basic API endpoints
- [ ] Integration tests

**What's Next After Phase 1**:
- Phase 2: Storage access (drive detection, file streaming)
- Phase 3: Tunneling (Sish integration, real-time sync)
- Phase 4: Frontend (React Native app)
- Phase 5: Scalability (load testing, K8s deployment)

## 🔑 Key Technologies

| Component | Technology | Why |
|-----------|-----------|-----|
| Language | TypeScript | Type safety, catches errors early |
| Backend | NestJS | Scalable, modular, great for TDD |
| Database | PostgreSQL | ACID compliance, complex queries, JSON support |
| Cache | Redis | Fast session storage, metadata caching |
| Real-time | Socket.io | Battle-tested, handles 1000s of connections |
| Tunneling | Sish | Open-source, no vendor lock-in, self-hosted |
| Container | Docker | Standardization, reproducible environments |
| Orchestration | Kubernetes | Auto-scaling for 100k+ users |
| Testing | Jest | Industry standard, excellent TDD support |

## 🚀 Development Commands

```bash
# Install all dependencies
npm run install:all

# Run in development mode (all services)
npm run dev

# Run specific services
npm run dev:backend
npm run dev:frontend
npm run dev:client-service

# Run tests
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:coverage

# Database migrations
npm run migrate
npm run migrate:rollback

# Linting and type checking
npm run lint
npm run type-check

# Build for production
npm run build

# Docker Compose
docker-compose -f infrastructure/docker-compose.dev.yml up -d
```

## 📖 Key Documentation Files (Must Read)

When starting work, ALWAYS read these in order:

1. **[SPECS.md](SPECS.md)** ← TDD test specs for the module
2. **[DEVELOPMENT.md](DEVELOPMENT.md)** ← Coding standards, conventions
3. **Architecture**: `docs/ARCHITECTURE.md` (system design)
4. **Database**: `docs/DATABASE.md` (schema and queries)
5. **API**: `docs/API.md` (endpoint specifications)

## 🔐 Security Requirements (Non-negotiable)

- ✅ **Passwords**: Bcrypt (cost 12), never plaintext
- ✅ **Tokens**: JWT with short expiry (24h), refresh tokens (7d)
- ✅ **Database**: No sensitive data unencrypted
- ✅ **Network**: TLS 1.3 everywhere
- ✅ **Access Control**: Granular permissions (folder, file, device levels)
- ✅ **Audit**: Log all file access and device changes
- ✅ **Rate Limiting**: Brute-force protection (5 attempts → 15min lockout)

## ⚡ Performance Requirements

For **100,000+ concurrent users**:

- API latency: **< 100ms** (p95)
- File streaming: **10-100 Mbps** depending on tier
- WebSocket throughput: **1000+ concurrent connections per server**
- Database: **Sub-10ms** for indexed queries
- Tunnel heartbeat: Every 30 seconds, auto-reconnect on failure

## 🎯 Testing Expectations

Every module MUST have:
- ✅ Unit tests (Jest) - 80%+ coverage
- ✅ Integration tests (SuperTest) - all API endpoints
- ✅ E2E tests (Cypress) - critical user flows
- ✅ All tests passing before commit

Run tests with:
```bash
npm run test:coverage
```

## 🤖 How Agents Should Use This

When Claude or another agent works on this project:

1. **Always read SPECS.md first** before implementing
2. **Follow the TDD cycle**: red → green → refactor
3. **Reference DEVELOPMENT.md** for conventions
4. **Check docs/ARCHITECTURE.md** for design decisions
5. **Run tests frequently** — green tests are non-negotiable
6. **Commit with clear messages** — reference SPECS and test names
7. **Update MEMORY.md** at session end with discoveries

### Example Task Execution

**Task**: "Implement device registration endpoint"

```
1. Read SPECS.md → DeviceRegistrationService section
2. Read DEVELOPMENT.md → API design conventions
3. Write failing test in backend/tests/integration/device-registration.spec.ts
4. Implement endpoint in backend/src/modules/devices/
5. Ensure tests pass: npm run test:integration
6. Commit with message referencing SPECS
7. Update MEMORY.md with any learnings for future sessions
```

## 🔄 Git Workflow

```bash
# Create feature branch
git checkout -b feat/module-name

# Implement following TDD
npm run test:watch  # Keep tests running

# When done
git add .
git commit -m "feat: implement X (TDD: spec Y)"
git push origin feat/module-name

# Create PR for review
```

Commit messages must reference the TDD spec, e.g.:
```
feat: implement user registration endpoint (TDD: AuthService.register validates email)
fix: handle password hashing correctly (TDD: password stored as bcrypt hash)
test: add integration tests for device registration (TDD: DeviceRegistrationService)
```

## 📊 Project Status Dashboard

| Phase | Component | Status | Owner | ETA |
|-------|-----------|--------|-------|-----|
| 1 | Database Schema | 🟡 In Progress | DevOps | Week 1 |
| 1 | Auth Module | 🔴 Not Started | Backend | Week 2 |
| 1 | Device Registration | 🔴 Not Started | Backend | Week 3 |
| 1 | API Scaffold | 🔴 Not Started | Backend | Week 1 |
| 2 | Drive Detection | 🔴 Not Started | Client | Week 4 |
| 3 | Sish Tunnel | 🔴 Not Started | Backend | Week 7 |
| 4 | Frontend Screens | 🔴 Not Started | Frontend | Week 10 |
| 5 | Load Testing | 🔴 Not Started | DevOps | Week 13 |

**Legend**: 🟢 Completed | 🟡 In Progress | 🔴 Not Started

## 💡 Important Notes for Agents

1. **Respect TDD**: Never skip writing tests first
2. **Keep it simple**: Don't add features beyond requirements
3. **Security first**: Validate inputs, hash passwords, use TLS
4. **Document code**: Only for non-obvious logic (the why, not the what)
5. **Modular design**: Keep modules independent and testable
6. **Error handling**: Proper error messages, logging for debugging
7. **Performance**: Index databases, use caching, avoid N+1 queries
8. **Accessibility**: Frontend must be accessible (WCAG 2.1 AA)

## 🔗 Related Files

- **Specifications**: [SPECS.md](SPECS.md) — all TDD test specs
- **Development Guide**: [DEVELOPMENT.md](DEVELOPMENT.md) — conventions, workflows
- **Architecture**: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) — system design
- **Database**: [docs/DATABASE.md](../docs/DATABASE.md) — schema and queries
- **API**: [docs/API.md](../docs/API.md) — endpoint specifications
- **Security**: [docs/SECURITY.md](../docs/SECURITY.md) — security architecture
- **Memory**: [MEMORY.md](MEMORY.md) — persistent session context

## 📞 Quick Reference

**When implementing, ask yourself**:
- ✅ Did I read SPECS.md for this module?
- ✅ Are my tests written before implementation?
- ✅ Do all tests pass?
- ✅ Is the code secure (hashing, validation, TLS)?
- ✅ Is the API documented in docs/API.md?
- ✅ Is there 80%+ test coverage?
- ✅ Did I follow DEVELOPMENT.md conventions?

---

**Project Owner**: Sahil Kumar  
**Created**: 2026-09-07  
**Maintained By**: PCS Development Team  
**For Claude Agents**: Always read SPECS.md and DEVELOPMENT.md before coding!
