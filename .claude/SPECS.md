# SPECS.md: Test-Driven Development Specifications

This file contains **all TDD test specifications** for the PCS project. Read this before implementing ANY feature.

**Format**: Each specification defines expected behavior as test cases. Implementation must make all these tests pass.

---

## Phase 1: Foundation (Weeks 1-3)

### Module 1: Authentication Service

**File**: `backend/src/modules/auth/auth.service.ts`  
**Tests**: `backend/tests/unit/auth.service.spec.ts`

#### Spec 1.1: User Registration

```typescript
describe('AuthService.register()', () => {
  it('should create new user with valid email and password', () => {
    // GIVEN: email="user@example.com", password="SecurePass123!"
    // WHEN: register(email, password, username) called
    // THEN: 
    //   - User created in database
    //   - Password hashed with bcrypt (cost 12)
    //   - Return { userId: UUID, email, username }
    //   - NOT return plaintext password
  });

  it('should reject duplicate email addresses', () => {
    // GIVEN: User already exists with email="user@example.com"
    // WHEN: register(email="user@example.com", password="NewPass123") called
    // THEN: throw DuplicateEmailError with message "Email already registered"
  });

  it('should validate email format', () => {
    // GIVEN: email="invalid-email"
    // WHEN: register(email) called
    // THEN: throw ValidationError with message "Invalid email format"
  });

  it('should enforce minimum password length (8 characters)', () => {
    // GIVEN: password="short"
    // WHEN: register(..., password) called
    // THEN: throw ValidationError "Password must be at least 8 characters"
  });

  it('should require password strength (uppercase, lowercase, number)', () => {
    // GIVEN: password="weakpassword"
    // WHEN: register(..., password) called
    // THEN: throw ValidationError "Password must contain uppercase, lowercase, number"
  });

  it('should require unique username', () => {
    // GIVEN: User exists with username="john_doe"
    // WHEN: register(..., username="john_doe") called
    // THEN: throw DuplicateUsernameError
  });

  it('should create user record in database', () => {
    // GIVEN: valid registration data
    // WHEN: register() successful
    // THEN: SELECT * FROM users WHERE email=...
    //       - Should have created_at timestamp
    //       - Should have updated_at timestamp
    //       - Password field should be bcrypt hash (not plaintext)
  });
});
```

#### Spec 1.2: User Login

```typescript
describe('AuthService.login()', () => {
  it('should return JWT token on valid credentials', () => {
    // GIVEN: User registered with email="user@example.com", password="Password123"
    // WHEN: login(email, password) called
    // THEN: Return { token: JWT, refreshToken: JWT, expiresIn: 86400 }
  });

  it('should reject invalid email', () => {
    // GIVEN: email="nonexistent@example.com"
    // WHEN: login(email, password) called
    // THEN: throw UnauthorizedError "Invalid credentials"
  });

  it('should reject wrong password', () => {
    // GIVEN: User exists with password="CorrectPass123"
    // WHEN: login(email, password="WrongPass123") called
    // THEN: throw UnauthorizedError "Invalid credentials"
  });

  it('should implement rate limiting (5 attempts, 15 min lockout)', () => {
    // GIVEN: User failed login 5 times in last 15 minutes
    // WHEN: 6th login attempt
    // THEN: throw RateLimitError "Too many login attempts. Try again in 15 minutes"
  });

  it('should reset rate limit counter on successful login', () => {
    // GIVEN: User has 3 failed login attempts
    // WHEN: login with correct credentials succeeds
    // THEN: failed_attempt_count reset to 0
  });

  it('should create session in database', () => {
    // GIVEN: login successful
    // WHEN: called
    // THEN: INSERT INTO sessions (user_id, ip_address, user_agent, expires_at)
    //       - expires_at = now + 7 days
    //       - session data includes { userId, email, loginTime }
  });
});
```

#### Spec 1.3: JWT Token Management

```typescript
describe('AuthService.generateToken()', () => {
  it('should generate valid JWT with 24 hour expiry', () => {
    // GIVEN: userId="123e4567-e89b-12d3-a456-426614174000"
    // WHEN: generateToken(userId) called
    // THEN:
    //   - Return valid JWT string
    //   - Decode JWT: { sub: userId, iat: now, exp: now + 86400 }
    //   - Signing algorithm: HS256
  });

  it('should include user claims in JWT payload', () => {
    // GIVEN: user { id, email, username }
    // WHEN: generateToken(user) called
    // THEN: JWT payload contains { sub: userId, email, username, role }
  });

  it('should generate separate refresh token with 7 day expiry', () => {
    // GIVEN: valid user
    // WHEN: generateRefreshToken(userId) called
    // THEN:
    //   - Return different JWT than access token
    //   - exp claim = now + 604800 (7 days)
    //   - Used only for token refresh, not API access
  });
});
```

#### Spec 1.4: Token Verification

```typescript
describe('AuthService.verifyToken()', () => {
  it('should verify valid JWT token', () => {
    // GIVEN: valid JWT from generateToken()
    // WHEN: verifyToken(token) called
    // THEN: return decoded payload { sub, email, username, ... }
  });

  it('should reject expired token', () => {
    // GIVEN: JWT with exp = now - 3600 (1 hour ago)
    // WHEN: verifyToken(token) called
    // THEN: throw TokenExpiredError "Token has expired"
  });

  it('should reject malformed token', () => {
    // GIVEN: token="invalid.jwt.token"
    // WHEN: verifyToken(token) called
    // THEN: throw TokenValidationError "Invalid token format"
  });

  it('should reject token with wrong signature', () => {
    // GIVEN: token signed with different secret
    // WHEN: verifyToken(token) called
    // THEN: throw TokenValidationError "Invalid signature"
  });
});
```

