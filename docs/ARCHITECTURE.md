# ARCHITECTURE.md: System Design & Architecture

Complete technical architecture documentation for PCS (Personal Cloud Storage).

## Table of Contents

1. [System Overview](#system-overview)
2. [Component Architecture](#component-architecture)
3. [Data Flow](#data-flow)
4. [Scalability Design](#scalability-design)
5. [Tunneling Architecture](#tunneling-architecture)
6. [Real-time Sync](#real-time-sync)
7. [Security Architecture](#security-architecture)
8. [Deployment Architecture](#deployment-architecture)

---

## System Overview

### High-Level Architecture

```
┌───────────────────────────────────────────────────────────────────┐
│                     END USERS                                     │
│  Web (Browser) | iOS App | Android App                            │
└────────────────────────┬────────────────────────────────────────┘
                         │ HTTPS
                    ┌────▼────┐
                    │   CDN    │
                    │Cloudflare│
                    └────┬────┘
                         │
           ┌─────────────▼──────────────┐
           │    Load Balancer (LB)      │
           │  - Nginx/HAProxy           │
           │  - 10-100 instances        │
           └─────────────┬──────────────┘
                         │
         ┌───────────────┴───────────────┐
         │                               │
    ┌────▼───────┐          ┌───────────▼──┐
    │ API Server │ ...      │  API Server  │ (N instances, auto-scale)
    │ (NestJS)   │          │  (NestJS)    │
    └────┬───────┘          └───────────┬──┘
         │                              │
    ┌────┴──────────────────────────────┘
    │
    ├─────────────┬─────────────┬──────────────────┐
    │             │             │                  │
┌───▼──┐    ┌────▼──┐    ┌─────▼────┐    ┌───────▼─────┐
│Redis │    │PgSQL  │    │Sish Relay│    │Message Queue│
│Cache │    │Primary│    │Servers   │    │(RabbitMQ)   │
│Cluster   │ + Read │    │(3+ nodes)│    │             │
│(6 nodes) │Replicas    └──────────┘    └─────────────┘
└────┬──┘    └────┬──┘
     │           │
     └─────┬─────┘
           │
    ┌──────▼──────────────────────────────┐
    │  Background Job Workers              │
    │  - Email sending                     │
    │  - File indexing                     │
    │  - Cache warming                     │
    └─────────────────────────────────────┘
                │
    ┌───────────▼───────────┐
    │ Local Device Services │
    │ (Windows/Mac/Linux)   │
    │ ┌───────────────────┐ │
    │ │ Drive Detection   │ │
    │ │ File Monitor      │ │
    │ │ Tunnel Client     │ │
    │ └───────────────────┘ │
    └───────────┬───────────┘
                │
         ┌──────▼──────┐
         │Local Storage│
         │ Hard Drives │
         └─────────────┘
```

---

## Component Architecture

### Backend Services (NestJS)

```
┌─────────────────────────────────────────────────────────────┐
│                    NestJS Application                       │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────────────────────────────────────────────┐  │
│  │              HTTP & WebSocket Gateway                │  │
│  │  - REST API endpoints                                │  │
│  │  - Socket.io for real-time events                    │  │
│  │  - Request/Response transformers                     │  │
│  └──────────────────────────────────────────────────────┘  │
│                           ↓                                  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │            Middleware & Guards                       │  │
│  │  - Authentication (JWT verification)                 │  │
│  │  - Authorization (RBAC, permission checks)           │  │
│  │  - Logging & Request/Response tracking              │  │
│  │  - Rate limiting                                     │  │
│  │  - CORS configuration                               │  │
│  └──────────────────────────────────────────────────────┘  │
│                           ↓                                  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │           Feature Modules (Services)                │   │
│  ├─────────────────────────────────────────────────────┤   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  Auth Module                                   │ │   │
│  │  │  - User registration & login                  │ │   │
│  │  │  - JWT token generation & validation          │ │   │
│  │  │  - Session management                         │ │   │
│  │  │  - Password reset flow                        │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  Device Module                                 │ │   │
│  │  │  - Device registration (init + confirm)        │ │   │
│  │  │  - Device management (list, update, delete)   │ │   │
│  │  │  - Heartbeat & online status tracking          │ │   │
│  │  │  - Drive enumeration                          │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  Storage Module                                │ │   │
│  │  │  - File access & streaming                    │ │   │
│  │  │  - Folder browsing & listing                  │ │   │
│  │  │  - Search (full-text, filtering)              │ │   │
│  │  │  - Batch download (ZIP archive)               │ │   │
│  │  │  - Password protection management             │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  Tunneling Module                              │ │   │
│  │  │  - Sish tunnel coordination                    │ │   │
│  │  │  - Device tunnel routing                       │ │   │
│  │  │  - Health checks & reconnection                │ │   │
│  │  │  - Load distribution                          │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  Sync Module                                   │ │   │
│  │  │  - Real-time file change events                │ │   │
│  │  │  - Event broadcasting (WebSocket)              │ │   │
│  │  │  - Metadata synchronization                    │ │   │
│  │  │  - Device status updates                       │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  ACL Module (Access Control)                   │ │   │
│  │  │  - Role-based permissions                      │ │   │
│  │  │  - Folder & file-level access control          │ │   │
│  │  │  - Share link generation & management          │ │   │
│  │  │  - Permission inheritance                      │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  │  ┌────────────────────────────────────────────────┐ │   │
│  │  │  Audit Module                                  │ │   │
│  │  │  - User action logging                         │ │   │
│  │  │  - File access tracking                        │ │   │
│  │  │  - Device change history                       │ │   │
│  │  └────────────────────────────────────────────────┘ │   │
│  │                                                      │   │
│  └─────────────────────────────────────────────────────┘   │
│                           ↓                                  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │            Data & Caching Layer                      │  │
│  │  - PostgreSQL (primary storage)                      │  │
│  │  - Redis (sessions, cache, locks)                    │  │
│  │  - Database connection pooling (PgBouncer)           │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Frontend Architecture (React Native)

```
┌──────────────────────────────────────────────────────────┐
│           React Native App (Web/iOS/Android)             │
├──────────────────────────────────────────────────────────┤
│                                                           │
│  ┌────────────────────────────────────────────────────┐  │
│  │          Navigation (React Navigation)             │  │
│  │  - Stack navigation (screens)                      │  │
│  │  - Tab navigation (bottom tabs)                    │  │
│  │  - Deep linking support                           │  │
│  └────────────────────────────────────────────────────┘  │
│                           ↓                               │
│  ┌────────────────────────────────────────────────────┐  │
│  │              Screen Components                     │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  Login Screen         Device List Screen    │  │  │
│  │  │  - Email/password     - Device cards        │  │  │
│  │  │  - Validation         - Online status       │  │  │
│  │  │  - Error handling     - Add device button   │  │  │
│  │  │  - Remember me        - Tap to browse       │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  File Browser Screen   Download Screen      │  │  │
│  │  │  - Folder navigation   - Progress bar        │  │  │
│  │  │  - File listing        - Cancel button       │  │  │
│  │  │  - Real-time updates   - File info display   │  │  │
│  │  │  - Search/filter       - Save location       │  │  │
│  │  │  - Context menu        - Pause/resume        │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  Settings Screen       Share Screen         │  │  │
│  │  │  - Profile settings    - Generate link      │  │  │
│  │  │  - Password change     - Set expiry         │  │  │
│  │  │  - Logout              - Copy link          │  │  │
│  │  │  - About               - View shares        │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  └────────────────────────────────────────────────────┘  │
│                           ↓                               │
│  ┌────────────────────────────────────────────────────┐  │
│  │       Redux State Management (Redux Toolkit)       │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  Auth Slice                                  │  │  │
│  │  │  - isLoggedIn, token, userId                 │  │  │
│  │  │  - user profile, sessions                    │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  Devices Slice                               │  │  │
│  │  │  - devices list, selected device             │  │  │
│  │  │  - online status, last seen                  │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  Files Slice                                 │  │  │
│  │  │  - current folder, breadcrumbs               │  │  │
│  │  │  - file list, sort order                     │  │  │
│  │  │  - selection state, download queue           │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  UI Slice                                    │  │  │
│  │  │  - loading states, modals                    │  │  │
│  │  │  - error messages, notifications             │  │  │
│  │  │  - theme (light/dark)                        │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  └────────────────────────────────────────────────────┘  │
│                           ↓                               │
│  ┌────────────────────────────────────────────────────┐  │
│  │           Service Layer                           │  │
│  │  - authService (login, register, token refresh)   │  │
│  │  - deviceService (device API calls)               │  │
│  │  - fileService (file operations)                  │  │
│  │  - realtimeService (WebSocket connection)         │  │
│  │  - storageService (AsyncStorage for caching)      │  │
│  └────────────────────────────────────────────────────┘  │
│                           ↓                               │
│  ┌────────────────────────────────────────────────────┐  │
│  │           HTTP Client & WebSocket                 │  │
│  │  - Axios for REST API calls                       │  │
│  │  - Socket.io client for real-time events          │  │
│  │  - Request interceptors (token injection)          │  │
│  │  - Error handling & retry logic                   │  │
│  └────────────────────────────────────────────────────┘  │
│                                                           │
└──────────────────────────────────────────────────────────┘
```

### Client Service Architecture (Local Device)

```
┌──────────────────────────────────────────────────────┐
│     Local Device Service (Windows/Mac/Linux)         │
├──────────────────────────────────────────────────────┤
│                                                       │
│  ┌────────────────────────────────────────────────┐  │
│  │     Service Manager (OS Integration)           │  │
│  │  - Windows Service API / systemd / launchd     │  │
│  │  - Auto-startup on boot                        │  │
│  │  - Graceful shutdown                          │  │
│  │  - Restart on failure                         │  │
│  └────────────────────────────────────────────────┘  │
│                        ↓                             │
│  ┌────────────────────────────────────────────────┐  │
│  │          Core Modules                         │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  Device Discovery Service                │ │  │
│  │  │  - Enumerate mounted drives              │ │  │
│  │  │  - Detect drive capacity & usage         │ │  │
│  │  │  - Monitor device changes                │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  File System Monitor (chokidar)          │ │  │
│  │  │  - Watch for file creation               │ │  │
│  │  │  - Detect modifications & deletions       │ │  │
│  │  │  - Batch events (debounce 500ms)         │ │  │
│  │  │  - Queue events if offline               │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  Tunnel Client (Sish)                    │ │  │
│  │  │  - Outbound connection to Sish server    │ │  │
│  │  │  - Keep-alive heartbeat (30s)           │ │  │
│  │  │  - Auto-reconnect on failure             │ │  │
│  │  │  - Tunnel domain management              │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  Device Registrar                        │ │  │
│  │  │  - Handle registration confirmation      │ │  │
│  │  │  - Setup local encryption keys           │ │  │
│  │  │  - Store device credentials (secure)     │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  HTTP Server (Express)                   │ │  │
│  │  │  - Local API endpoints                   │ │  │
│  │  │  - File streaming to tunnel              │ │  │
│  │  │  - Receive sync events from backend      │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  Event Uploader                          │ │  │
│  │  │  - Send FS events to backend (2s latency)│ │  │
│  │  │  - Queue events if offline               │ │  │
│  │  │  - Prevent duplicates                    │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐ │  │
│  │  │  Configuration Manager                   │ │  │
│  │  │  - Store device credentials (encrypted)  │ │  │
│  │  │  - Manage watched drives                 │ │  │
│  │  │  - Settings persistence                  │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  │                                                │  │
│  └────────────────────────────────────────────────┘  │
│                        ↓                             │
│  ┌────────────────────────────────────────────────┐  │
│  │        Local File System Access                │  │
│  │  - Read file metadata                         │  │
│  │  - Stream file content                        │  │
│  │  - Check permissions                         │  │
│  └────────────────────────────────────────────────┘  │
│                                                       │
└──────────────────────────────────────────────────────┘
```

---

## Data Flow

### User Registration & Device Setup Flow

```
┌──────────────┐
│   Frontend   │
│   (Web App)  │
└──────┬───────┘
       │ 1. POST /api/v1/auth/register
       │    { email, password, username }
       ▼
┌──────────────────┐
│  Backend (API)   │──┐
│  Auth Service    │  │ Hash password (bcrypt)
└──────┬───────────┘  │ Validate email
       │              │ Check duplicates
       │◄─────────────┘
       │ 2. Response: { userId, token }
       │
┌──────▼──────────────┐
│  Frontend Redux     │
│  Store token        │
│  Save AsyncStorage  │
└──────┬──────────────┘
       │ 3. User clicks "Add Device"
       │
┌──────▼────────────────┐
│ Device Registration   │
│ Screen (show QR)      │
└──────┬────────────────┘
       │ 4. POST /api/v1/devices/register-init
       │    { deviceName, deviceType, deviceUuid }
       │
┌──────▼──────────────┐
│  Backend Device     │
│  Service            │──┐
└──────┬──────────────┘  │ Generate 6-digit code
       │                 │ Create registration token
       │◄────────────────┘
       │ 5. Response: { code: "X7K9M2", token }
       │
┌──────▼────────────────┐
│  Show registration    │
│  code or QR to user   │
└──────┬────────────────┘
       │ 6. User enters code on device (or scans QR)
       │
┌──────▼──────────────────────────┐
│  Client Service (Local Device)   │
│  POST /api/v1/devices/register-  │
│  confirm with registration code  │
└──────┬──────────────────────────┘
       │
┌──────▼──────────────┐
│  Backend Device     │
│  Service            │──┐
└──────┬──────────────┘  │ Validate code
       │                 │ Create device record
       │                 │ Setup tunnel config
       │◄────────────────┘
       │ 7. Response: { deviceId, success }
       │
┌──────▼──────────────────────┐
│  Client Service             │
│  Store device credentials   │
│  Initialize tunnel client   │
│  Start file system monitor  │
└──────┬──────────────────────┘
       │ 8. Connect to Sish tunnel server
       │
┌──────▼──────────────────────┐
│  Sish Relay Server          │
│  Accept reverse tunnel       │
│  Allocate domain            │
└──────┬──────────────────────┘
       │ 9. POST device online status
       │
┌──────▼──────────────┐
│  Backend Device     │
│  Service            │──┐
└──────┬──────────────┘  │ Mark is_active = true
       │                 │ Update tunnel config
       │◄────────────────┘
       │ 10. Device ready for access
       │
└──────────────────────
User can now browse device storage from frontend
```

### File Download Flow

```
┌─────────────┐
│  Frontend   │
│  User taps  │
│  download   │
└──────┬──────┘
       │ 1. GET /api/v1/files/{fileId}/download
       │
┌──────▼──────────────┐
│  Backend File       │
│  Access Service     │──┐
└──────┬──────────────┘  │ Check permission
       │                 │ Verify password (if protected)
       │                 │ Get file path on device
       │◄────────────────┘
       │ 2. Route request through Sish tunnel
       │    to device:{deviceId}.sish.io
       │
┌──────▼──────────────────────┐
│  Local Client Service        │
│  HTTP Server                 │
└──────┬──────────────────────┘
       │ 3. Get file from local disk
       │    Check access controls
       │
┌──────▼──────────────┐
│  File System        │
│  Read file content  │
└──────┬──────────────┘
       │ 4. Stream file in 1MB chunks
       │
┌──────▼──────────────────────┐
│  Sish Tunnel                 │
│  Route response back to API  │
└──────┬──────────────────────┘
       │ 5. Stream to frontend
       │    (chunked transfer, progress updates)
       │
┌──────▼──────────────┐
│  Frontend           │
│  Save file locally  │
│  Update progress    │
└─────────────────────
Download complete
```

---

## Scalability Design

### Horizontal Scaling Strategy

```
Load (requests/sec)
│
│                    ┌─────────────────────────
│                    │ Replicate: Add API nodes
│                    │
│    ┌──────────────┤
│    │ Single server
└────┴──────────────────────────────────────── Time

Architecture Evolution:
1. Single server (development)
2. Separate DB server
3. Add Redis cache
4. Load balancer + 3-5 API nodes
5. PostgreSQL read replicas (scale reads)
6. Distributed Sish servers (geographically)
7. Kubernetes auto-scaling (100k+ users)
```

### Database Scaling

```
┌─────────────────────────────────────────┐
│   Write Operations (Device, User, ACL)  │
│   → PostgreSQL Primary (WAN isolated)    │
└──────────────┬──────────────────────────┘
               │
        ┌──────┴──────────┐
        │                 │
┌───────▼──────┐   ┌──────▼────────┐
│ Read Replica1│   │ Read Replica 2 │
│ (US East)    │   │ (EU West)      │
└──────────────┘   └────────────────┘

Cache Layer:
┌────────────────────────────────┐
│  Redis Cluster (6 nodes)        │
│  ├─ Sessions (TTL: 7 days)     │
│  ├─ User permissions (TTL: 1h)  │
│  ├─ Device metadata (TTL: 5m)   │
│  └─ File listings (TTL: 30m)    │
└────────────────────────────────┘

Connection Pooling:
┌──────────────────────────────────┐
│  PgBouncer (connection pool)      │
│  ├─ Max 10,000 connections       │
│  ├─ Pool size: 20                │
│  └─ Overflow handling: queuing    │
└──────────────────────────────────┘
```

### Tunneling Scalability

```
┌─────────────────────────────────────────────────────┐
│         Sish Relay Cluster (Self-Hosted)            │
├─────────────────────────────────────────────────────┤
│                                                      │
│  Sish Server 1 (US East)     Sish Server 2 (US West)
│  - Capacity: 5000 devices    - Capacity: 5000 devices
│  - Device domain: *.sish-us-east.pcs.io
│                              - Device domain: *.sish-us-west.pcs.io
│
│  Sish Server 3 (EU West)     Sish Server 4 (APAC)
│  - Capacity: 5000 devices    - Capacity: 5000 devices
│  - Device domain: *.sish-eu.pcs.io
│                              - Device domain: *.sish-apac.pcs.io
│
└─────────────────────────────────────────────────────┘

Device Assignment:
┌──────────────────────────────────────────┐
│  DNS Round-robin or API Router            │
│  device_{id} → assign Sish server based:  │
│  ├─ Device geolocation                    │
│  ├─ Server load                           │
│  └─ Connection count per server           │
└──────────────────────────────────────────┘

Monitoring:
┌──────────────────────────────────────────┐
│  Health Checks (every 10s)                │
│  ├─ Sish server health                    │
│  ├─ Device heartbeat (every 30s)          │
│  ├─ Tunnel connection stability           │
│  └─ Auto-failover if server down          │
└──────────────────────────────────────────┘
```

---

## Tunneling Architecture

### ISP Port Restriction Solution

**Problem**: ISP routers don't allow inbound port opening for residential connections

**Solution**: Sish-based reverse tunneling

```
Device (Behind ISP NAT)          Internet                  API Server
┌──────────────────┐            (Public IPs)             ┌──────────┐
│  Client Service  │                                      │ API      │
│  (Outbound only) │            ┌──────────────┐          │ Server   │
│  Port 127.0.0.1  │            │ Sish Relay   │          │ (Vercel) │
│  :9090           │────OUT────→ :2222         │──IN────→ │          │
└──────────────────┘            │ Server       │          └──────────┘
                                │ (Self-hosted)│
                                │              │
                                │ Routes:      │
                                │ device_{id}  │
                                │ .sish.io →   │
                                │ device:9090  │
                                └──────────────┘
```

### How It Works

1. **Device Initiates Connection**
   - Client service opens TCP connection to Sish server (outbound only)
   - No port forwarding needed on ISP router
   - Works behind any firewall/NAT

2. **Tunnel Establishment**
   - Sish server accepts connection from device
   - Allocates unique domain: `device_{uuid}.sish.io`
   - Stores mapping: domain → device:9090

3. **Request Routing**
   ```
   User Browser:
   GET device_{uuid}.sish.io/api/v1/files
                    ↓
   Sish Server:
   Lookup: device_{uuid} → device:9090
   Forward request locally
                    ↓
   Client Service (localhost:9090):
   Serve response (file listing)
                    ↓
   Back to user through Sish tunnel
   ```

4. **Keepalive & Reconnection**
   - Device sends heartbeat every 30 seconds
   - Sish server responds with ACK
   - If heartbeat fails 3x → reconnect automatically

### Sish Server Deployment

```bash
# Sish server deployment (single node)
docker run -it --rm \
  -p 2222:2222 \
  -p 3000:3000 \
  --name sish \
  shishirkarki/sish:latest \
  -d sish.yourdomain.com \
  -p 2222:2222 \
  --admin-interface 0.0.0.0:3000

# For 100k+ users, deploy multiple Sish instances:
# - US East (device count: 0-25k)
# - US West (device count: 25k-50k)
# - EU West (device count: 50k-75k)
# - APAC (device count: 75k-100k)

# DNS round-robin:
# *.sish.io → Sish cluster (load balanced)
```

---

## Real-time Sync

### Event Pipeline

```
┌─────────────────────────────────┐
│  Local File System              │
│  (File created/modified)        │
└────────┬────────────────────────┘
         │
┌────────▼────────────────────────┐
│  chokidar Watch Listener        │
│  ├─ Detect event                │
│  ├─ Extract metadata            │
│  └─ Debounce (500ms)           │
└────────┬────────────────────────┘
         │
┌────────▼────────────────────────┐
│  Event Batching (Local Queue)   │
│  ├─ SQLite local queue (offline)│
│  ├─ In-memory queue (online)    │
│  └─ Batch every 500ms or 100    │
│     events                      │
└────────┬────────────────────────┘
         │
┌────────▼────────────────────────┐
│  Event Upload (HTTP POST)       │
│  POST /api/v1/sync/events       │
│  Latency: < 2 seconds           │
└────────┬────────────────────────┘
         │
┌────────▼────────────────────────┐
│  Backend Sync Service           │
│  ├─ Validate events             │
│  ├─ Update database metadata    │
│  └─ Broadcast via WebSocket     │
└────────┬────────────────────────┘
         │
┌────────▼────────────────────────┐
│  Redis Pub/Sub                  │
│  Channel: device:{id}:changes   │
│  Message: { type, file, size }  │
└────────┬────────────────────────┘
         │
    ┌────┴────────────────┐
    │                     │
┌───▼──────────────┐  ┌──▼───────────────┐
│ Frontend 1       │  │ Frontend 2       │
│ WebSocket        │  │ WebSocket        │
│ Subscriber 1     │  │ Subscriber 2     │
└──────────────────┘  └──────────────────┘
    │                     │
    └─────────┬───────────┘
              │ Update UI in real-time
              │ No manual refresh needed
              ▼
          UI Updated
```

### WebSocket Message Format

```typescript
// Client subscribes
socket.emit('subscribe', {
  channel: 'device:123:changes',
  auth: 'jwt_token'
});

// Server broadcasts
{
  type: 'FILE_CREATED',
  payload: {
    fileId: 'uuid',
    path: '/Documents/file.pdf',
    size: 1024,
    mimeType: 'application/pdf',
    timestamp: 1694088300
  }
}

// Types: FILE_CREATED, FILE_MODIFIED, FILE_DELETED, FOLDER_CREATED
```

---

## Security Architecture

### Authentication Flow

```
┌─────────────┐
│   User      │
│  Email/Pass │
└──────┬──────┘
       │ 1. POST /api/v1/auth/login
       ▼
┌──────────────────────────┐
│  Auth Service            │──┐
│  - Find user by email    │  │ Check bcrypt password
│  - Validate password     │  │ Against stored hash
│  - Check rate limits     │◄─┘
└──────┬───────────────────┘
       │
┌──────▼────────────────────────┐
│  JWT Token Generation          │
│  - Access Token (24h exp)      │
│  - Refresh Token (7d exp)      │
└──────┬────────────────────────┘
       │ 2. Return tokens
       │
┌──────▼───────────────────┐
│  Frontend (AsyncStorage) │
│  Save tokens securely    │
└──────┬───────────────────┘
       │ 3. Subsequent requests
       │    Header: Authorization: Bearer {token}
       │
┌──────▼────────────────────┐
│  Backend Middleware        │
│  - Extract token           │
│  - Verify signature        │
│  - Check expiry            │
│  - Extract claims          │
└──────┬───────────────────┘
       │ Valid? Continue | Invalid? 401 Unauthorized
       │
└──────────────────────────────
Proceed with request
```

### Authorization: Role-Based Access Control (RBAC)

```
┌──────────────────────────────────────────┐
│  User with Permissions                   │
│                                          │
│  Device Level:                           │
│  ├─ OWNER       (register, delete)       │
│  ├─ ADMIN       (manage users, shares)   │
│  └─ VIEWER      (browse, download)       │
│                                          │
│  Folder Level:                           │
│  ├─ OWNER       (modify folder, delete)  │
│  ├─ WRITE       (create, modify files)   │
│  ├─ READ        (view, download files)   │
│  └─ NONE        (no access)              │
│                                          │
│  File Level:                             │
│  ├─ OWNER       (delete, modify)         │
│  ├─ WRITE       (modify content)         │
│  ├─ READ        (download, view)         │
│  └─ NONE        (no access)              │
│                                          │
└──────────────────────────────────────────┘

Permission Inheritance:
Folder permission > File permission
Parent folder > Child folder

Example:
Device OWNER can always access
Folder READ → Can view but not modify
File password protected → Requires password even with READ
```

### Data Encryption

```
┌─────────────────────────────────────┐
│  At Rest (Database)                 │
│  - Passwords: bcrypt hashed         │
│  - API Keys: AES-256-GCM encrypted  │
│  - Session data: Encrypted in Redis │
│  - Sensitive fields: JSON encrypted │
└─────────────────────────────────────┘

┌─────────────────────────────────────┐
│  In Transit (Network)               │
│  - All APIs: HTTPS/TLS 1.3          │
│  - WebSocket: WSS (TLS)             │
│  - Device tunnel: TLS + outbound    │
│  - Database: Encrypted connection   │
└─────────────────────────────────────┘

┌─────────────────────────────────────┐
│  Optional End-to-End (Future)       │
│  - Client-side encryption with      │
│    libsodium (encryption at source) │
│  - Backend stores ciphertext only   │
│  - Client decrypts on download      │
└─────────────────────────────────────┘
```

---

## Deployment Architecture

### Development (Docker Compose)

```yaml
version: '3.8'
services:
  postgres:
    image: postgres:14-alpine
    ports: ['5432:5432']
    
  redis:
    image: redis:7-alpine
    ports: ['6379:6379']
    
  backend:
    build: ./backend
    ports: ['3001:3001']
    depends_on: [postgres, redis]
    
  frontend:
    build: ./frontend
    ports: ['3000:3000']
    
  client-service:
    build: ./client-service
    ports: ['9090:9090']
```

### Staging (Kubernetes)

```yaml
# Deployment replicas
apiVersion: apps/v1
kind: Deployment
metadata:
  name: pcs-api
spec:
  replicas: 3  # Start with 3, scale to 50+
  template:
    spec:
      containers:
      - name: api
        image: pcs-api:latest
        resources:
          limits:
            cpu: '1'
            memory: '1Gi'
          requests:
            cpu: '500m'
            memory: '512Mi'
        readinessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 10
          periodSeconds: 10
---
# Auto-scaling
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: pcs-api-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: pcs-api
  minReplicas: 10
  maxReplicas: 100
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
```

### Production (Multi-Region)

```
┌──────────────────────────────────────────────┐
│  Cloudflare CDN (Global)                     │
│  ├─ Cache static assets                      │
│  ├─ DDoS protection                          │
│  └─ Geographic routing                       │
└─────────────┬────────────────────────────────┘
              │
    ┌─────────┴──────────┐
    │                    │
┌───▼────────────────┐ ┌▼────────────────┐
│  US Region         │ │  EU Region      │
│  - K8s cluster     │ │  - K8s cluster  │
│  - 50-60 API pods  │ │  - 30-40 pods   │
│  - Read replica DB │ │  - Read replica │
└────────────────────┘ └─────────────────┘
    │                    │
    └──────┬─────────────┘
           │
    ┌──────▼────────────────┐
    │ Primary DB Region     │
    │ (US East)             │
    │ PostgreSQL Primary    │
    │ Multi-AZ failover     │
    └───────────────────────┘
```

---

**Last Updated**: 2026-09-07  
**Maintained By**: PCS Architecture Team
