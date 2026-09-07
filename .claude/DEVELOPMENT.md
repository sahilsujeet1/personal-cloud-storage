# DEVELOPMENT.md: Development Workflow & Coding Standards

Complete guide for developing PCS following Test-Driven Development (TDD) and maintaining high code quality.

## 📋 Table of Contents

1. [Getting Started](#getting-started)
2. [TDD Workflow](#tdd-workflow)
3. [Code Style & Conventions](#code-style--conventions)
4. [Git Workflow](#git-workflow)
5. [Testing Guide](#testing-guide)
6. [API Design](#api-design)
7. [Database Guidelines](#database-guidelines)
8. [Security Checklist](#security-checklist)
9. [Performance Guidelines](#performance-guidelines)
10. [Troubleshooting](#troubleshooting)

---

## Getting Started

### Prerequisites

```bash
# Node.js 20+
node --version  # v20.0.0+

# PostgreSQL 14+
psql --version

# Redis 7+
redis-cli --version

# Git
git --version
```

### Initial Setup

```bash
# 1. Clone or navigate to project
cd PCS

# 2. Install dependencies
npm run install:all
# or manually:
cd backend && npm install
cd ../frontend && npm install
cd ../client-service && npm install

# 3. Setup environment files
cp .env.example .env
cp .env.example backend/.env
cp .env.example frontend/.env
cp .env.example client-service/.env

# 4. Start Docker services (PostgreSQL, Redis)
docker-compose -f infrastructure/docker-compose.dev.yml up -d

# 5. Run database migrations
npm run migrate

# 6. Start development servers
npm run dev
```

### Verify Setup

```bash
# Check all services running
npm run health-check

# Run tests (should pass)
npm run test:unit

# Start dev environment
npm run dev

# Frontend should be at http://localhost:3000
# Backend API at http://localhost:3001
# Client service at localhost:9090
```

---

## TDD Workflow

**Golden Rule**: Tests first, implementation second, refactoring third.

### The TDD Cycle (Red-Green-Refactor)

```
1. RED: Write failing test
   ↓
2. GREEN: Write minimal code to pass test
   ↓
3. REFACTOR: Improve code while keeping tests green
   ↓
4. COMMIT: Commit with tests passing
```

### Step-by-Step Example: Implementing User Registration

#### 1. Read the Spec (SPECS.md)

Read `AuthService.register()` specification in [SPECS.md](SPECS.md):

```
it('should create new user with valid email and password', () => {
  // GIVEN: email="user@example.com", password="SecurePass123!"
  // WHEN: register(email, password, username) called
  // THEN: 
  //   - User created in database
  //   - Password hashed with bcrypt (cost 12)
  //   - Return { userId: UUID, email, username }
```

#### 2. Write Failing Test (RED phase)

Create `backend/tests/unit/auth.service.spec.ts`:

```typescript
import { AuthService } from '../../src/modules/auth/auth.service';
import { Database } from '../../src/database';

describe('AuthService', () => {
  let authService: AuthService;
  let db: Database;

  beforeEach(async () => {
    db = await Database.testInstance();
    authService = new AuthService(db);
  });

  afterEach(async () => {
    await db.cleanup();
  });

  describe('register()', () => {
    it('should create new user with valid email and password', async () => {
      // GIVEN
      const registerData = {
        email: 'user@example.com',
        password: 'SecurePass123!',
        username: 'john_doe',
      };

      // WHEN
      const result = await authService.register(registerData);

      // THEN
      expect(result).toBeDefined();
      expect(result.userId).toBeDefined();
      expect(result.email).toBe('user@example.com');
      expect(result.username).toBe('john_doe');
      expect(result.password).toBeUndefined(); // NO plaintext!

      // Verify in database
      const userInDb = await db.query('SELECT * FROM users WHERE email = ?', [
        'user@example.com',
      ]);
      expect(userInDb).toBeDefined();
      expect(userInDb.password_hash).toBeDefined();
      expect(userInDb.password_hash).not.toBe('SecurePass123!'); // Hashed!
    });

    it('should reject duplicate emails', async () => {
      // Create first user
      await authService.register({
        email: 'duplicate@example.com',
        password: 'Password123!',
        username: 'user1',
      });

      // Try to create second with same email
      expect(async () => {
        await authService.register({
          email: 'duplicate@example.com',
          password: 'Password123!',
          username: 'user2',
        });
      }).rejects.toThrow('Email already registered');
    });

    // Add more tests for other cases...
  });
});
```

Run test (should FAIL):

```bash
npm run test:watch -- auth.service.spec.ts
# FAIL ✗ should create new user with valid email and password
#       Cannot find module '../../src/modules/auth/auth.service'
```

#### 3. Implement Minimal Code (GREEN phase)

Create `backend/src/modules/auth/auth.service.ts`:

```typescript
import { Injectable } from '@nestjs/common';
import { Database } from '../../database';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class AuthService {
  constructor(private db: Database) {}

  async register(data: {
    email: string;
    password: string;
    username: string;
  }) {
    // Validate email format
    if (!this.isValidEmail(data.email)) {
      throw new Error('Invalid email format');
    }

    // Validate password strength
    if (!this.isStrongPassword(data.password)) {
      throw new Error(
        'Password must contain uppercase, lowercase, number, special char'
      );
    }

    // Check for duplicate email
    const existingUser = await this.db.query(
      'SELECT id FROM users WHERE email = ?',
      [data.email]
    );
    if (existingUser) {
      throw new Error('Email already registered');
    }

    // Check for duplicate username
    const existingUsername = await this.db.query(
      'SELECT id FROM users WHERE username = ?',
      [data.username]
    );
    if (existingUsername) {
      throw new Error('Username already registered');
    }

    // Hash password with bcrypt (cost 12)
    const passwordHash = await bcrypt.hash(data.password, 12);

    // Create user
    const userId = uuidv4();
    await this.db.query(
      'INSERT INTO users (id, email, username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
      [userId, data.email, data.username, passwordHash]
    );

    return {
      userId,
      email: data.email,
      username: data.username,
    };
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private isStrongPassword(password: string): boolean {
    const hasUppercase = /[A-Z]/.test(password);
    const hasLowercase = /[a-z]/.test(password);
    const hasNumber = /\d/.test(password);
    const hasSpecialChar = /[!@#$%^&*]/.test(password);
    const isLongEnough = password.length >= 8;

    return (
      hasUppercase &&
      hasLowercase &&
      hasNumber &&
      hasSpecialChar &&
      isLongEnough
    );
  }
}
```

Run test again:

```bash
npm run test:watch -- auth.service.spec.ts
# PASS ✓ should create new user with valid email and password
# PASS ✓ should reject duplicate emails
```

#### 4. Refactor (REFACTOR phase)

Improve code while keeping tests green:

```typescript
// Extract password validation to separate class
export class PasswordValidator {
  static validate(password: string): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (password.length < 8) {
      errors.push('Password must be at least 8 characters');
    }
    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain uppercase letter');
    }
    if (!/[a-z]/.test(password)) {
      errors.push('Password must contain lowercase letter');
    }
    if (!/\d/.test(password)) {
      errors.push('Password must contain number');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }
}

// Update service to use validator
export class AuthService {
  async register(data: {
    email: string;
    password: string;
    username: string;
  }) {
    // ... validation code ...

    const passwordValidation = PasswordValidator.validate(data.password);
    if (!passwordValidation.isValid) {
      throw new ValidationError(passwordValidation.errors.join(', '));
    }

    // ... rest of implementation ...
  }
}
```

Run tests again (should still PASS):

```bash
npm run test:watch -- auth.service.spec.ts
# PASS ✓ all tests still passing
```

#### 5. Commit

```bash
# Stage changes
git add backend/src/modules/auth/
git add backend/tests/unit/auth.service.spec.ts

# Commit with clear message referencing SPECS
git commit -m "feat: implement user registration with email validation and bcrypt hashing

- Implement AuthService.register() per SPECS.md
- Hash passwords with bcrypt cost 12 (not plaintext)
- Validate email format and password strength
- Reject duplicate emails and usernames
- Tests: 2/2 passing

Tests:
- ✓ should create new user with valid email and password
- ✓ should reject duplicate emails
"
```

---

## Code Style & Conventions

### Language & Framework

**Backend**: TypeScript + NestJS + Express  
**Frontend**: TypeScript + React Native + Expo  
**Client Service**: TypeScript + Node.js

### File Naming

```
// Modules
feature.module.ts          ← NestJS module
feature.service.ts         ← Business logic
feature.controller.ts      ← HTTP handlers
feature.middleware.ts      ← Express middleware
feature.decorator.ts       ← Custom decorators
feature.guard.ts           ← Route guards (auth, etc.)
feature.interceptor.ts     ← Request/response transformers
feature.filter.ts          ← Error filters
feature.dto.ts             ← Data Transfer Objects (request/response schemas)
feature.types.ts           ← TypeScript interfaces and types

// Tests
feature.spec.ts            ← Unit tests (Jest)
feature.integration.spec.ts ← Integration tests (SuperTest)
feature.e2e.spec.ts        ← End-to-end tests (Cypress)

// React
FeatureScreen.tsx          ← Screen components
FeatureComponent.tsx       ← Reusable components
useFeatureHook.ts          ← Custom hooks
featureSlice.ts            ← Redux slices
```

### Backend Code Style

#### Imports: Organized by Category

```typescript
// 1. External packages
import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

// 2. Internal modules
import { Database } from '../../database';
import { Logger } from '../../utils/logger';
import { AuthError } from './auth.errors';

// 3. Types
import { RegisterUserRequest, RegisterUserResponse } from './auth.dto';
```

#### Constants: All Caps with Module Prefix

```typescript
const BCRYPT_COST = 12;
const PASSWORD_MIN_LENGTH = 8;
const JWT_EXPIRY_SECONDS = 86400; // 24 hours
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
```

#### Function Naming: Verb-Noun Pattern

```typescript
// Good
async register(data: RegisterRequest): Promise<User> {}
async login(email: string, password: string): Promise<LoginResponse> {}
async verifyToken(token: string): Promise<TokenPayload> {}
async hashPassword(password: string): Promise<string> {}

// Avoid
async createUser(data) {} // Use `register` for public API
async validatePass(pwd) {} // Use full names
async checkToken(t) {} // Avoid abbreviations
```

#### Error Handling: Use Custom Errors

```typescript
// Define custom errors
export class AuthError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'AuthError';
  }
}

export class InvalidCredentialsError extends AuthError {
  constructor() {
    super('Invalid email or password', 'INVALID_CREDENTIALS');
  }
}

// Use in service
async login(email: string, password: string) {
  const user = await this.findUserByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new InvalidCredentialsError();
  }
}

// Handle in controller
@Post('login')
async login(@Body() body: LoginRequest) {
  try {
    const response = await this.authService.login(body.email, body.password);
    return response;
  } catch (error) {
    if (error instanceof InvalidCredentialsError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
```

#### Comments: Only for Non-Obvious Logic

```typescript
// GOOD: Explains WHY, not WHAT
// bcrypt cost 12 is slow but necessary for password security (OWASP recommendation)
const passwordHash = await bcrypt.hash(password, 12);

// Regenerate JWT before expiry to allow seamless UX
if (token.expiresIn < 300) {
  return this.refreshToken(token);
}

// BAD: Explains WHAT (code already shows this)
// Loop through users
for (const user of users) {
  // Increment counter
  counter++;
}

// Hash password
const hash = await bcrypt.hash(password, 12);
```

#### Async/Await: Always Use

```typescript
// GOOD
async register(data: RegisterRequest): Promise<User> {
  const passwordHash = await bcrypt.hash(data.password, 12);
  const user = await this.db.query('INSERT ...');
  return user;
}

// AVOID: Callbacks and Promises
register(data, callback) {
  bcrypt.hash(data.password, 12, (err, hash) => {
    this.db.query('INSERT ...').then(user => {
      callback(null, user);
    });
  });
}
```

### Frontend Code Style

#### Component Structure

```typescript
// Good component structure
import { useState, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';

import { Button, Text } from '../components';
import { authService } from '../services';
import { loginUser } from '../redux/authSlice';
import styles from './LoginScreen.styles';
import { LoginScreenProps } from '../types/navigation';

export const LoginScreen: React.FC<LoginScreenProps> = () => {
  // 1. Redux
  const dispatch = useDispatch();
  const { isLoading } = useSelector(state => state.auth);

  // 2. Navigation
  const navigation = useNavigation();

  // 3. Local state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // 4. Effects
  useEffect(() => {
    // Subscribe to events, setup listeners, etc.
  }, []);

  // 5. Handlers
  const handleLogin = async () => {
    try {
      const user = await authService.login(email, password);
      dispatch(loginUser(user));
      navigation.navigate('DeviceList');
    } catch (error) {
      setErrors({ submit: error.message });
    }
  };

  // 6. Render
  return (
    <ScrollView style={styles.container}>
      {/* Content */}
    </ScrollView>
  );
};

export default LoginScreen;
```

#### Redux Slice Convention

```typescript
import { createSlice, PayloadAction } from '@reduxjs/toolkit';

interface AuthState {
  isLoggedIn: boolean;
  userId: string | null;
  email: string | null;
  token: string | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: AuthState = {
  isLoggedIn: false,
  userId: null,
  email: null,
  token: null,
  isLoading: false,
  error: null,
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // Start async action
    loginStart: state => {
      state.isLoading = true;
      state.error = null;
    },
    // Success
    loginSuccess: (state, action: PayloadAction<{ userId: string; token: string }>) => {
      state.isLoggedIn = true;
      state.userId = action.payload.userId;
      state.token = action.payload.token;
      state.isLoading = false;
    },
    // Failure
    loginFailure: (state, action: PayloadAction<string>) => {
      state.isLoading = false;
      state.error = action.payload;
    },
  },
});

export const { loginStart, loginSuccess, loginFailure } = authSlice.actions;
export default authSlice.reducer;
```

---

## Git Workflow

### Branch Naming Convention

```
feat/feature-name        ← New feature
fix/bug-description      ← Bug fix
refactor/what-improved   ← Refactoring
docs/what-documented     ← Documentation
test/what-tested         ← Tests
chore/maintenance-task   ← Maintenance
```

### Commit Message Format

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Type**: feat | fix | refactor | docs | test | chore  
**Scope**: module name (auth, devices, storage, etc.)  
**Subject**: One-line summary (imperative, no capital, no period)

#### Examples

```bash
# Feature with SPECS reference
git commit -m "feat(auth): implement user registration with bcrypt hashing

Implement AuthService.register() per SPECS.md

- Hash passwords with bcrypt cost 12 (not plaintext)
- Validate email format and password strength
- Reject duplicate emails and usernames
- Create user in database with created_at/updated_at

Tests: 4/4 passing
- ✓ should create new user with valid credentials
- ✓ should reject duplicate emails
- ✓ should reject weak passwords
- ✓ should hash password (not plaintext)
"

# Bug fix
git commit -m "fix(auth): prevent concurrent registration of same email

Race condition allowed two users to register with same email.
Added unique constraint check before INSERT.

Fixes: race condition in register()
Tests: 2/2 passing
"

# Refactoring
git commit -m "refactor(auth): extract password validation to separate class

Extract PasswordValidator class to reduce AuthService complexity.
No functional changes, all tests still passing.

Tests: 8/8 passing
"
```

### Pull Request Process

1. **Push branch to remote**

```bash
git push origin feat/user-registration
```

2. **Create PR on GitHub**

```
Title: feat(auth): implement user registration

Description:

## Summary
Implement user registration endpoint with email validation and bcrypt password hashing.

## Changes
- Add AuthService.register() method
- Add password validation (strength, min length)
- Hash passwords with bcrypt (cost 12)
- Add email uniqueness check
- Add integration tests

## Test Results
- Unit tests: 8/8 passing
- Integration tests: 6/6 passing
- Coverage: 92%

## Security Checklist
- ✓ Passwords hashed (bcrypt, cost 12)
- ✓ Email validated
- ✓ No plaintext passwords in logs
- ✓ Rate limiting on failed attempts
- ✓ SQL injection prevented (parameterized queries)

## SPECS Reference
- Implements: SPECS.md → AuthService.register()
- All test specs passing
```

3. **Request review**

4. **Address feedback and force-push if needed** (after review)

```bash
# Make changes
git add .
git commit -m "fix review feedback: improve error messages"
git push origin feat/user-registration -f  # Force push after review approval only
```

5. **Merge and delete branch**

```bash
# Merge on GitHub (use "Squash and merge" for clean history)
# OR locally:
git checkout main
git pull origin main
git merge feat/user-registration
git push origin main
git branch -d feat/user-registration
```

---

## Testing Guide

### Test File Structure

```typescript
// 1. Imports
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { Database } from '../../database';

// 2. Describe block (module)
describe('AuthService', () => {
  // 3. Setup (before each test)
  let authService: AuthService;
  let db: Database;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AuthService, Database],
    }).compile();

    authService = module.get<AuthService>(AuthService);
    db = module.get<Database>(Database);
  });

  // 4. Cleanup (after each test)
  afterEach(async () => {
    await db.cleanup();
  });

  // 5. Test cases (should match SPECS.md)
  describe('register()', () => {
    it('should create new user with valid credentials', async () => {
      // Arrange (GIVEN)
      const registerData = {
        email: 'user@example.com',
        password: 'Password123!',
        username: 'john_doe',
      };

      // Act (WHEN)
      const result = await authService.register(registerData);

      // Assert (THEN)
      expect(result.userId).toBeDefined();
      expect(result.email).toBe('user@example.com');
    });
  });
});
```

### Test Naming Convention

Follow SPECS.md structure:

```typescript
describe('AuthService', () => {
  describe('register()', () => {
    it('should create new user with valid credentials', () => {});
    it('should reject duplicate emails', () => {});
    it('should validate email format', () => {});
    it('should enforce minimum password length', () => {});
  });

  describe('login()', () => {
    it('should return JWT on valid credentials', () => {});
    it('should reject invalid email', () => {});
    it('should implement rate limiting', () => {});
  });
});
```

### Running Tests

```bash
# All tests
npm test

# Watch mode (auto-rerun on file changes)
npm run test:watch

# Specific file
npm test -- auth.service.spec.ts

# With coverage
npm run test:coverage

# E2E tests
npm run test:e2e

# Tests matching pattern
npm test -- --testNamePattern="register"
```

### Mocking Best Practices

```typescript
// Mock external services
const mockDatabase = {
  query: jest.fn(),
  cleanup: jest.fn(),
};

const mockLogger = {
  info: jest.fn(),
  error: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
});

// Test with mocks
it('should call database on register', async () => {
  mockDatabase.query.mockResolvedValueOnce(null); // User doesn't exist
  mockDatabase.query.mockResolvedValueOnce({ id: '123' }); // INSERT succeeds

  await authService.register({ email, password, username });

  expect(mockDatabase.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO users'),
    expect.arrayContaining([email, username])
  );
});
```

---

## API Design

### REST Endpoint Conventions

```
GET    /api/v1/{resource}           ← List (paginated)
GET    /api/v1/{resource}/{id}      ← Get one
POST   /api/v1/{resource}           ← Create
PUT    /api/v1/{resource}/{id}      ← Update (full)
PATCH  /api/v1/{resource}/{id}      ← Update (partial)
DELETE /api/v1/{resource}/{id}      ← Delete
```

### Response Format

```typescript
// Success Response (200, 201)
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "string",
    // ... resource fields
  },
  "meta": {
    "timestamp": "2026-09-07T10:30:00Z"
  }
}

// List Response (with pagination)
{
  "success": true,
  "data": [
    { "id": "1", "name": "item1" },
    { "id": "2", "name": "item2" }
  ],
  "pagination": {
    "total": 100,
    "limit": 20,
    "offset": 0,
    "hasMore": true
  }
}

// Error Response (4xx, 5xx)
{
  "success": false,
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Email or password is incorrect",
    "details": {
      "email": "not found"
    }
  },
  "meta": {
    "timestamp": "2026-09-07T10:30:00Z",
    "traceId": "abc123"
  }
}
```

### Status Codes

```
200 OK                ← Successful GET, PUT, PATCH
201 Created           ← Successful POST
204 No Content        ← DELETE success
400 Bad Request       ← Invalid input
401 Unauthorized      ← Missing/invalid auth token
403 Forbidden         ← Authenticated but not authorized
404 Not Found         ← Resource doesn't exist
409 Conflict          ← Duplicate resource
429 Too Many Requests ← Rate limited
500 Internal Error    ← Server error
```

---

## Database Guidelines

### Query Best Practices

```typescript
// GOOD: Parameterized queries (prevents SQL injection)
const user = await db.query(
  'SELECT * FROM users WHERE email = ? AND id = ?',
  [email, userId]
);

// BAD: String interpolation (vulnerable to SQL injection)
const user = await db.query(
  `SELECT * FROM users WHERE email = '${email}' AND id = '${userId}'`
);

// GOOD: Use ORMs when possible
const user = await User.findOne({ where: { email } });

// GOOD: Index columns used in WHERE, JOIN, ORDER BY
CREATE INDEX idx_email ON users(email);
CREATE INDEX idx_device_id ON files(device_id);

// GOOD: Use EXPLAIN ANALYZE to optimize queries
EXPLAIN ANALYZE SELECT * FROM files WHERE device_id = ?;

// BAD: N+1 queries
users.forEach(user => {
  const devices = db.query('SELECT * FROM devices WHERE user_id = ?', [user.id]);
});

// GOOD: Join in single query
const usersWithDevices = db.query(`
  SELECT u.*, d.*
  FROM users u
  LEFT JOIN devices d ON u.id = d.user_id
  WHERE u.id IN (?)
`, [userIds]);
```

### Transaction Usage

```typescript
// Use transactions for multi-step operations
async registerDeviceWithDrives(deviceData: any, driveData: any[]) {
  const transaction = await db.beginTransaction();
  try {
    // Step 1: Create device
    const device = await transaction.query(
      'INSERT INTO devices (...) VALUES (...)',
      [...]
    );

    // Step 2: Create drives
    for (const drive of driveData) {
      await transaction.query(
        'INSERT INTO drives (...) VALUES (...)',
        [device.id, ...]
      );
    }

    // Step 3: Commit if all succeed
    await transaction.commit();
    return device;
  } catch (error) {
    // Rollback if any step fails
    await transaction.rollback();
    throw error;
  }
}
```

---

## Security Checklist

Before committing code, verify:

### Authentication & Authorization

- [ ] Passwords hashed (bcrypt, cost 12+)
- [ ] JWT tokens used (not sessions alone)
- [ ] Token expiry set (24h for access, 7d for refresh)
- [ ] Rate limiting on login (5 attempts, 15 min lockout)
- [ ] Role-based access control (RBAC) for endpoints
- [ ] No plaintext passwords in logs or responses

### Data Protection

- [ ] Sensitive data encrypted at rest (AES-256)
- [ ] HTTPS/TLS 1.3 for all connections
- [ ] SQL injection prevented (parameterized queries)
- [ ] XSS prevention (input validation, output encoding)
- [ ] CSRF tokens on state-changing operations

### Audit & Compliance

- [ ] User actions logged (login, file access, etc.)
- [ ] Audit trail preserved (soft deletes, timestamps)
- [ ] Error messages don't leak sensitive info
- [ ] No credentials in git history
- [ ] Environment variables used (not hardcoded secrets)

### Code Review

- [ ] No hardcoded secrets, API keys, passwords
- [ ] No console.log of sensitive data
- [ ] Error handling doesn't expose stack traces
- [ ] Database queries use parameterization
- [ ] CORS properly configured (not `*`)

---

## Performance Guidelines

### Backend

```typescript
// GOOD: Use database indexes
CREATE INDEX idx_user_id ON devices(user_id);
CREATE INDEX idx_device_id ON files(device_id);

// GOOD: Cache frequently accessed data
const user = await redis.get(`user:${userId}`);
if (!user) {
  user = await db.query(...);
  await redis.set(`user:${userId}`, JSON.stringify(user), 'EX', 3600);
}

// GOOD: Paginate large result sets
const files = await db.query(
  'SELECT * FROM files WHERE folder_id = ? LIMIT ? OFFSET ?',
  [folderId, limit, offset]
);

// BAD: Loading entire table into memory
const allFiles = await db.query('SELECT * FROM files');

// GOOD: Stream large files
app.get('/files/:id/download', (req, res) => {
  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
});

// GOOD: Connection pooling
const pool = new Pool({
  max: 20, // Max connections
  min: 5,  // Min connections
});

// GOOD: Async logging (non-blocking)
logger.info('Action completed', { userId, action });

// BAD: Sync logging (blocks request)
fs.appendFileSync('logs.txt', message);
```

### Frontend

```typescript
// GOOD: Lazy load components
const FileBrowser = lazy(() => import('./FileBrowser'));

// GOOD: Memoize expensive components
const FileList = memo(({ files }) => (
  <FlatList data={files} renderItem={renderFile} />
));

// GOOD: Use FlatList for long lists (virtualization)
<FlatList
  data={files}
  renderItem={renderFile}
  keyExtractor={file => file.id}
  initialNumToRender={20}
  maxToRenderPerBatch={30}
  updateCellsBatchingPeriod={50}
/>

// BAD: Render all items
<View>
  {files.map(file => <FileItem key={file.id} file={file} />)}
</View>

// GOOD: Image optimization
<Image
  source={require('./image.jpg')}
  resizeMode="contain"
  style={{ width: 100, height: 100 }}
/>

// GOOD: Debounce search
const [searchQuery, setSearchQuery] = useState('');
const debouncedSearch = useMemo(
  () => debounce((query: string) => performSearch(query), 300),
  []
);
```

---

## Troubleshooting

### Common Issues

#### 1. Tests Failing After Database Schema Changes

```bash
# Reset test database
npm run db:reset:test

# Rerun tests
npm run test
```

#### 2. Port Already in Use

```bash
# Find and kill process on port 3001
lsof -ti:3001 | xargs kill -9

# Or use different port
PORT=3002 npm run dev:backend
```

#### 3. Redis Connection Refused

```bash
# Check if Redis is running
redis-cli ping
# Expected: PONG

# If not running, start it
docker-compose -f infrastructure/docker-compose.dev.yml up redis -d
```

#### 4. Token Expired During Development

```bash
# Extend token lifetime in development .env
JWT_EXPIRY=604800  # 7 days instead of 24h
REFRESH_TOKEN_EXPIRY=2592000  # 30 days
```

#### 5. Duplicate Key Errors on Insert

```typescript
// Add unique constraint check before INSERT
const existing = await db.query(
  'SELECT id FROM table WHERE unique_field = ?',
  [value]
);

if (existing) {
  throw new DuplicateError(`${field} already exists`);
}

// Then INSERT safely
await db.query('INSERT INTO ...', [value]);
```

---

## Quick Reference

### Essential Commands

```bash
# Development
npm run dev              # Start all services
npm run dev:backend    # Start backend only
npm run dev:frontend   # Start frontend only

# Testing
npm run test:unit      # Unit tests
npm run test:int       # Integration tests
npm run test:coverage  # With coverage report

# Database
npm run migrate        # Run migrations
npm run migrate:rollback # Undo last migration

# Quality
npm run lint           # Run linter
npm run type-check     # TypeScript checks
npm run format         # Auto-format code

# Build
npm run build          # Production build
npm run build:docker   # Docker image build
```

### VSCode Extensions

- ESLint
- Prettier
- Jest Runner
- REST Client
- PostgreSQL
- Redis

### Useful Git Aliases

```bash
# Add to ~/.gitconfig
[alias]
  st = status
  co = checkout
  cb = checkout -b
  cm = commit -m
  amend = commit --amend --no-edit
  unstage = reset HEAD
  last = log -1 HEAD
  log-graph = log --graph --oneline --all
```

---

**Last Updated**: 2026-09-07  
**Maintained By**: PCS Development Team  
**TDD is non-negotiable**: Red → Green → Refactor → Commit