#### Spec 1.5: Session Management

```typescript
describe('AuthService.createSession()', () => {
  it('should create session with TTL of 7 days', () => {
    // GIVEN: login successful
    // WHEN: createSession(userId, deviceId, ip, userAgent) called
    // THEN:
    //   - Store in Redis: sessions:{sessionId} with TTL=604800 seconds (7 days)
    //   - Also INSERT into sessions table for audit
  });

  it('should track device and IP information', () => {
    // GIVEN: login from IP="203.0.113.42", user-agent="Mozilla/5.0..."
    // WHEN: createSession() called
    // THEN: session.ip_address = "203.0.113.42"
    //       session.user_agent = full user agent string
  });

  it('should revoke session on logout', () => {
    // GIVEN: active session
    // WHEN: logout(sessionId) called
    // THEN:
    //   - DELETE from Redis
    //   - UPDATE sessions SET expires_at = NOW()
  });

  it('should list all active sessions for user', () => {
    // GIVEN: user with 3 active sessions (web, mobile, tablet)
    // WHEN: getActiveSessions(userId) called
    // THEN: return [
    //         { sessionId, device, ipAddress, loginTime },
    //         { sessionId, device, ipAddress, loginTime },
    //         { sessionId, device, ipAddress, loginTime }
    //       ]
  });

  it('should allow user to revoke specific session', () => {
    // GIVEN: user with multiple active sessions
    // WHEN: revokeSession(userId, sessionId) called
    // THEN:
    //   - Remove that specific session
    //   - Other sessions remain active
    //   - User can access from other devices
  });
});
```

#### Spec 1.6: Password Reset

```typescript
describe('AuthService.resetPassword()', () => {
  it('should generate reset token valid for 1 hour', () => {
    // GIVEN: user email="user@example.com"
    // WHEN: requestPasswordReset(email) called
    // THEN:
    //   - Generate reset token (JWT with exp = now + 3600)
    //   - Send email with reset link containing token
    //   - Store token in Redis for validation
  });

  it('should validate reset token before allowing change', () => {
    // GIVEN: reset token from requestPasswordReset()
    // WHEN: resetPassword(token, newPassword) called
    // THEN:
    //   - Verify token is valid and not expired
    //   - Hash new password with bcrypt
    //   - UPDATE users SET password_hash = ...
    //   - Return success confirmation
  });

  it('should reject expired reset token', () => {
    // GIVEN: reset token older than 1 hour
    // WHEN: resetPassword(token, password) called
    // THEN: throw TokenExpiredError "Reset link has expired"
  });

  it('should invalidate all sessions after password change', () => {
    // GIVEN: user changes password
    // WHEN: resetPassword(token, password) succeeds
    // THEN:
    //   - DELETE all sessions for this user from Redis
    //   - Invalidate all active tokens
    //   - User must login again with new password
  });
});
```

---

### Module 2: Device Registration Service

**File**: `backend/src/modules/devices/device-registration.service.ts`  
**Tests**: `backend/tests/integration/device-registration.spec.ts`

#### Spec 2.1: Device Registration Initialization

```typescript
describe('DeviceRegistrationService.initializeRegistration()', () => {
  it('should generate 6-digit alphanumeric registration code', () => {
    // GIVEN: device registration request { deviceName, deviceType }
    // WHEN: initializeRegistration() called
    // THEN:
    //   - Generate code: 6 characters, A-Z0-9 (no vowels for clarity)
    //   - Example: "X7K9M2"
    //   - Return { registrationCode, registrationToken, expiresIn: 3600 }
  });

  it('should store code in Redis with 1 hour expiry', () => {
    // GIVEN: registration code generated
    // WHEN: stored
    // THEN:
    //   - Key: device:registration:{code}
    //   - Value: { deviceId (temp), deviceName, deviceType, timestamp }
    //   - TTL: 3600 seconds (1 hour)
  });

  it('should return registration token (JWT)', () => {
    // GIVEN: initializeRegistration() successful
    // WHEN: called
    // THEN: registrationToken = JWT { sub: tempDeviceId, exp: now + 3600 }
    //       (Used to confirm registration within 1 hour window)
  });

  it('should reject duplicate device UUID', () => {
    // GIVEN: Device already registered with uuid="ABC123DEF456"
    // WHEN: initializeRegistration(deviceUuid="ABC123DEF456") called
    // THEN: throw DeviceAlreadyRegisteredError
  });

  it('should support Windows, macOS, and Linux', () => {
    // GIVEN: deviceType in ["WINDOWS", "MACOS", "LINUX"]
    // WHEN: initializeRegistration() called
    // THEN: Create registration code successfully for any OS
  });
});
```

#### Spec 2.2: Device Registration Confirmation

