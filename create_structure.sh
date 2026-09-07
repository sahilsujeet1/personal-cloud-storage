#!/bin/bash

# Create main project directories
mkdir -p backend/src/{modules,database,config,middleware,utils,types}
mkdir -p backend/tests/{unit,integration,e2e}
mkdir -p backend/migrations
mkdir -p backend/docs

mkdir -p frontend/src/{screens,components,services,redux,utils,types,__tests__}
mkdir -p frontend/docs

mkdir -p client-service/src/{services,utils,types,config}
mkdir -p client-service/tests
mkdir -p client-service/docs

mkdir -p infrastructure/{docker,kubernetes,scripts}
mkdir -p infrastructure/monitoring

mkdir -p docs/{architecture,api-specs,guides}
mkdir -p .github/workflows
mkdir -p .claude

# Create .gitignore
cat > .gitignore << 'GITIGNORE'
# Dependencies
node_modules/
venv/
.venv/
__pycache__/
*.egg-info/

# Environment variables
.env
.env.local
.env.*.local

# IDE and editor files
.vscode/
.idea/
*.swp
*.swo
*~
.DS_Store
*.sublime-project
*.sublime-workspace

# Build outputs
dist/
build/
out/
.next/
.expo/

# Testing
coverage/
*.lcov
.nyc_output/

# Logs
logs/
*.log
npm-debug.log*
yarn-debug.log*

# OS files
Thumbs.db
.DS_Store

# Database
*.db
*.sqlite
*.sqlite3
postgres_data/

# Temporary files
tmp/
temp/
*.tmp

# Docker volumes
volumes/

# Client service
client-service/bin/
client-service/obj/
GITIGNORE

echo "Directory structure created successfully"
