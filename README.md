# PCS: Personal Cloud Storage

> **Make Local Hard Drives Accessible Online Securely**

> **Current status and setup (2026-12-23):** see [CURRENT_PROJECT_STATUS.md](CURRENT_PROJECT_STATUS.md) for what works and how to run it locally (Windows: `npm run db`, `npm run dev:backend`, `npm run dev:frontend`, `npm run agent`), and [docs/AI_AGENT_CONTEXT.md](docs/AI_AGENT_CONTEXT.md) for architecture, API, codebase map and change log. Parts of the original plan below are outdated: the tunnel is a built-in WebSocket relay (not Sish), and Redis is not used.

A cross-platform distributed system that transforms any local hard drive into secure cloud storage accessible from anywhere on the internet—without requiring ISP port forwarding.

## 🎯 Project Vision

PCS enables users to:
- **Detect** local hard drives connected to Windows/macOS/Linux machines
- **Register** devices with optional password protection
- **Access** local storage online with full media support
- **Protect** folders and files with individual passwords
- **Scale** to support 100,000+ concurrent users globally

## 📋 Quick Start

### Prerequisites
- Node.js 20+
- PostgreSQL 14+
- Redis 7+
- Docker & Docker Compose (optional)
- Git

### Installation

```bash
# Clone and navigate to project
cd PCS

# Install dependencies
npm run install:all

# Setup environment
cp .env.example .env
cp .env.example backend/.env
cp .env.example frontend/.env
cp .env.example client-service/.env

# Start development environment
docker-compose -f infrastructure/docker-compose.dev.yml up -d

# Run migrations
npm run migrate

# Start all services
npm run dev
```

## 📁 Project Structure

```
PCS/
├── .claude/                      # Claude-specific configurations
│   ├── CLAUDE.md                # Project instructions for Claude
│   ├── SPECS.md                 # TDD specifications
│   └── DEVELOPMENT.md           # Development workflow guide
│
├── backend/                      # Node.js backend service
│   ├── src/
│   │   ├── modules/             # Feature modules (auth, devices, storage, etc.)
│   │   ├── database/            # Database config and migrations
│   │   └── middleware/          # Express middleware
│   ├── tests/                   # Unit, integration, E2E tests
│   └── docs/                    # Backend-specific documentation
│
├── frontend/                     # React Native app
│   ├── src/
│   │   ├── screens/             # Screen components
│   │   ├── components/          # Reusable components
│   │   ├── services/            # API and business logic
│   │   └── redux/               # State management
│   └── docs/                    # Frontend documentation
│
├── client-service/               # Local device service
│   ├── src/
│   │   ├── services/            # Core services (discovery, tunnel, etc.)
│   │   └── config/              # Configuration
│   └── tests/                   # Service tests
│
├── infrastructure/               # DevOps and deployment
│   ├── docker/                  # Docker configurations
│   ├── kubernetes/              # K8s manifests
│   └── monitoring/              # Prometheus, Grafana configs
│
├── docs/                         # Project documentation
│   ├── architecture/            # System design docs
│   └── api-specs/               # OpenAPI specifications
│
└── .github/workflows/           # CI/CD pipelines
```

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────┐
│  Frontend: React Native (Web/iOS/Android)      │
│  Hosted: Vercel/Netlify                        │
└──────────────────┬──────────────────────────────┘
                   │ HTTPS
         ┌─────────▼──────────┐
         │  API Gateway       │
         │  Load Balancer     │
         └─────────┬──────────┘
                   │
┌──────────────────▼──────────────────────────────┐
│  Backend: Node.js + NestJS + TypeScript         │
│  Services:                                      │
│  - Authentication & Sessions                   │
│  - Device Registration & Management            │
│  - File Access & Streaming                     │
│  - Real-time Sync (WebSocket)                  │
│  - Tunnel Coordination (Sish)                  │
└──────────────────┬──────────────────────────────┘
                   │
      ┌────────────┼────────────┐
      │            │            │