```typescript
describe('DeviceRegistrationService.confirmRegistration()', () => {
  it('should validate registration code matches', () => {
    // GIVEN: code="X7K9M2" from initialization
    // WHEN: confirmRegistration(registrationCode="X7K9M2", ...) called
    // THEN: Proceed with confirmation
    //       ELSE: throw InvalidRegistrationCodeError
  });

  it('should reject expired registration code (after 1 hour)', () => {
    // GIVEN: code older than 3600 seconds
    // WHEN: confirmRegistration(code) called
    // THEN: throw RegistrationExpiredError "Code has expired. Please re-register."
  });

  it('should create device record in database', () => {
    // GIVEN: valid registration code confirmed
    // WHEN: confirmRegistration() succeeds
    // THEN: INSERT INTO devices (
    //         user_id, device_name, device_type, device_uuid,
    //         is_registered=true, is_active=false, created_at
    //       )
  });

  it('should hash device password if provided', () => {
    // GIVEN: confirmRegistration(devicePassword="SecurePass123") called
    // WHEN: stored
    // THEN:
    //   - Password hashed with bcrypt (cost 12)
    //   - UPDATE devices SET device_password_hash = ...
    //   - Store plaintext never saved
  });

  it('should allow optional device password', () => {
    // GIVEN: confirmRegistration(devicePassword=null) called
    // WHEN: device registered without password
    // THEN:
    //   - device_password_hash = null
    //   - is_password_protected = false
    //   - Device still functional
  });

  it('should generate unique device ID (UUID)', () => {
    // GIVEN: confirmRegistration() called
    // WHEN: device created
    // THEN: deviceId = UUIDv4 (unique globally)
  });

  it('should create tunnel configuration entry', () => {
    // GIVEN: device registered successfully
    // WHEN: confirmRegistration() completes
    // THEN: INSERT INTO tunnel_configurations (
    //         device_id, tunnel_type="SISH", tunnel_status="INACTIVE"
    //       )
  });
});
```

#### Spec 2.3: Device Management

```typescript
describe('DeviceService.getDevices()', () => {
  it('should list all devices for authenticated user', () => {
    // GIVEN: User with 3 registered devices
    // WHEN: getDevices(userId) called
    // THEN: return [
    //         { id, name, type, isActive, lastSeenAt, createdAt },
    //         { id, name, type, isActive, lastSeenAt, createdAt },
    //         { id, name, type, isActive, lastSeenAt, createdAt }
    //       ]
  });

  it('should indicate device online status', () => {
    // GIVEN: Device with last heartbeat 2 minutes ago
    // WHEN: getDevices() called
    // THEN: isActive = true (heartbeat within 5 minutes)
    //       ELSE: isActive = false
  });

  it('should return only user\'s own devices (no cross-user access)', () => {
    // GIVEN: userId="user-1"
    // WHEN: getDevices(userId="user-1") called
    // THEN: return only devices where user_id="user-1"
    //       Do NOT return other users' devices
  });

  it('should sort devices by lastSeenAt (newest first)', () => {
    // GIVEN: 3 devices with different lastSeenAt times
    // WHEN: getDevices() called
    // THEN: return devices sorted by lastSeenAt DESC (most recent first)
  });
});

describe('DeviceService.updateDevice()', () => {
  it('should allow user to rename device', () => {
    // GIVEN: device with name="My Old Drive"
    // WHEN: updateDevice(deviceId, { name: "My New Drive" }) called
    // THEN: UPDATE devices SET device_name = "My New Drive"
    //       Return updated device
  });

  it('should reject updates from non-owner', () => {
    // GIVEN: device owned by user-1
    // WHEN: updateDevice(deviceId, ...) called by user-2
    // THEN: throw ForbiddenError "Not authorized to update this device"
  });
});

describe('DeviceService.deleteDevice()', () => {
  it('should unregister device and remove tunnel', () => {
    // GIVEN: registered device with tunnel
    // WHEN: deleteDevice(deviceId) called by device owner
    // THEN:
    //   - DELETE from devices
    //   - DELETE from tunnel_configurations
    //   - DELETE all related folders and files metadata
    //   - Return success confirmation
  });

  it('should prevent access after deletion', () => {
    // GIVEN: device just deleted
    // WHEN: user tries to access device storage
    // THEN: throw DeviceNotFoundError
  });

  it('should soft-delete user data (keep audit trail)', () => {
    // GIVEN: deleteDevice() called
    // WHEN: device deleted
    // THEN:
    //   - UPDATE devices SET deleted_at = NOW()
    //   - Don't hard-delete (keep for audit logs)
    //   - SELECT * FROM devices WHERE is_active=true → doesn't return deleted devices
  });
});
```

#### Spec 2.4: Device Heartbeat

```typescript
describe('DeviceService.recordHeartbeat()', () => {
  it('should update last_seen_at timestamp', () => {
    // GIVEN: heartbeat from device
    // WHEN: recordHeartbeat(deviceId) called
    // THEN: UPDATE devices SET last_seen_at = NOW()
  });

  it('should mark device ACTIVE if heartbeat recent', () => {
    // GIVEN: heartbeat received < 5 minutes ago
    // WHEN: getDevice() called
    // THEN: return { isActive: true }
  });

  it('should mark device INACTIVE if no heartbeat for 5+ minutes', () => {
    // GIVEN: last heartbeat 10 minutes ago
    // WHEN: isActive check
    // THEN: return { isActive: false }
    //       But device still exists in database (not deleted)
  });

  it('should support heartbeat from any device', () => {
    // GIVEN: Device service running (any OS)
    // WHEN: POST /api/v1/devices/{deviceId}/heartbeat
    // THEN: Record heartbeat, update timestamp
  });
});
```

