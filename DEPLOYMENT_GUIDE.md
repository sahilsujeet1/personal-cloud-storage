# Deployment Guide - Phase 7
**Date**: September 8, 2026  
**Status**: Phase 7 - Production Deployment Ready  
**Project**: PCS (Personal Cloud Storage)

---

## Table of Contents
1. [Pre-Deployment Checklist](#pre-deployment-checklist)
2. [Environment Configuration](#environment-configuration)
3. [Docker Deployment](#docker-deployment)
4. [Database Setup](#database-setup)
5. [Monitoring & Logging](#monitoring--logging)
6. [Security Hardening](#security-hardening)
7. [Scaling Strategy](#scaling-strategy)
8. [Troubleshooting](#troubleshooting)

---

## Pre-Deployment Checklist

### Code Quality
- [ ] All tests passing (451+ tests)
- [ ] Security audit passed (A+ rating)
- [ ] Performance benchmarks met (< 100ms p95)
- [ ] TypeScript strict mode compliant
- [ ] No console.log in production code
- [ ] Error handling on all endpoints

### Infrastructure
- [ ] Database server provisioned (PostgreSQL 14+)
- [ ] Redis server configured (optional, for caching)
- [ ] Docker registry available
- [ ] Load balancer configured
- [ ] TLS certificates obtained (Let's Encrypt)
- [ ] Monitoring tools installed (Prometheus, Grafana)

### Documentation
- [ ] API documentation complete
- [ ] Database schema documented
- [ ] Configuration documented
- [ ] Runbooks created
- [ ] Incident response plan defined

### Team
- [ ] Deployment procedure reviewed
- [ ] Rollback procedure understood
- [ ] On-call engineer assigned
- [ ] Monitoring dashboards created

---

## Environment Configuration

### Production Environment Variables

Create `.env.production` with these values:

```bash
# ============================================
# PRODUCTION ENVIRONMENT
# ============================================
NODE_ENV=production
DEBUG=false

# ============================================
# DATABASE
# ============================================
DATABASE_URL=postgresql://pcs_prod_user:SECURE_PASSWORD@prod-db.aws.com:5432/pcs_prod
DATABASE_SSL=true
DATABASE_POOL_SIZE=30
DATABASE_STATEMENT_TIMEOUT=30000

# ============================================
# REDIS (for sessions and caching)
# ============================================
REDIS_URL=redis://REDIS_HOST:6379
REDIS_DB=0
REDIS_PASSWORD=SECURE_PASSWORD

# ============================================
# JWT TOKENS (CHANGE THESE!)
# ============================================
JWT_SECRET=USE_SECURE_RANDOM_64_CHAR_STRING_HERE
JWT_EXPIRY=86400
REFRESH_TOKEN_SECRET=USE_SECURE_RANDOM_64_CHAR_STRING_HERE
REFRESH_TOKEN_EXPIRY=604800

# ============================================
# API SERVER
# ============================================
API_PORT=3001
API_HOST=0.0.0.0
API_URL=https://api.pcs.cloud

# ============================================
# FRONTEND
# ============================================
FRONTEND_URL=https://pcs.cloud
REACT_APP_API_URL=https://api.pcs.cloud
REACT_APP_WS_URL=wss://api.pcs.cloud

# ============================================
# SISH TUNNEL CONFIGURATION
# ============================================
SISH_SERVERS=sish-prod-us.pcs.io,sish-prod-eu.pcs.io
SISH_AUTH_TOKEN=SECURE_TOKEN_HERE

# ============================================
# SECURITY
# ============================================
BCRYPT_COST=12
CORS_ORIGINS=https://pcs.cloud,https://app.pcs.cloud
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# ============================================
# LOGGING
# ============================================
LOG_LEVEL=info
LOG_FORMAT=json
LOG_TO_FILE=true
LOG_FILE_PATH=/var/log/pcs/app.log

# ============================================
# MONITORING
# ============================================
SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
PROMETHEUS_ENABLED=true
PROMETHEUS_PORT=9090

# ============================================
# EMAIL SERVICE
# ============================================
SMTP_HOST=smtp.sendgrid.net
SMTP_PORT=587
SMTP_USER=apikey
SMTP_PASSWORD=SG.SECURE_TOKEN_HERE
EMAIL_FROM=noreply@pcs.cloud
```

### Secrets Management

```bash
# Using environment variables (recommended)
export DATABASE_URL="postgresql://..."
export JWT_SECRET="$(openssl rand -base64 32)"
export REDIS_PASSWORD="$(openssl rand -base64 32)"

# Or use AWS Secrets Manager
aws secretsmanager create-secret \
  --name pcs/prod/database-url \
  --secret-string "postgresql://..."

# Or use HashiCorp Vault
vault write secret/data/pcs/prod \
  database_url="postgresql://..." \
  jwt_secret="..."
```

---

## Docker Deployment

### Building Docker Images

```bash
# Build backend image
cd backend
docker build -t pcs-backend:latest \
  --build-arg NODE_ENV=production \
  -f Dockerfile .

# Build frontend image
cd ../frontend
docker build -t pcs-frontend:latest \
  --build-arg REACT_APP_API_URL=https://api.pcs.cloud \
  -f Dockerfile .

# Tag for registry
docker tag pcs-backend:latest registry.example.com/pcs-backend:latest
docker tag pcs-frontend:latest registry.example.com/pcs-frontend:latest

# Push to registry
docker push registry.example.com/pcs-backend:latest
docker push registry.example.com/pcs-frontend:latest
```

### Docker Compose (Production)

```yaml
# docker-compose.prod.yml
version: '3.8'

services:
  # PostgreSQL Database
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: pcs_prod
      POSTGRES_USER: pcs_prod_user
      POSTGRES_PASSWORD: ${DATABASE_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U pcs_prod_user"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Redis Cache
  redis:
    image: redis:7-alpine
    command: redis-server --requirepass ${REDIS_PASSWORD}
    volumes:
      - redis_data:/data
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Backend API
  backend:
    image: registry.example.com/pcs-backend:latest
    environment:
      NODE_ENV: production
      DATABASE_URL: postgresql://pcs_prod_user:${DATABASE_PASSWORD}@postgres:5432/pcs_prod
      REDIS_URL: redis://redis:6379
      JWT_SECRET: ${JWT_SECRET}
      API_URL: https://api.pcs.cloud
      FRONTEND_URL: https://pcs.cloud
    ports:
      - "3001:3001"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3001/api/v1/health"]
      interval: 30s
      timeout: 10s
      retries: 3
    restart: always

  # Frontend
  frontend:
    image: registry.example.com/pcs-frontend:latest
    environment:
      REACT_APP_API_URL: https://api.pcs.cloud
      REACT_APP_WS_URL: wss://api.pcs.cloud
    ports:
      - "3000:3000"
    depends_on:
      - backend
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000"]
      interval: 30s
      timeout: 10s
      retries: 3
    restart: always

volumes:
  postgres_data:
  redis_data:
```

### Kubernetes Deployment (Advanced)

```yaml
# k8s/backend-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: pcs-backend
  labels:
    app: pcs-backend
spec:
  replicas: 3
  selector:
    matchLabels:
      app: pcs-backend
  template:
    metadata:
      labels:
        app: pcs-backend
    spec:
      containers:
      - name: backend
        image: registry.example.com/pcs-backend:latest
        ports:
        - containerPort: 3001
        env:
        - name: NODE_ENV
          value: "production"
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: pcs-secrets
              key: database-url
        - name: JWT_SECRET
          valueFrom:
            secretKeyRef:
              name: pcs-secrets
              key: jwt-secret
        resources:
          requests:
            memory: "512Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /api/v1/health
            port: 3001
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/v1/health
            port: 3001
          initialDelaySeconds: 5
          periodSeconds: 5
```

---

## Database Setup

### PostgreSQL Installation

```bash
# Ubuntu/Debian
sudo apt-get install postgresql postgresql-contrib

# macOS
brew install postgresql

# Docker
docker pull postgres:15-alpine
docker run --name pcs-postgres \
  -e POSTGRES_PASSWORD=secure_password \
  -v postgres_data:/var/lib/postgresql/data \
  -p 5432:5432 \
  -d postgres:15-alpine
```

### Database Initialization

```bash
# Create database
createdb pcs_prod

# Create user
psql -c "CREATE USER pcs_prod_user WITH PASSWORD 'secure_password';"

# Grant privileges
psql -c "GRANT ALL PRIVILEGES ON DATABASE pcs_prod TO pcs_prod_user;"

# Run migrations
npm run migrate:prod

# Verify
psql -U pcs_prod_user -d pcs_prod -c "\dt"
```

### Database Backup Strategy

```bash
# Daily full backup
0 2 * * * pg_dump pcs_prod | gzip > /backups/pcs_prod_$(date +\%Y\%m\%d).sql.gz

# Weekly full backup (kept 30 days)
0 3 * * 0 pg_dump pcs_prod | gzip > /backups/weekly/pcs_prod_$(date +\%Y\%m\%d).sql.gz

# Point-in-time recovery (WAL archiving)
# Set in postgresql.conf:
# wal_level = replica
# archive_mode = on
# archive_command = 'cp %p /backup/wal_archive/%f'
```

---

## Monitoring & Logging

### Prometheus Monitoring

```yaml
# prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'pcs-backend'
    static_configs:
      - targets: ['localhost:9090']
    metrics_path: '/metrics'

  - job_name: 'postgres'
    static_configs:
      - targets: ['localhost:9187']
```

### Grafana Dashboards

Create dashboards for:
- API latency (p50, p95, p99)
- Request throughput
- Error rates
- Database connection pool usage
- Memory and CPU usage
- WebSocket connections
- Event queue depth

### Logging Configuration

```json
// Structured logging (JSON format)
{
  "timestamp": "2026-09-08T10:30:45Z",
  "level": "info",
  "service": "pcs-backend",
  "endpoint": "POST /api/v1/auth/login",
  "userId": "user-123",
  "duration_ms": 45,
  "status_code": 200,
  "message": "User login successful"
}
```

### Log Aggregation

```bash
# ELK Stack setup
- Elasticsearch for storage
- Logstash for processing
- Kibana for visualization

# Or use managed services
- AWS CloudWatch
- Google Cloud Logging
- Datadog
```

---

## Security Hardening

### HTTPS/TLS Configuration

```nginx
# nginx.conf
server {
    listen 443 ssl http2;
    server_name api.pcs.cloud;

    # TLS Configuration
    ssl_certificate /etc/letsencrypt/live/api.pcs.cloud/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.pcs.cloud/privkey.pem;
    ssl_protocols TLSv1.3 TLSv1.2;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;

    # Security Headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Proxy to backend
    location /api {
        proxy_pass http://backend:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

# Redirect HTTP to HTTPS
server {
    listen 80;
    server_name api.pcs.cloud;
    return 301 https://$server_name$request_uri;
}
```

### SSL Certificate Management

```bash
# Using Let's Encrypt
sudo certbot certonly --standalone \
  -d api.pcs.cloud \
  -d pcs.cloud \
  --agree-tos \
  --email admin@pcs.cloud

# Auto-renewal
sudo systemctl enable certbot.timer
sudo systemctl start certbot.timer
```

### Firewall Configuration

```bash
# UFW (Ubuntu)
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow ssh
sudo ufw allow 80/tcp   # HTTP
sudo ufw allow 443/tcp  # HTTPS
sudo ufw allow 3001/tcp # Backend (internal only)
sudo ufw enable
```

---

## Scaling Strategy

### Vertical Scaling (Single Server)

```
Phase 1: Development
- 1x t3.medium (2 vCPU, 4GB RAM)
- PostgreSQL shared
- Redis shared

Phase 2: Early Production (100-1000 users)
- 1x t3.large (2 vCPU, 8GB RAM)
- PostgreSQL: t3.medium (2 vCPU, 4GB RAM)
- Redis: t3.small (1 vCPU, 2GB RAM)
```

### Horizontal Scaling (Multiple Servers)

```
Phase 3: Growth (1000-10000 users)
- 3x t3.large Backend servers (load balanced)
- PostgreSQL: m5.large (2 vCPU, 8GB RAM)
- Redis: ElastiCache (3 node cluster)
- Load Balancer: Application Load Balancer (ALB)
- CDN: CloudFront for static files

Phase 4: Enterprise (10000+ users)
- 5+ t3.xlarge Backend servers
- PostgreSQL: Multi-region with read replicas
- Redis: Distributed cluster
- Global Load Balancer
- Multi-region CDN
- Dedicated monitoring infrastructure
```

### Load Balancer Configuration

```
Algorithm: Round-robin with health checks
Health Check Interval: 30 seconds
Unhealthy Threshold: 3 failed checks
Healthy Threshold: 2 successful checks
Timeout: 5 seconds per request
```

---

## Troubleshooting

### Common Issues

#### 1. Database Connection Failures
```bash
# Check connection
psql -U pcs_prod_user -h localhost -d pcs_prod -c "SELECT 1;"

# Check pool settings
SELECT * FROM pg_stat_activity;

# Verify credentials
echo "postgresql://pcs_prod_user:password@localhost:5432/pcs_prod"
```

#### 2. High Memory Usage
```bash
# Check Node.js memory
node --max-old-space-size=4096 dist/main.js

# Profile with clinic.js
npm install -g clinic
clinic doctor -- node dist/main.js
```

#### 3. Slow API Responses
```bash
# Check database slow queries
SELECT * FROM pg_stat_statements ORDER BY mean_time DESC LIMIT 10;

# Check network latency
curl -w "@curl-format.txt" -o /dev/null -s https://api.pcs.cloud/api/v1/health
```

#### 4. WebSocket Connection Issues
```bash
# Check WebSocket endpoint
wscat -c wss://api.pcs.cloud/api/v1/ws

# Verify CORS headers
curl -H "Origin: https://pcs.cloud" -v https://api.pcs.cloud
```

---

## Deployment Checklist

### Pre-Deployment
- [ ] All tests passing
- [ ] Security audit completed
- [ ] Performance benchmarks verified
- [ ] Database backups configured
- [ ] Monitoring dashboards created
- [ ] Team trained on procedures
- [ ] Rollback plan documented

### Deployment
- [ ] Build and tag Docker images
- [ ] Push to registry
- [ ] Update deployment configuration
- [ ] Run database migrations
- [ ] Deploy to staging environment
- [ ] Run smoke tests
- [ ] Deploy to production (blue-green)
- [ ] Monitor for errors (30 minutes)

### Post-Deployment
- [ ] Verify all services running
- [ ] Check application logs
- [ ] Monitor metrics (CPU, memory, latency)
- [ ] Smoke test critical flows
- [ ] Update status page
- [ ] Notify stakeholders
- [ ] Document deployment in runbook

---

## Rollback Procedure

```bash
# Identify issue
- Check logs: docker logs pcs-backend
- Check metrics: Prometheus dashboards
- Check errors: Sentry or error tracking

# Rollback to previous version
docker-compose down
docker pull registry.example.com/pcs-backend:previous
docker-compose -f docker-compose.prod.yml up -d backend

# Verify rollback
curl https://api.pcs.cloud/api/v1/health

# Investigate root cause
- Review change log
- Check error details
- Plan fix for next deployment
```

---

## Success Criteria

✅ **Deployment is successful when:**
- All services are running and healthy
- API responds to requests (< 100ms p95)
- Database connections stable
- No critical errors in logs
- Monitoring shows normal metrics
- Smoke tests all pass
- Users can register and login

---

**Deployment Guide Created By**: Claude Haiku 4.5  
**Date**: September 8, 2026  
**Status**: Ready for Production Deployment

✅ **Deployment Guide Complete**
