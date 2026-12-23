# Local Development Setup - Run All Servers

**Status**: Complete project ready to run locally  
**Date**: September 8, 2026  
**Tested Configuration**: Windows 11 + Node.js v20+

---

## Prerequisites

### Required Software
- **Node.js v20+** - [Download](https://nodejs.org/)
- **npm v10+** - Comes with Node.js
- **PostgreSQL 14+** - [Download](https://www.postgresql.org/download/)
- **Redis (Optional)** - For caching and sessions

### Verify Installation
```bash
# Check Node.js version
node --version  # Should be v20.x.x

# Check npm version
npm --version   # Should be v10.x.x or higher

# Check PostgreSQL (if installed)
psql --version
```

---

## Quick Start (TL;DR)

### 1. Setup Database
```bash
# Create PostgreSQL user and database
psql -U postgres -c "CREATE USER pcs_user WITH PASSWORD 'pcs_password';"
psql -U postgres -c "CREATE DATABASE pcs_dev OWNER pcs_user;"
```

### 2. Install Dependencies
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS

# Install root dependencies
npm install

# Install backend dependencies
cd backend && npm install && cd ..

# Install client-service dependencies
cd client-service && npm install && cd ..

# Install frontend dependencies
cd frontend && npm install && cd ..
```

### 3. Start All Servers (In Separate Terminals)

**Terminal 1 - Backend API (Port 3001)**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\backend
npm run dev
```

**Terminal 2 - Client Service (Port 9090)**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\client-service
npm run dev
```

**Terminal 3 - Frontend (Port 19000/8081)**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\frontend
npm start
```

### 4. Access the Application
- **Backend API**: http://localhost:3001
- **Backend Docs**: http://localhost:3001/api/v1/docs (if available)
- **Frontend**: http://localhost:3000 (web) or Expo Go app
- **Client Service**: http://localhost:9090

---

## Detailed Setup Instructions

### Step 1: PostgreSQL Setup

#### Windows - Using PostgreSQL Installer
```bash
# After installing PostgreSQL with pgAdmin

# Open pgAdmin (comes with installation)
# Or use command line:
psql -U postgres

# Inside psql:
CREATE USER pcs_user WITH PASSWORD 'pcs_password';
CREATE DATABASE pcs_dev OWNER pcs_user;
GRANT ALL PRIVILEGES ON DATABASE pcs_dev TO pcs_user;

# Verify
\l  # List databases
\du # List users
```

#### Windows - Using WSL2 (Recommended)
```bash
# Install PostgreSQL in WSL2
wsl
sudo apt-get update
sudo apt-get install postgresql postgresql-contrib
sudo service postgresql start

# Create user and database
sudo -u postgres psql
CREATE USER pcs_user WITH PASSWORD 'pcs_password';
CREATE DATABASE pcs_dev OWNER pcs_user;
GRANT ALL PRIVILEGES ON DATABASE pcs_dev TO pcs_user;
```

#### Verify Connection
```bash
# Test connection from Windows
psql -U pcs_user -h localhost -d pcs_dev -c "SELECT 1;"

# Should show:
# ?column?
# ----------
#        1
```

### Step 2: Environment Configuration

Your `.env.local` is already configured for local development:
```bash
NODE_ENV=development
PORT=3001
DATABASE_URL=postgresql://pcs_user:pcs_password@localhost:5432/pcs_dev
REDIS_URL=redis://localhost:6379
JWT_SECRET=dev-secret-key-change-in-production
```

If you need to customize, create `.env` files in each service:

**backend/.env**
```bash
NODE_ENV=development
PORT=3001
DATABASE_URL=postgresql://pcs_user:pcs_password@localhost:5432/pcs_dev
REDIS_URL=redis://localhost:6379
JWT_SECRET=dev-secret-key-change-in-production
BCRYPT_COST=12
CORS_ORIGIN=http://localhost:3000,http://localhost:19000,http://localhost:8081
```

**frontend/.env**
```bash
REACT_APP_API_URL=http://localhost:3001
REACT_APP_WS_URL=ws://localhost:3001
```

**client-service/.env**
```bash
NODE_ENV=development
SISH_SERVER_URL=http://localhost:3000
CLIENT_PORT=9090
CLIENT_HOST=localhost
```

### Step 3: Install Dependencies

```bash
# From project root: c:\Users\Sahil Kumar\Desktop\MyProjects\PCS

# Install root workspace dependencies
npm install

# Install backend dependencies
cd backend
npm install
cd ..

# Install client-service dependencies
cd client-service
npm install
cd ..

# Install frontend dependencies
cd frontend
npm install
cd ..

# Go back to root
cd ..
```

### Step 4: Start Each Service

#### Backend API Server

```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\backend

# Development mode (with hot reload)
npm run dev

# Or build and run
npm run build
npm start
```

**Expected Output:**
```
🚀 Backend API running on http://localhost:3001 (development)
📍 CORS Origin: http://localhost:3000
[NestJS] 9/8/2026, 10:30:45 AM     LOG [NestFactory] Starting Nest application...
```

#### Client Service Server

```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\client-service

# Development mode (with hot reload)
npm run dev

# Or build and run
npm run build
npm start
```

**Expected Output:**
```
Client Service running on port 9090
FileSystemMonitor initialized
EventQueue ready
TunnelClient configured
```

#### Frontend Application

```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\frontend

# Start Expo development server
npm start

# Or run directly in browser
npm run web
```

**Expected Output:**
```
› Metro Bundler ready...
› Expo Go App
› Press 'w' to open web
› Press 'a' to open Android
› Press 'i' to open iOS
```

Then:
- Press **'w'** to open in browser (http://localhost:3000)
- Or scan QR code with **Expo Go** app on phone

---

## Running All Servers Together

### Option 1: Multiple Terminal Windows (Recommended for Development)

Open 4 terminal windows/tabs:

**Window 1 - Backend**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\backend
npm run dev
```

**Window 2 - Client Service**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\client-service
npm run dev
```

**Window 3 - Frontend Web**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\frontend
npm run web
```

**Window 4 - Monitoring/Testing**
```bash
cd c:\Users\Sahil Kumar\Desktop\MyProjects\PCS
npm test  # Run tests
```

### Option 2: Using npm Workspace Scripts

```bash
# From project root
npm run dev:all  # If script is configured in root package.json
```

If not available, add to root `package.json`:
```json
{
  "scripts": {
    "dev:backend": "cd backend && npm run dev",
    "dev:client": "cd client-service && npm run dev",
    "dev:frontend": "cd frontend && npm run web",
    "dev:all": "concurrently \"npm run dev:backend\" \"npm run dev:client\" \"npm run dev:frontend\""
  },
  "devDependencies": {
    "concurrently": "^8.2.0"
  }
}
```

Then install and run:
```bash
npm install --save-dev concurrently
npm run dev:all
```

### Option 3: Using tmux (macOS/Linux)

```bash
# Not recommended for Windows, but if using WSL:
tmux new-session -d -s pcs-dev
tmux new-window -t pcs-dev -n backend
tmux new-window -t pcs-dev -n client
tmux new-window -t pcs-dev -n frontend

tmux send-keys -t pcs-dev:backend "cd backend && npm run dev" Enter
tmux send-keys -t pcs-dev:client "cd client-service && npm run dev" Enter
tmux send-keys -t pcs-dev:frontend "cd frontend && npm run web" Enter

# To view all panes:
tmux attach -t pcs-dev
```

---

## Troubleshooting

### Issue: "Cannot find module" errors

**Solution:**
```bash
# Clear node_modules and reinstall
rm -rf backend/node_modules client-service/node_modules frontend/node_modules
npm install
cd backend && npm install && cd ..
cd client-service && npm install && cd ..
cd frontend && npm install && cd ..
```

### Issue: PostgreSQL Connection Refused

**Solution:**
```bash
# Check if PostgreSQL is running
# Windows: Check Services app
# WSL: sudo service postgresql status
# macOS: brew services list

# Test connection manually
psql -U pcs_user -h localhost -d pcs_dev -c "SELECT 1;"

# If using WSL, ensure connection string is correct:
# For WSL PostgreSQL from Windows:
DATABASE_URL=postgresql://pcs_user:pcs_password@localhost:5432/pcs_dev
```

### Issue: Port 3001 Already in Use

**Solution:**
```bash
# Find process using port 3001 (Windows)
netstat -ano | findstr :3001

# Kill the process (replace PID with actual ID)
taskkill /PID <PID> /F

# Or use different port:
PORT=3002 npm run dev
```

### Issue: npm ERR! code ERESOLVE

**Solution:**
```bash
# Use legacy dependency resolution
npm install --legacy-peer-deps

# Do this for each service:
cd backend && npm install --legacy-peer-deps
cd ../client-service && npm install --legacy-peer-deps
cd ../frontend && npm install --legacy-peer-deps
```

### Issue: Expo/Frontend won't start

**Solution:**
```bash
# Clear Expo cache
npm run web -- --clear

# Or fully reset
expo prebuild --clean
npm run web
```

### Issue: "ts-node not found"

**Solution:**
```bash
# Install ts-node globally
npm install -g ts-node typescript

# Or install in each service
npm install --save-dev ts-node typescript
```

---

## Testing During Development

### Run All Tests
```bash
# From root directory
npm test

# Or individually:
cd backend && npm test
cd ../client-service && npm test
cd ../frontend && npm test
```

### Run Tests in Watch Mode
```bash
# Backend
cd backend && npm run test:watch

# Client Service
cd client-service && npm run test:watch

# Frontend
cd frontend && npm run test:watch
```

### Run E2E Tests (Client Service)
```bash
cd client-service
npm test -- e2e.spec.ts
```

---

## Development Workflow

### 1. Edit Code
- Backend: `backend/src/`
- Frontend: `frontend/src/`
- Client Service: `client-service/src/`

### 2. Hot Reload (Automatic)
- Files are watched and automatically reloaded
- Backend: ts-node watches TypeScript files
- Frontend: Expo hot reload

### 3. Run Tests
```bash
# Watch mode for active development
cd backend && npm run test:watch
```

### 4. Check Types
```bash
# TypeScript type checking
cd backend && npm run type-check
cd client-service && npm run type-check
cd frontend && npm run type-check
```

### 5. Linting
```bash
# Check for style issues
cd backend && npm run lint

# Fix automatically
cd backend && npm run lint:fix
```

---

## API Testing

### Using cURL

```bash
# Register user
curl -X POST http://localhost:3001/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePass123!",
    "username": "testuser"
  }'

# Login
curl -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePass123!"
  }'
```

### Using Postman

1. **Import Collection**
   - Open Postman
   - File → Import
   - Import from URL or file

2. **Set Environment Variables**
   - BASE_URL=http://localhost:3001
   - TOKEN=<your jwt token>

3. **Test Endpoints**
   - POST /api/v1/auth/register
   - POST /api/v1/auth/login
   - GET /api/v1/auth/me (with Authorization header)

---

## Performance Monitoring

### Check API Response Time
```bash
# Using curl with timing
curl -w "Response time: %{time_total}s\n" http://localhost:3001/api/v1/health

# Expected: < 100ms
```

### Monitor Memory Usage (Node.js)
```bash
# Add to backend dev command:
node --max-old-space-size=4096 dist/main.js

# Watch memory in real-time:
npm install -g clinic
clinic doctor -- npm run dev
```

### Database Performance
```bash
# Connect to database
psql -U pcs_user -d pcs_dev

# Check slow queries
SELECT * FROM pg_stat_statements ORDER BY mean_time DESC LIMIT 10;
```

---

## Stopping All Servers

```bash
# In each terminal window, press:
Ctrl+C

# Or kill all node processes (Windows):
taskkill /F /IM node.exe

# Or kill specific ports:
netstat -ano | findstr :3001  # Find PID
taskkill /PID <PID> /F
```

---

## Summary

| Service | Port | Command | Status Check |
|---------|------|---------|--------------|
| **Backend API** | 3001 | `cd backend && npm run dev` | curl http://localhost:3001/api/v1/health |
| **Client Service** | 9090 | `cd client-service && npm run dev` | curl http://localhost:9090/health |
| **Frontend Web** | 3000/8081 | `cd frontend && npm run web` | http://localhost:3000 |
| **PostgreSQL** | 5432 | `psql` or db client | psql -U pcs_user -d pcs_dev -c "SELECT 1;" |

---

## Next Steps

1. ✅ Install dependencies (done if you followed above)
2. ✅ Setup PostgreSQL (done if you followed above)
3. ✅ Start all servers (see above)
4. ✅ Test endpoints (see testing section)
5. ✅ Read code in `src/` directories
6. ✅ Run tests to understand features
7. ✅ Make changes and see hot reload

---

**Ready to develop!** Start the servers and begin working. 🚀

For issues or questions, check the troubleshooting section above.