---

### Module 3: Device Discovery Service (Client)

**File**: `client-service/src/services/device-discovery.ts`  
**Tests**: `client-service/tests/device-discovery.spec.ts`

#### Spec 3.1: Drive Detection

```typescript
describe('DeviceDiscoveryService.detectDrives()', () => {
  it('should enumerate all mounted drives on Windows', () => {
    // GIVEN: Windows system with drives C:\, D:\, E:\
    // WHEN: detectDrives() called
    // THEN: return [
    //         { mountPoint: "C:\\", driveName: "C:", totalSize: 500GB, usedSize: 250GB, fileSystem: "NTFS" },
    //         { mountPoint: "D:\\", driveName: "D:", totalSize: 2TB, usedSize: 1TB, fileSystem: "exFAT" },
    //         { mountPoint: "E:\\", driveName: "E:", totalSize: 1TB, usedSize: 500GB, fileSystem: "FAT32" }
    //       ]
  });

  it('should enumerate mounted drives on macOS', () => {
    // GIVEN: macOS system with /Volumes/Macintosh HD, /Volumes/External Drive
    // WHEN: detectDrives() called on macOS
    // THEN: return [
    //         { mountPoint: "/Volumes/Macintosh HD", driveName: "Macintosh HD", totalSize: 500GB, ... },
    //         { mountPoint: "/Volumes/External Drive", driveName: "External Drive", totalSize: 1TB, ... }
    //       ]
  });

  it('should enumerate mounted drives on Linux', () => {
    // GIVEN: Linux system with /dev/sda1 (mounted at /home), /dev/sdb1 (mounted at /mnt/external)
    // WHEN: detectDrives() called on Linux
    // THEN: return [
    //         { mountPoint: "/home", driveName: "sda1", totalSize: 500GB, ... },
    //         { mountPoint: "/mnt/external", driveName: "sdb1", totalSize: 1TB, ... }
    //       ]
  });

  it('should detect drive total and used space in bytes', () => {
    // GIVEN: drive with 1TB total size, 500GB used
    // WHEN: detectDrives() called
    // THEN: return { totalSizeBytes: 1099511627776, usedSizeBytes: 549755813888 }
    //       (exact bytes, not human-readable)
  });

  it('should detect file system type (NTFS, ext4, APFS, etc.)', () => {
    // GIVEN: various drives with different file systems
    // WHEN: detectDrives() called
    // THEN: each drive includes { fileSystem: "NTFS" | "ext4" | "APFS" | "FAT32" | ... }
  });

  it('should exclude system drives from being registered', () => {
    // GIVEN: Windows system with C:\ (system) and D:\ (data)
    // WHEN: detectDrives() called
    // THEN: Still return C:\, but flag with isSystemDrive=true
    //       User can choose to register or exclude
  });

  it('should handle disconnected/unmounted drives gracefully', () => {
    // GIVEN: Trying to detect drives when one is ejected mid-operation
    // WHEN: detectDrives() called
    // THEN: Return available drives, skip unavailable ones
    //       No crash, no hanged process
  });
});
```

---

### Module 4: Database Schema & Migrations

**File**: `backend/migrations/001_initial_schema.sql`  
**Tests**: `backend/tests/integration/database.spec.ts`

#### Spec 4.1: Users Table

```typescript
describe('Database: users table', () => {
  it('should have correct schema', () => {
    // GIVEN: migrations applied
    // WHEN: table introspection
    // THEN: columns exist:
    //   - id (UUID PRIMARY KEY)
    //   - email (VARCHAR UNIQUE NOT NULL)
    //   - username (VARCHAR UNIQUE NOT NULL)
    //   - password_hash (VARCHAR NOT NULL) - bcrypt hash
    //   - created_at (TIMESTAMP DEFAULT NOW())
    //   - updated_at (TIMESTAMP DEFAULT NOW())
    //   - deleted_at (TIMESTAMP NULL) - soft delete
  });

  it('should have indexes on email and username', () => {
    // GIVEN: users table created
    // WHEN: check indexes
    // THEN: 
    //   - INDEX idx_email(email) exists
    //   - INDEX idx_username(username) exists
    //   - Both UNIQUE constraints enforced
  });

  it('should prevent NULL values in required fields', () => {
    // GIVEN: attempting to INSERT without email
    // WHEN: executed
    // THEN: Database throws NOT NULL constraint error
  });
});
```

#### Spec 4.2: Devices Table

```typescript
describe('Database: devices table', () => {
  it('should have correct schema', () => {
    // THEN: columns:
    //   - id (UUID PRIMARY KEY)
    //   - user_id (UUID FOREIGN KEY → users.id)
    //   - device_name (VARCHAR NOT NULL)
    //   - device_type (ENUM: WINDOWS, MACOS, LINUX)
    //   - device_uuid (VARCHAR UNIQUE NOT NULL)
    //   - device_password_hash (VARCHAR NULL) - optional device password
    //   - is_registered (BOOLEAN DEFAULT FALSE)
    //   - is_active (BOOLEAN DEFAULT FALSE)
    //   - last_seen_at (TIMESTAMP NULL) - heartbeat tracking
    //   - created_at (TIMESTAMP)
    //   - updated_at (TIMESTAMP)
    //   - deleted_at (TIMESTAMP NULL) - soft delete
  });

  it('should cascade delete when user is deleted', () => {
    // GIVEN: User with 3 devices
    // WHEN: DELETE FROM users WHERE id=...
    // THEN: All devices for that user also deleted (ON DELETE CASCADE)
  });

  it('should have index on user_id and is_active', () => {
    // THEN:
    //   - INDEX idx_user_id(user_id) for filtering by user
    //   - INDEX idx_is_active(is_active) for online status checks
  });
});
```

