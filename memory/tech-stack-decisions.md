---
name: tech-stack-decisions
description: Key technology decisions and their rationale for PCS project
metadata:
  type: project
  date_created: 2026-09-07
---

## Technology Stack Decisions

### Backend: NestJS + Express over plain Express

**Decision**: Use NestJS (TypeScript framework on top of Express)

**Why**:
- Built-in dependency injection reduces boilerplate
- TestingModule provides excellent TDD support (critical for this project)
- Decorator-based structure enforces modularity
- Guards and interceptors for auth/validation
- Better for large teams and scalability

**How to apply**:
- Leverage @Module, @Controller, @Injectable decorators
- Use TestingModule for all unit tests
- Create guards for authentication/authorization
- Use interceptors for request/response transformation

---

### Database: PostgreSQL over MongoDB

**Decision**: PostgreSQL (relational database)

**Why**:
- ACID compliance needed for critical operations (device registration, permissions)
- Complex hierarchical queries (folder/file structures with permissions)
- Foreign keys prevent data inconsistency
- Transactions ensure multi-step operations succeed/fail atomically
- Better suited for RBAC and access control lists
- More mature ecosystem for large-scale systems

**How to apply**:
- Define all relationships with foreign keys
- Use transactions for multi-step operations (device registration)
- Create indexes on frequently queried columns (user_id, device_id, is_active)
- Use migrations for schema changes (never modify schema directly)

---

### Cache: Redis for Sessions & Metadata

**Decision**: Redis for session storage and cache

**Why**:
- Fast in-memory storage (sub-millisecond lookups)
- Built-in TTL support (automatic session expiry)
- Supports pub/sub for real-time events
- Better than in-process cache for horizontal scaling
- Industry standard for session management

**How to apply**:
- Store sessions with 7-day TTL
- Cache user permissions with 1-hour TTL
- Use Redis pub/sub for WebSocket broadcasting
- Cache device metadata with 5-minute TTL
- Always have database as fallback for critical data

---

### Tunneling: Sish (Self-Hosted) over ngrok

**Decision**: Sish open-source reverse tunnel server

**Why**:
- No vendor lock-in (unlike ngrok)
- Open source, can self-host
- Works around ISP port restrictions via outbound-only tunnels
- Cost-effective at scale (100k+ users)
- Can deploy geographically distributed Sish servers
- Supported protocol: outbound TCP connection from client

**How to apply**:
- Deploy 4-5 Sish servers geographically (US East, US West, EU, APAC)
- Client service initiates outbound connection to Sish
- Sish allocates domain: device_{uuid}.sish.io
- Route all traffic through Sish tunnel for that device
- Implement heartbeat every 30s for tunnel health

---

### Frontend: React Native + Expo over separate web/mobile

**Decision**: Single codebase for Web, iOS, Android

**Why**:
- Code sharing reduces development time by 40-50%
- Expo provides fast iteration and OTA updates
- Single team can maintain all platforms
- Consistent UX across platforms
- TypeScript support for type safety

**How to apply**:
- Use React Native Paper for cross-platform UI components
- Platform-specific code only when necessary (fs, native APIs)
- Use Expo for mobile builds and TestFlight/Google Play distribution
- Share Redux slices and service layer across platforms
- Keep platform-specific code in separate files (e.g., \*.web.ts, \*.native.ts)

---

### Real-Time Communication: Socket.io over WebSockets directly

**Decision**: Socket.io for WebSocket abstraction

**Why**:
- Automatic fallback to polling if WebSocket unavailable
- Built-in room/namespace support for broadcasting
- Handles reconnection automatically
- Battle-tested at scale (handles 1000s of concurrent connections)
- Works with load balancers via sticky sessions or Redis adapter

**How to apply**:
- Use Socket.io namespaces for different event types
- Subscribe to device:{id}:changes for file system events
- Subscribe to device:{id}:status for online/offline updates
- Use Redis adapter for Socket.io cluster communication
- Implement ACL check before broadcasting to verify permissions

---

### Testing Framework: Jest + SuperTest over other frameworks

**Decision**: Jest (unit/integration) + SuperTest (API testing) + Cypress (E2E)

**Why**:
- Jest is industry standard for Node.js
- Fast test execution with parallel running
- Great assertion library and mocking capabilities
- SuperTest integrates perfectly with Express/NestJS
- Cypress for E2E frontend testing
- All three work seamlessly with TypeScript

**How to apply**:
- Write tests before implementation (TDD)
- Use Jest TestingModule for NestJS testing
- Create fixtures for database setup/teardown
- Use SuperTest to test API endpoints
- Keep unit tests focused (test one thing)
- Use integration tests for cross-module interactions

---

### Encryption: bcrypt + AES-256-GCM

**Decision**: bcrypt for password hashing, AES-256-GCM for at-rest encryption

**Why**:
- Bcrypt is industry standard with built-in salt
- Cost factor 12 provides OWASP-compliant security
- AES-256-GCM provides both encryption and authentication
- Both are battle-tested and well-documented

**How to apply**:
- Never store plaintext passwords
- Always hash passwords with bcrypt (cost 12)
- Store sensitive data encrypted with AES-256-GCM
- Keep encryption keys in environment variables
- Never log passwords or tokens (except during testing)

---

### Architecture Pattern: Monorepo (Yarn/npm workspaces)

**Decision**: Single repo with 3 workspaces (backend, frontend, client-service)

**Why**:
- Easier to keep versions in sync
- Single git history for all changes
- Easier to refactor across modules
- Single CI/CD pipeline
- Easier for developers to see full picture

**How to apply**:
- Use `npm run install:all` to install all workspaces
- Reference shared types across workspaces
- Use workspace-specific npm scripts
- Create shared utilities in a common folder if needed
- Keep workspaces independent (can run separately)

---

### Deployment: Docker + Kubernetes

**Decision**: Containerized services with Kubernetes orchestration

**Why**:
- Reproducible environments across dev/staging/production
- Kubernetes provides auto-scaling for load handling
- Rolling updates for zero-downtime deployments
- Service discovery and load balancing built-in

**How to apply**:
- Each service (backend, client, etc.) has its own Dockerfile
- Use Docker Compose for local development
- Deploy to Kubernetes for production
- Use ConfigMaps/Secrets for environment variables
- Set resource limits and requests for auto-scaling

---

### Summary Table

| Layer | Technology | Alternative | Why Chosen |
|-------|-----------|-------------|-----------|
| Backend | NestJS | Express | TDD support, modularity, dependency injection |
| Database | PostgreSQL | MongoDB | ACID, complex queries, transactions |
| Cache | Redis | Memcached | TTL, pub/sub, cluster-friendly |
| Frontend | React Native | Separate web/mobile | Code sharing, all platforms |
| Real-time | Socket.io | Raw WebSocket | Fallback, reconnection, broadcast |
| Testing | Jest/SuperTest | Mocha/Chai | Parallel, TypeScript, integration |
| Tunneling | Sish | ngrok | No vendor lock-in, self-hosted |
| Container | Docker | VMs | Lightweight, fast deployment |
| Orchestration | Kubernetes | Docker Compose | Auto-scaling, production-ready |

---

**All decisions are reversible** (except the core language choice). If requirements change, we can swap Redis for Memcached, or Kubernetes for ECS, but the architecture will remain solid.

