# Health Check - Verify All Services Are Running

Quick commands to verify everything is running correctly.

---

## Quick Status Check

### Check All Services (Windows)

```bash
# Backend API
curl http://localhost:3001/api/v1/health

# Client Service (if endpoint exists)
curl http://localhost:9090/health

# Frontend
curl http://localhost:3000

# Database
psql -U pcs_user -h localhost -d pcs_dev -c "SELECT 1;"
```

**Expected Results**:
- Backend API: HTTP 200 with health status
- Client Service: Running (check console)
- Frontend: HTTP 200 with HTML
- Database: Output shows "1"

---

## Detailed Service Verification

### 1. Backend API (Port 3001)

```bash
# Test basic endpoint
curl -v http://localhost:3001/api/v1/health

# Expected output:
# < HTTP/1.1 200 OK
# {
#   "status": "ok",
#   "timestamp": "2026-09-08T..."
# }
```

### 2. Client Service (Port 9090)

```bash
# Check if service is listening
netstat -ano | findstr :9090

# Or test endpoint (if available)
curl -v http://localhost:9090/status

# Should see:
# "listening on port 9090"
# "FileSystemMonitor: ready"
# "EventQueue: ready"
```

### 3. Frontend (Port 3000)

```bash
# Test web server
curl -I http://localhost:3000

# Expected output:
# HTTP/1.1 200 OK
# Content-Type: text/html
```

### 4. PostgreSQL Database

```bash
# Test connection
psql -U pcs_user -h localhost -d pcs_dev -c "SELECT version();"

# Expected output:
# PostgreSQL 14.x... running on x86_64...
```

---

## Test User Registration

Once all services are running, test the complete flow:

### Register a New User

```bash
curl -X POST http://localhost:3001/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "testuser@example.com",
    "password": "SecurePass123!",
    "username": "testuser"
  }'

# Expected response:
# {
#   "userId": "uuid-here",
#   "email": "testuser@example.com",
#   "username": "testuser",
#   "token": "eyJhbGc...",
#   "refreshToken": "eyJhbGc..."
# }
```

### Login with Credentials

```bash
curl -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "testuser@example.com",
    "password": "SecurePass123!"
  }'

# Expected response:
# {
#   "token": "eyJhbGc...",
#   "refreshToken": "eyJhbGc...",
#   "expiresIn": 86400
# }
```

### Get User Info (Authenticated Request)

```bash
# Save token from login response
TOKEN="eyJhbGc..."

# Get user info
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:3001/api/v1/auth/me

# Expected response:
# {
#   "userId": "uuid-here",
#   "email": "testuser@example.com",
#   "username": "testuser"
# }
```

---

## Performance Baseline

### Expected Response Times

Test these and compare with expected times:

```bash
# User registration (should be < 100ms)
time curl -X POST http://localhost:3001/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"SecurePass123!","username":"test"}'

# User login (should be < 100ms)
time curl -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"SecurePass123!"}'

# Get user (should be < 50ms)
time curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:3001/api/v1/auth/me
```

**Expected Results**:
- Registration: 50-100ms
- Login: 40-80ms
- Get User: 30-60ms
- Average API Response: < 100ms (p95)

---

## Terminal Output Verification

### Backend Console Output

Should show:
```
🚀 Backend API running on http://localhost:3001 (development)
📍 CORS Origin: http://localhost:3000
[NestJS] 9/8/2026, 10:30:45 AM LOG [NestFactory] Starting Nest application...
[NestJS] 9/8/2026, 10:30:46 AM LOG [InstanceLoader] TypeOrmModule dependencies initialized...
```

### Client Service Console Output

Should show:
```
Client Service initializing...
FileSystemMonitor: initialized
EventQueue: initialized
TunnelClient: ready
Service listening on port 9090
```

### Frontend Console Output

Should show:
```
› Metro Bundler ready...
› Using custom Expo config
› Starting development server on:
  › Web: http://localhost:3000
  › Press 'w' to open web
  › Press 'a' to open Android
  › Press 'i' to open iOS
```

---

## Common Issues and Fixes

### Service Not Responding