#### Spec 4.3: Drives Table

```typescript
describe('Database: drives table', () => {
  it('should track mounted drives per device', () => {
    // THEN: columns:
    //   - id (UUID PRIMARY KEY)
    //   - device_id (UUID FOREIGN KEY)
    //   - mount_point (VARCHAR NOT NULL) - e.g., "C:\", "/Volumes/..."
    //   - drive_name (VARCHAR NOT NULL)
    //   - total_size_bytes (BIGINT)
    //   - used_size_bytes (BIGINT)
    //   - file_system_type (VARCHAR) - NTFS, ext4, APFS
    //   - is_accessible (BOOLEAN DEFAULT TRUE)
    //   - last_scanned_at (TIMESTAMP)
    //   - created_at, updated_at
  });

  it('should ensure unique mount point per device', () => {
    // GIVEN: device already has "C:\" registered
    // WHEN: Try to register "C:\" again for same device
    // THEN: Database rejects with UNIQUE constraint error
  });
});
```

#### Spec 4.4: Folders Table

```typescript
describe('Database: folders table', () => {
  it('should support hierarchical folder structure', () => {
    // THEN: columns:
    //   - id (UUID PRIMARY KEY)
    //   - drive_id (UUID FOREIGN KEY)
    //   - parent_folder_id (UUID FOREIGN KEY → folders.id, self-referential)
    //   - folder_name (VARCHAR)
    //   - folder_path (VARCHAR) - absolute path like "C:\Users\John\Documents"
    //   - password_hash (VARCHAR NULL)
    //   - is_password_protected (BOOLEAN)
    //   - created_at, updated_at
  });

  it('should support nested folders (up to N levels)', () => {
    // GIVEN: folder structure: C:\ → Users → John → Documents → Projects → MyApp
    // WHEN: all folders inserted
    // THEN: Each folder has correct parent_folder_id, forming hierarchy
  });
});
```

#### Spec 4.5: Files Table

```typescript
describe('Database: files table', () => {
  it('should track file metadata without storing content', () => {
    // THEN: columns:
    //   - id (UUID PRIMARY KEY)
    //   - folder_id (UUID FOREIGN KEY)
    //   - file_name (VARCHAR)
    //   - file_path (VARCHAR) - full path
    //   - file_size_bytes (BIGINT)
    //   - mime_type (VARCHAR) - "application/pdf", "video/mp4", etc.
    //   - password_hash (VARCHAR NULL)
    //   - is_password_protected (BOOLEAN)
    //   - last_modified (TIMESTAMP) - from file system
    //   - created_at, updated_at
  });

  it('should index on folder_id for efficient querying', () => {
    // THEN: INDEX idx_folder_id(folder_id) exists
  });
});
```

#### Spec 4.6: Access Control List Table

```typescript
describe('Database: access_control_lists table', () => {
  it('should define granular permissions', () => {
    // THEN: columns:
    //   - id (UUID PRIMARY KEY)
    //   - user_id (UUID FOREIGN KEY)
    //   - drive_id, folder_id, file_id (one is NOT NULL)
    //   - permission_type (ENUM: READ, WRITE, DELETE, ADMIN)
    //   - is_shared (BOOLEAN)
    //   - shared_with_user_id (UUID) - if shared with another user
    //   - expires_at (TIMESTAMP) - optional expiry for shared links
    //   - created_at, updated_at
  });

  it('should support folder-level and file-level permissions', () => {
    // GIVEN: ACL with folder_id set, file_id = NULL
    // THEN: Permission applies to entire folder and children
    //       GIVEN: ACL with file_id set
    //       THEN: Permission applies only to that file
  });
});
```

---

### Module 5: API Endpoints Specification

**Tests**: `backend/tests/integration/api.spec.ts`

#### Spec 5.1: Authentication Endpoints

```typescript
describe('POST /api/v1/auth/register', () => {
  it('should register new user and return token', () => {
    // GIVEN: POST body { email, password, username }
    // WHEN: endpoint called
    // THEN:
    //   - Status 201 Created
    //   - Response: { userId: UUID, token: JWT, refreshToken: JWT }
    //   - User created in database
    //   - Email confirmation sent (mocked in test)
  });

  it('should validate email and password format', () => {
    // GIVEN: invalid email or weak password
    // WHEN: endpoint called
    // THEN: Status 400 Bad Request with error message
  });
});

describe('POST /api/v1/auth/login', () => {
  it('should return JWT token on valid credentials', () => {
    // GIVEN: POST body { email, password }
    // WHEN: endpoint called
    // THEN:
    //   - Status 200 OK
    //   - Response: { token: JWT, refreshToken: JWT, expiresIn: 86400 }
    //   - Session created in Redis
  });

  it('should return 401 on invalid credentials', () => {
    // GIVEN: wrong email or password
    // WHEN: endpoint called
    // THEN: Status 401 Unauthorized
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('should issue new access token from refresh token', () => {
    // GIVEN: POST body { refreshToken: valid_jwt }
    // WHEN: endpoint called
    // THEN:
    //   - Status 200 OK
    //   - Response: { token: new_JWT, expiresIn: 86400 }
  });

  it('should reject expired refresh token', () => {
    // GIVEN: refresh token older than 7 days
    // WHEN: endpoint called
    // THEN: Status 401 Unauthorized
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('should invalidate session', () => {
    // GIVEN: valid JWT token in Authorization header
    // WHEN: endpoint called
    // THEN:
    //   - Status 200 OK
    //   - Session deleted from Redis
    //   - Token no longer accepted for API calls
  });
});

describe('GET /api/v1/auth/me', () => {
  it('should return current user info (requires auth)', () => {
    // GIVEN: valid JWT in Authorization header
    // WHEN: endpoint called
    // THEN:
    //   - Status 200 OK
    //   - Response: { userId, email, username, createdAt }
  });

  it('should return 401 without valid token', () => {
    // GIVEN: no Authorization header
    // WHEN: endpoint called
    // THEN: Status 401 Unauthorized
  });
});
```