┌─────▼───┐   ┌───▼───┐   ┌───▼────┐
│ Redis   │   │ PgSQL │   │ Sish   │
│ Cache   │   │ DB    │   │ Tunnel │
└─────────┘   └───────┘   └────────┘
```

## 🔄 Development Workflow

### Phase 1: Foundation (Weeks 1-3)
- [ ] Database schema and migrations
- [ ] Authentication module (TDD)
- [ ] Device registration (TDD)
- [ ] Basic API structure

### Phase 2: Storage Access (Weeks 4-6)
- [ ] Drive detection (client-service)
- [ ] File browsing and listing
- [ ] File streaming and downloads
- [ ] Password protection

### Phase 3: Tunneling & Real-time (Weeks 7-9)
- [ ] Sish tunnel setup
- [ ] File system monitoring
- [ ] WebSocket integration
- [ ] Real-time sync

### Phase 4: Frontend Development (Weeks 10-12)
- [ ] Authentication screens
- [ ] Device management
- [ ] File browser UI
- [ ] Download/upload flows

### Phase 5: Scalability (Weeks 13-15)
- [ ] Load testing
- [ ] Database optimization
- [ ] Kubernetes deployment
- [ ] Performance tuning

### Phase 6: Advanced Features (Weeks 16+)
- [ ] Sharing and collaboration
- [ ] 2FA and security hardening
- [ ] Bandwidth throttling
- [ ] Encryption at rest

## 🧪 Testing Strategy (TDD)

This project follows **Test-Driven Development (TDD)**:

1. **Write specifications** in `SPECS.md`
2. **Write failing tests** before implementation
3. **Implement features** to pass tests
4. **Refactor** while maintaining green tests

### Test Types
- **Unit Tests**: Individual functions and modules (Jest)
- **Integration Tests**: API endpoints + database (SuperTest)
- **E2E Tests**: Complete user workflows (Cypress)
- **Load Tests**: Performance under stress (k6)

### Running Tests

```bash
# Unit tests
npm run test:unit

# Integration tests
npm run test:integration

# E2E tests
npm run test:e2e

# All tests with coverage
npm run test:coverage

# Watch mode
npm run test:watch
```

## 📖 Documentation

### Key Documents
- [**CLAUDE.md**](.claude/CLAUDE.md) - Claude AI instructions and project context
- [**SPECS.md**](.claude/SPECS.md) - TDD specifications for all modules
- [**DEVELOPMENT.md**](.claude/DEVELOPMENT.md) - Development workflows and conventions
- [**API.md**](docs/API.md) - REST API and WebSocket specifications
- [**ARCHITECTURE.md**](docs/ARCHITECTURE.md) - Detailed system architecture
- [**SECURITY.md**](docs/SECURITY.md) - Security architecture and best practices

### Module Documentation
- [Backend Module Guides](backend/docs/)
- [Frontend Component Guide](frontend/docs/)
- [Client Service Setup](client-service/docs/)

## 🚀 Deployment

### Development
```bash
docker-compose -f infrastructure/docker-compose.dev.yml up -d
```

### Staging
```bash
kubectl apply -f infrastructure/kubernetes/staging/
```

### Production
```bash
kubectl apply -f infrastructure/kubernetes/production/
```

## 🔐 Security Features

- ✅ Bcrypt password hashing (cost factor: 12)
- ✅ JWT with refresh tokens (24h / 7d)
- ✅ AES-256 encryption for sensitive data
- ✅ Folder and file-level password protection
- ✅ Role-based access control (RBAC)
- ✅ Comprehensive audit logging
- ✅ Rate limiting and brute-force protection
- ✅ TLS 1.3 for all communications

## 📊 Scalability

Designed for **100,000+ concurrent users**:

- Horizontal scaling with Kubernetes
- Redis cluster for session management
- PostgreSQL read replicas
- Distributed Sish tunnel servers
- CDN caching (Cloudflare)
- Database connection pooling (PgBouncer)

## 🛠️ Technology Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React Native, Expo, Redux Toolkit |
| **Backend** | Node.js, TypeScript, NestJS, Express |
| **Database** | PostgreSQL, Redis |
| **Tunneling** | Sish (open-source) |
| **Real-time** | Socket.io, WebSocket |
| **Container** | Docker, Kubernetes |
| **CI/CD** | GitHub Actions |
| **Monitoring** | Prometheus, Grafana |
| **Testing** | Jest, SuperTest, Cypress, k6 |

## 📝 Contributing

See [DEVELOPMENT.md](.claude/DEVELOPMENT.md) for:
- Code style and conventions
- Git workflow and commit messages
- PR review process
- TDD guidelines

## 📞 Support

For questions about:
- **Architecture**: See [ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **API Specs**: See [API.md](docs/API.md)
- **Development**: See [DEVELOPMENT.md](.claude/DEVELOPMENT.md)
- **Claude-related tasks**: See [CLAUDE.md](.claude/CLAUDE.md)

## 📄 License

MIT License - See LICENSE file for details

## 🗺️ Roadmap

- **Q1 2024**: Foundation + Storage Access modules
- **Q2 2024**: Tunneling + Real-time synchronization
- **Q3 2024**: Complete frontend + Mobile builds
- **Q4 2024**: Scalability testing + Production deployment
- **2025**: Advanced features (sharing, 2FA, enterprise features)

---

**Last Updated**: 2026-09-07
**Project Status**: 🏗️ In Development - Phase 1: Foundation
**Maintainers**: PCS Team
