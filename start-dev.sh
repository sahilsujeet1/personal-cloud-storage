#!/bin/bash
# PCS Local Development - Quick Start Script (macOS/Linux)
# This script starts all three servers

set -e

PROJECT_ROOT="c:\Users\Sahil Kumar\Desktop\MyProjects\PCS"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo ""
echo "============================================"
echo "  PCS - Personal Cloud Storage"
echo "  Local Development Setup"
echo "============================================"
echo ""

# Check for Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed${NC}"
    echo "Please install Node.js from https://nodejs.org/"
    exit 1
fi

echo -e "${BLUE}Node.js version:${NC} $(node --version)"
echo -e "${BLUE}npm version:${NC} $(npm --version)"
echo ""

# Check for PostgreSQL
if ! command -v psql &> /dev/null; then
    echo -e "${YELLOW}Warning: PostgreSQL is not in PATH${NC}"
    echo "Make sure PostgreSQL is running before starting services"
    echo ""
fi

# Navigate to project root
cd "$PROJECT_ROOT" || exit 1

# Check and install dependencies
echo "Checking dependencies..."
echo ""

if [ ! -d "backend/node_modules" ]; then
    echo -e "${BLUE}Installing backend dependencies...${NC}"
    cd backend
    npm install
    cd ..
    echo -e "${GREEN}✓ Backend dependencies installed${NC}"
    echo ""
fi

if [ ! -d "client-service/node_modules" ]; then
    echo -e "${BLUE}Installing client-service dependencies...${NC}"
    cd client-service
    npm install
    cd ..
    echo -e "${GREEN}✓ Client-service dependencies installed${NC}"
    echo ""
fi

if [ ! -d "frontend/node_modules" ]; then
    echo -e "${BLUE}Installing frontend dependencies...${NC}"
    cd frontend
    npm install
    cd ..
    echo -e "${GREEN}✓ Frontend dependencies installed${NC}"
    echo ""
fi

echo "============================================"
echo -e "${GREEN} Dependencies Ready${NC}"
echo "============================================"
echo ""
echo "Starting services in background..."
echo ""

# Function to start a service with proper cleanup on exit
start_service() {
    local service_name=$1
    local service_dir=$2
    local service_cmd=$3
    local service_port=$4

    echo -e "${BLUE}Starting ${service_name}...${NC}"
    (
        cd "$PROJECT_ROOT/$service_dir"
        eval "$service_cmd" &
        SERVICE_PID=$!
        echo "$SERVICE_PID" > ".service.pid"
        wait $SERVICE_PID
    ) &

    sleep 2
    echo -e "${GREEN}✓ ${service_name} started (PID: $!)${NC}"
}

# Start all services
start_service "Backend API" "backend" "npm run dev" "3001"
start_service "Client Service" "client-service" "npm run dev" "9090"
start_service "Frontend" "frontend" "npm run web" "3000"

echo ""
echo "============================================"
echo -e "${GREEN} All Services Started!${NC}"
echo "============================================"
echo ""
echo "Services Running:"
echo -e "  ${GREEN}✓${NC} Backend API      - http://localhost:3001"
echo -e "  ${GREEN}✓${NC} Client Service   - http://localhost:9090"
echo -e "  ${GREEN}✓${NC} Frontend Web     - http://localhost:3000"
echo ""
echo "Services are running in background."
echo ""
echo "To view logs:"
echo "  tail -f backend/.service.log"
echo "  tail -f client-service/.service.log"
echo "  tail -f frontend/.service.log"
echo ""
echo "To stop all services:"
echo "  kill \$(lsof -t -i :3001) \$(lsof -t -i :9090) \$(lsof -t -i :3000)"
echo ""
echo "Or individually:"
echo "  kill \$(cat backend/.service.pid)"
echo "  kill \$(cat client-service/.service.pid)"
echo "  kill \$(cat frontend/.service.pid)"
echo ""
echo "Documentation: Check LOCAL_DEVELOPMENT_SETUP.md for more info"
echo ""

# Keep the script running
wait