#### Spec 5.2: Device Registration Endpoints

```typescript
describe('POST /api/v1/devices/register-init', () => {
  it('should generate registration code', () => {
    // GIVEN: POST body { deviceName, deviceType, deviceUuid }
    // WHEN: endpoint called with valid JWT
    // THEN:
    //   - Status 200 OK
    //   - Response: {
    //       registrationCode: "X7K9M2",
    //       registrationToken: JWT,
    //       expiresIn: 3600
    //     }
  });

  it('should require authentication', () => {
    // GIVEN: no Authorization header
    // WHEN: endpoint called
    // THEN: Status 401 Unauthorized
  });
});

describe('POST /api/v1/devices/register-confirm', () => {
  it('should confirm registration with code and optional password', () => {
    // GIVEN: POST body { registrationCode, devicePassword (optional) }
    // WHEN: endpoint called with valid registrationToken in header
    // THEN:
    //   - Status 200 OK
    //   - Response: { deviceId: UUID, registrationSuccess: true }
    //   - Device marked is_registered=true
  });

  it('should reject invalid or expired code', () => {
    // GIVEN: code older than 1 hour or wrong code
    // WHEN: endpoint called
    // THEN: Status 400 Bad Request
  });
});

describe('GET /api/v1/devices', () => {
  it('should list all devices for authenticated user', () => {
    // GIVEN: valid JWT, user with 3 devices
    // WHEN: endpoint called
    // THEN:
    //   - Status 200 OK
    //   - Response: {
    //       devices: [
    //         { id, name, type, isActive, lastSeenAt, createdAt },
    //         ...
    //       ]
    //     }
  });
});

describe('GET /api/v1/devices/{deviceId}', () => {
  it('should return device details with drives', () => {
    // GIVEN: valid device ID, valid JWT
    // WHEN: endpoint called
    // THEN:
    //   - Status 200 OK
    //   - Response: {
    //       id, name, type, isActive, drives: [
    //         { id, mountPoint, driveName, totalSize, usedSize },
    //         ...
    //       ]
    //     }
  });

  it('should return 403 if device not owned by user', () => {
    // GIVEN: deviceId owned by another user
    // WHEN: endpoint called by different user
    // THEN: Status 403 Forbidden
  });
});

describe('POST /api/v1/devices/{deviceId}/heartbeat', () => {
  it('should update device online status', () => {
    // GIVEN: POST body { status: "online" }
    // WHEN: endpoint called by device
    // THEN:
    //   - Status 200 OK
    //   - UPDATE devices SET last_seen_at = NOW(), is_active = true
  });
});
```

---

## Phase 2: Storage Access (Weeks 4-6)

### Module 6: File Access Service

**File**: `backend/src/modules/storage/file-access.service.ts`  
**Tests**: `backend/tests/integration/file-access.spec.ts`

#### Spec 6.1: Folder Listing

```typescript
describe('FileAccessService.listFolders()', () => {
  it('should list subfolders with pagination (20 per page)', () => {
    // GIVEN: folder with 50 subfolders
    // WHEN: listFolders(folderId, limit=20, offset=0)
    // THEN: return {
    //         folders: [ { id, name, path }, ... (20 items) ],
    //         total: 50,
    //         hasMore: true
    //       }
  });

  it('should check READ permission before listing', () => {
    // GIVEN: user without READ permission on folder
    // WHEN: listFolders(folderId)
    // THEN: throw ForbiddenError
  });

  it('should build folder hierarchy with parent references', () => {
    // GIVEN: nested folders
    // WHEN: listFolders()
    // THEN: each folder has { parentFolderId, breadcrumbs: [...] }
  });

  it('should show password-protected status', () => {
    // GIVEN: password-protected folder
    // WHEN: listFolders()
    // THEN: return { isPasswordProtected: true, requiresPassword: true }
  });
});
```

#### Spec 6.2: File Listing

```typescript
describe('FileAccessService.listFiles()', () => {
  it('should return file metadata (name, size, type)', () => {
    // GIVEN: folder with files
    // WHEN: listFiles(folderId)
    // THEN: return {
    //         files: [
    //           { id, name, sizeBytes, mimeType, lastModified, isPasswordProtected },
    //           ...
    //         ]
    //       }
  });

  it('should support pagination and sorting', () => {
    // GIVEN: 100 files in folder
    // WHEN: listFiles(folderId, limit=25, offset=50, sort="name_asc")
    // THEN: return files 50-74, sorted by name ascending
  });

  it('should filter by file type', () => {
    // GIVEN: folder with .pdf, .jpg, .mp4 files
    // WHEN: listFiles(folderId, mimeType="video/*")
    // THEN: return only video files
  });
});
```