```bash
# Check if port is in use
netstat -ano | findstr :3001
netstat -ano | findstr :9090
netstat -ano | findstr :3000

# Kill process on port (replace PID with actual)
taskkill /PID <PID> /F

# Check process logs
# Look at the terminal window where service was started
```

### Database Connection Failed

```bash
# Test database connection
psql -U pcs_user -h localhost -d pcs_dev -c "SELECT 1;"

# If fails, check:
# 1. PostgreSQL is running
# 2. Credentials are correct
# 3. Database exists

# Verify credentials in .env.local
cat .env.local | grep DATABASE
```

### CORS Errors in Browser

```bash
# Backend CORS should be configured for:
# - http://localhost:3000 (Frontend)
# - http://localhost:19000 (Expo)
# - http://localhost:8081 (Expo web)

# Check .env files for CORS_ORIGIN
grep CORS .env.local
```

### npm install Failures

```bash
# Clear npm cache and reinstall
npm cache clean --force

# Install with legacy peer deps
npm install --legacy-peer-deps

# Do for each service:
cd backend && npm install --legacy-peer-deps
cd ../client-service && npm install --legacy-peer-deps
cd ../frontend && npm install --legacy-peer-deps
```

---

## Full System Health Check Script

Create `health-check.sh` (Linux/macOS) or `health-check.bat` (Windows):

**Windows: health-check.bat**
```batch
@echo off
echo Checking PCS System Health...
echo.

echo [1/5] Checking Backend API...
curl -s http://localhost:3001/api/v1/health > nul && echo OK - Backend API running && goto :check2
echo FAILED - Backend API not responding
:check2

echo [2/5] Checking Client Service...
netstat -ano | findstr :9090 > nul && echo OK - Client Service listening && goto :check3
echo WARNING - Client Service port not found
:check3

echo [3/5] Checking Frontend...
curl -s http://localhost:3000 > nul && echo OK - Frontend running && goto :check4
echo FAILED - Frontend not responding
:check4

echo [4/5] Checking PostgreSQL...
psql -U pcs_user -h localhost -d pcs_dev -c "SELECT 1;" > nul 2>&1 && echo OK - PostgreSQL running && goto :check5
echo FAILED - PostgreSQL not responding
:check5

echo [5/5] Checking ports...
netstat -ano | findstr :3001 > nul && echo OK - Port 3001 in use
netstat -ano | findstr :9090 > nul && echo OK - Port 9090 in use
netstat -ano | findstr :3000 > nul && echo OK - Port 3000 in use

echo.
echo Health check complete!
pause
```

Run it:
```bash
health-check.bat
```

---

## Load Testing Quick Check

```bash
# Install ab (Apache Bench) if not already installed
# Windows: Download from Apache or use chocolatey
# choco install apache-bench

# Test backend endpoint performance
ab -n 100 -c 10 http://localhost:3001/api/v1/health

# Expected results:
# Requests per second:  100+ rps
# Time per request:     < 100ms (mean)
# Failed requests:      0
```

---

## Monitoring in Real-Time

### Watch Backend Logs
```bash
# Windows PowerShell
Get-Content backend.log -Wait

# Or in regular terminal
tail -f backend.log
```

### Monitor Memory Usage
```bash
# Windows Task Manager
# Ctrl+Shift+Esc and look for node.exe processes

# Or command line
tasklist | findstr node.exe

# Monitor specific process
wmic process where name="node.exe" get ProcessId,VirtualSize /format:list
```

### Monitor Network Activity
```bash
# Windows
netstat -an | findstr :3001

# Watch connections
Get-NetTCPConnection -LocalPort 3001 -State Established | Select LocalAddress, RemoteAddress
```

---

## Success Criteria

✅ **All services are healthy when:**
- Backend API responds to HTTP requests
- Client Service is listening on port 9090
- Frontend loads in browser
- Database connection works
- User registration succeeds
- API response times < 100ms
- No error messages in console

---

## Next Steps

Once all services are verified:
1. Create a test user account
2. Explore the API endpoints
3. Run the test suite
4. Check code in `src/` directories
5. Start developing!

---

For more information, see: LOCAL_DEVELOPMENT_SETUP.md
