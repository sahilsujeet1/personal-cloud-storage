#!/bin/bash

# PCS Development Startup Script

set -e

echo "🚀 Starting PCS Development Environment..."
echo ""

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker first."
    exit 1
fi

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

echo "✅ Docker and Docker Compose found"
echo ""

# Start PostgreSQL and Redis
echo "📦 Starting PostgreSQL and Redis..."
docker-compose -f docker-compose.dev.yml up -d postgres redis

# Wait for services to be healthy
echo "⏳ Waiting for services to be healthy..."
sleep 10

# Check PostgreSQL
echo "🔍 Checking PostgreSQL..."
docker-compose -f docker-compose.dev.yml exec -T postgres pg_isready -U pcs_user -d pcs_dev || {
    echo "❌ PostgreSQL failed to start"
    exit 1
}
echo "✅ PostgreSQL is ready"

# Check Redis
echo "🔍 Checking Redis..."
docker-compose -f docker-compose.dev.yml exec -T redis redis-cli ping || {
    echo "❌ Redis failed to start"
    exit 1
}
echo "✅ Redis is ready"

echo ""
echo "✅ All services are running!"
echo ""
echo "Available services:"
echo "  - PostgreSQL: localhost:5432"
echo "  - Redis: localhost:6379"
echo "  - Backend: http://localhost:3001"
echo ""
echo "Start backend with: npm run dev:backend"
echo "Run tests with: npm test"
echo ""
echo "To stop services: docker-compose -f docker-compose.dev.yml down"