#### Spec 6.3: File Streaming & Download

```typescript
describe('FileAccessService.downloadFile()', () => {
  it('should stream file content in 1MB chunks', () => {
    // GIVEN: 5GB file
    // WHEN: downloadFile(fileId)
    // THEN:
    //   - Return readable stream
    //   - Response headers: Content-Type, Content-Length
    //   - Stream data in 1MB chunks
  });

  it('should verify password if file protected', () => {
    // GIVEN: password-protected file, password not provided
    // WHEN: downloadFile(fileId)
    // THEN: throw PasswordRequiredError 403
  });

  it('should allow download with correct password', () => {
    // GIVEN: password-protected file, correct password provided
    // WHEN: downloadFile(fileId, password)
    // THEN: stream file content
  });

  it('should support Range requests for resumable downloads', () => {
    // GIVEN: GET headers: Range: bytes=0-1048575
    // WHEN: downloadFile()
    // THEN:
    //   - Status 206 Partial Content
    //   - Return only requested byte range
    //   - Allow resuming interrupted downloads
  });

  it('should log file access for audit', () => {
    // GIVEN: file downloaded
    // WHEN: downloadFile() completes
    // THEN: INSERT audit_logs (userId, fileId, action="DOWNLOAD")
  });

  it('should enforce permission checks', () => {
    // GIVEN: user without READ permission
    // WHEN: downloadFile()
    // THEN: throw ForbiddenError
  });
});
```

#### Spec 6.4: Batch Download (ZIP)

```typescript
describe('FileAccessService.downloadZip()', () => {
  it('should create ZIP archive on-the-fly (streaming)', () => {
    // GIVEN: POST body { fileIds: [...] }
    // WHEN: downloadZip(fileIds)
    // THEN:
    //   - Stream ZIP response
    //   - Archive includes all files with original folder structure
    //   - No temporary files on disk
  });

  it('should limit ZIP size to 2GB', () => {
    // GIVEN: files totaling 2.5GB
    // WHEN: downloadZip()
    // THEN: throw FileSizeLimitError "Total size exceeds 2GB limit"
  });

  it('should check permission on each file', () => {
    // GIVEN: 10 files, user has permission for 8
    // WHEN: downloadZip(all 10 fileIds)
    // THEN: Include only 8 files user can access
  });
});
```

#### Spec 6.5: Search

```typescript
describe('FileAccessService.search()', () => {
  it('should full-text search by filename', () => {
    // GIVEN: files named "financial_report.pdf", "monthly_report.txt"
    // WHEN: search("financial")
    // THEN: return ["financial_report.pdf"]
  });

  it('should filter by MIME type (file extension)', () => {
    // GIVEN: folder with .pdf, .jpg, .mp4
    // WHEN: search(mimeType="image/*")
    // THEN: return only ["image.jpg"]
  });

  it('should search within user\'s accessible files only', () => {
    // GIVEN: user with restricted access
    // WHEN: search()
    // THEN: return results only from permitted folders/files
  });

  it('should handle large result sets with pagination', () => {
    // GIVEN: search returning 10,000 results
    // WHEN: search(query, limit=100)
    // THEN: return paginated results, support offset
  });
});
```

---

## Phase 3: Tunneling & Real-time (Weeks 7-9)

### Module 7: Real-time Sync Service

**File**: `backend/src/modules/sync/sync.service.ts`  
**Tests**: `backend/tests/integration/sync.spec.ts`

#### Spec 7.1: File System Monitoring (Client)

```typescript
describe('FileSystemMonitorService.watch()', () => {
  it('should detect file creation events', async () => {
    // GIVEN: chokidar watching directory
    // WHEN: new file created
    // THEN: emit { type: 'CREATED', path, size, timestamp }
  });

  it('should detect file modification events', async () => {
    // GIVEN: file being monitored
    // WHEN: file content modified
    // THEN: emit { type: 'MODIFIED', path, newSize, timestamp }
  });

  it('should detect file deletion events', async () => {
    // GIVEN: file in tracked directory
    // WHEN: file deleted
    // THEN: emit { type: 'DELETED', path, timestamp }
  });

  it('should batch rapid events (debounce 500ms)', () => {
    // GIVEN: 50 files created in 1 second
    // WHEN: monitor 500ms
    // THEN: send 1 batch message, not 50
  });

  it('should ignore temporary files (.tmp, .swp)', () => {
    // GIVEN: .tmp or .swp file created
    // WHEN: monitored
    // THEN: do NOT emit event
  });
});
```

#### Spec 7.2: Event Transmission to Backend

```typescript
describe('FileMonitorService.transmitEvents()', () => {
  it('should send file events to backend within 2 seconds', async () => {
    // GIVEN: file created on client
    // WHEN: event emitted
    // THEN: POST /api/v1/sync/events within 2000ms
  });

  it('should queue events if offline, replay when reconnected', () => {
    // GIVEN: client offline (no server connection)
    // WHEN: files created locally
    // THEN:
    //   - Store events in local queue (SQLite)
    //   - On reconnect, replay queued events
    //   - Maintain order (FIFO)
  });

  it('should prevent duplicate event transmission', () => {
    // GIVEN: event queued and transmitted
    // WHEN: reconnect triggers replay
    // THEN: check if event already processed, skip duplicate
  });
});
```

