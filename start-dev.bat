@echo off
REM PCS Local Development - Quick Start Script (Windows)
REM This script starts all three servers in sequence
REM You'll need to open separate terminal windows for each service

cls
echo.
echo ============================================
echo  PCS - Personal Cloud Storage
echo  Local Development Setup
echo ============================================
echo.
echo This script will start all services.
echo Please ensure PostgreSQL is running first!
echo.
pause

REM Change to project root
cd /d "c:\Users\Sahil Kumar\Desktop\MyProjects\PCS"

REM Check if dependencies are installed
echo.
echo Checking dependencies...
if not exist "backend\node_modules" (
    echo Installing backend dependencies...
    cd backend
    call npm install
    cd ..
)

if not exist "client-service\node_modules" (
    echo Installing client-service dependencies...
    cd client-service
    call npm install
    cd ..
)

if not exist "frontend\node_modules" (
    echo Installing frontend dependencies...
    cd frontend
    call npm install
    cd ..
)

echo.
echo ============================================
echo  Dependencies Ready
echo ============================================
echo.
echo Starting services...
echo.
echo IMPORTANT: This will open three new terminal windows
echo Please wait for them to appear...
echo.
pause

REM Start Backend API (Terminal 1)
echo Starting Backend API on port 3001...
start "PCS Backend API - Port 3001" cmd /k "cd /d c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\backend && npm run dev"

REM Wait for backend to start
timeout /t 3 /nobreak

REM Start Client Service (Terminal 2)
echo Starting Client Service on port 9090...
start "PCS Client Service - Port 9090" cmd /k "cd /d c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\client-service && npm run dev"

REM Wait for client service to start
timeout /t 3 /nobreak

REM Start Frontend (Terminal 3)
echo Starting Frontend on port 3000/8081...
start "PCS Frontend - Port 3000" cmd /k "cd /d c:\Users\Sahil Kumar\Desktop\MyProjects\PCS\frontend && npm run web"

REM Wait a bit and show status
timeout /t 3 /nobreak

cls
echo.
echo ============================================
echo  PCS Development Servers Started!
echo ============================================
echo.
echo Services Running:
echo   [OK] Backend API      - http://localhost:3001
echo   [OK] Client Service   - http://localhost:9090
echo   [OK] Frontend Web     - http://localhost:3000
echo.
echo Three terminal windows have been opened:
echo   1. Backend API        (npm run dev)
echo   2. Client Service     (npm run dev)
echo   3. Frontend           (npm run web)
echo.
echo To stop a service: Press Ctrl+C in its terminal window
echo To stop all:       Close all three terminal windows
echo.
echo Documentation: Check LOCAL_DEVELOPMENT_SETUP.md for more info
echo.
pause