#### Spec 7.3: WebSocket Broadcasting

```typescript
describe('SyncService.broadcastChanges()', () => {
  it('should push file changes to subscribed frontend clients', async () => {
    // GIVEN: WebSocket client subscribed to device:123:changes
    // WHEN: file modified on device
    // THEN: emit { type: 'FILE_MODIFIED', fileId, size, timestamp }
  });

  it('should only push to authorized users', () => {
    // GIVEN: user without READ permission
    // WHEN: file modified
    // THEN: do NOT send event to unauthorized user
  });

  it('should handle multiple concurrent subscribers', () => {
    // GIVEN: 1000+ users viewing same device
    // WHEN: file created
    // THEN: broadcast to all subscribed, <100ms latency
  });

  it('should clean up subscriptions when client disconnects', () => {
    // GIVEN: WebSocket client connected
    // WHEN: connection closed
    // THEN: remove from subscribers, clean up resources
  });
});
```

---

## Phase 4: Frontend Development (Weeks 10-12)

### Module 8: Frontend Components & Screens

**Tests**: `frontend/__tests__/integration/`

#### Spec 8.1: LoginScreen

```typescript
describe('LoginScreen', () => {
  it('should validate email format before submit', () => {
    // GIVEN: LoginScreen rendered
    // WHEN: user enters "invalid", presses submit
    // THEN: show validation error, do NOT call API
  });

  it('should call authService.login on valid input', () => {
    // GIVEN: valid email and password
    // WHEN: user presses submit
    // THEN: call authService.login(email, password)
  });

  it('should store JWT in secure storage on success', () => {
    // GIVEN: login response with token
    // WHEN: response received
    // THEN: save token to AsyncStorage (encrypted on mobile)
  });

  it('should navigate to DeviceList on success', () => {
    // GIVEN: login successful
    // WHEN: token stored
    // THEN: navigate('DeviceList')
  });

  it('should display error on login failure', () => {
    // GIVEN: invalid credentials
    // WHEN: login response = 401
    // THEN: show error toast
  });
});
```

#### Spec 8.2: DeviceListScreen

```typescript
describe('DeviceListScreen', () => {
  it('should load and display devices on mount', () => {
    // GIVEN: user with 3 devices
    // WHEN: screen loads
    // THEN: fetch /api/v1/devices, display in list
  });

  it('should show device online/offline status', () => {
    // GIVEN: device with lastSeenAt < 5 min ago
    // WHEN: rendered
    // THEN: show green "Online" indicator
  });

  it('should navigate to FileBrowser on device tap', () => {
    // GIVEN: device in list
    // WHEN: user taps device
    // THEN: navigate('FileBrowser', { deviceId })
  });

  it('should allow adding new device (registration)', () => {
    // GIVEN: "+" button in header
    // WHEN: user taps
    // THEN: navigate to registration flow, show QR code
  });
});
```

#### Spec 8.3: FileBrowserScreen

```typescript
describe('FileBrowserScreen', () => {
  it('should load drives on mount', () => {
    // GIVEN: device ID
    // WHEN: screen mounts
    // THEN: fetch /api/v1/devices/{id}/drives, display list
  });

  it('should fetch subfolders when folder tapped', () => {
    // GIVEN: folder displayed
    // WHEN: user taps
    // THEN: fetch /api/v1/folders/{id}/folders, update UI
  });

  it('should show breadcrumb navigation', () => {
    // GIVEN: at /drive/folder1/subfolder2
    // WHEN: rendered
    // THEN: show breadcrumb "Drive > Folder1 > Subfolder2"
    //       allow clicking to navigate back
  });

  it('should stream file download with progress', () => {
    // GIVEN: large file (500MB)
    // WHEN: user taps download
    // THEN: show progress bar updating every 100ms
  });

  it('should prompt for password if file protected', () => {
    // GIVEN: password-protected file
    // WHEN: download tapped
    // THEN: show modal for password entry
  });

  it('should receive real-time file updates', () => {
    // GIVEN: WebSocket subscribed to device:changes
    // WHEN: file created on device
    // THEN: UI updates (no manual refresh needed)
  });

  it('should show device offline status', () => {
    // GIVEN: device offline
    // WHEN: subscribed to device:status
    // THEN: show "Device Offline" banner
  });
});
```

---

## Testing Checklist

Before marking module as complete:

- [ ] All unit tests written and passing
- [ ] All integration tests written and passing
- [ ] E2E tests for critical user flows
- [ ] Test coverage > 80%
- [ ] No console warnings or errors
- [ ] Performance tests pass (latency < spec)
- [ ] Security tests pass (no plaintext passwords, etc.)
- [ ] Documentation updated

---

## Running Tests

```bash
# Run all unit tests
npm run test:unit

# Run integration tests
npm run test:integration

# Run with coverage
npm run test:coverage

# Watch mode (for development)
npm run test:watch

# Run specific test file
npm test -- auth.service.spec.ts
```

---

**Last Updated**: 2026-09-07  
**Maintained By**: PCS Development Team  
**Status**: Specifications for Phase 1-4 defined, ready for implementation
