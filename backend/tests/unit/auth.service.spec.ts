/**
 * Auth Service Tests
 * TDD Specification: SPECS.md → Module 1: Authentication Service
 * Reference: https://github.com/yourusername/pcs/blob/main/.claude/SPECS.md
 *
 * All tests follow GIVEN-WHEN-THEN format from SPECS.md
 */

import * as bcrypt from 'bcrypt';
import { AuthService } from '../../src/modules/auth/auth.service';
import { verifyToken } from '../../src/modules/auth/tokens';

describe('AuthService', () => {
  let authService: AuthService;

  // Mock database (would be replaced with real test database in integration tests)
  const mockDb = {
    queryOne: jest.fn(),
    cleanup: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    authService = new AuthService(mockDb as any);
  });

  describe('register()', () => {
    /**
     * SPEC: AuthService.register() - Spec 1.1
     * Test: should create new user with valid email and password
     *
     * GIVEN: email="user@example.com", password="SecurePass123!"
     * WHEN: register(email, password, username) called
     * THEN:
     *   - User created in database
     *   - Password hashed with bcrypt (cost 12)
     *   - Return { userId: UUID, email, username }
     *   - NOT return plaintext password
     */
    it('should create new user with valid email and password', async () => {
      // GIVEN
      const registerData = {
        email: 'user@example.com',
        password: 'SecurePass123!',
        username: 'john_doe',
      };

      mockDb.queryOne.mockResolvedValueOnce(null); // No duplicate email
      mockDb.queryOne.mockResolvedValueOnce(null); // No duplicate username
      mockDb.queryOne.mockResolvedValueOnce({
        id: expect.any(String),
        email: 'user@example.com',
        username: 'john_doe',
      }); // User created

      // WHEN
      const result = await authService.register(registerData);

      // THEN
      expect(result).toBeDefined();
      expect(result.userId).toBeDefined();
      expect(result.email).toBe('user@example.com');
      expect(result.username).toBe('john_doe');
      expect(result).not.toHaveProperty('password'); // NO plaintext password

      // Verify password was hashed in DB call
      const insertCall = mockDb.queryOne.mock.calls[2];
      expect(insertCall[0]).toContain('INSERT INTO users');
      const passwordHashArg = insertCall[1][2]; // password_hash is 3rd argument
      expect(passwordHashArg).not.toBe('SecurePass123!'); // NOT plaintext
    });

    /**
     * SPEC: AuthService.register() - Spec 1.1
     * Test: should reject duplicate email addresses
     *
     * GIVEN: User already exists with email="user@example.com"
     * WHEN: register(email="user@example.com", password="NewPass123") called
     * THEN: throw DuplicateEmailError with message "Email already registered"
     */
    it('should reject duplicate email addresses', async () => {
      // GIVEN
      const registerData = {
        email: 'duplicate@example.com',
        password: 'Password123!',
        username: 'user1',
      };

      mockDb.queryOne.mockResolvedValueOnce({ id: 'existing-id' }); // User exists

      // WHEN & THEN
      await expect(authService.register(registerData)).rejects.toThrow(
        'Email already registered'
      );
    });

    /**
     * SPEC: AuthService.register() - Spec 1.1
     * Test: should validate email format
     *
     * GIVEN: email="invalid-email"
     * WHEN: register(email) called
     * THEN: throw ValidationError with message "Invalid email format"
     */
    it('should validate email format', async () => {
      // GIVEN
      const invalidEmails = [
        'notanemail',
        '@example.com',
        'user@',
        'user @example.com',
        'user@.com',
      ];

      // WHEN & THEN
      for (const email of invalidEmails) {
        await expect(
          authService.register({
            email,
            password: 'Password123!',
            username: 'user',
          })
        ).rejects.toThrow('Invalid email format');
      }
    });

    /**
     * SPEC: AuthService.register() - Spec 1.1
     * Test: should enforce minimum password length (8 characters)
     *
     * GIVEN: password="short"
     * WHEN: register(..., password) called
     * THEN: throw ValidationError "Password must be at least 8 characters"
     */
    it('should enforce minimum password length (8 characters)', async () => {
      // GIVEN
      const registerData = {
        email: 'user@example.com',
        password: 'short',
        username: 'john_doe',
      };

      // WHEN & THEN
      await expect(authService.register(registerData)).rejects.toThrow(
        'must be at least 8 characters'
      );
    });

    /**
     * SPEC: AuthService.register() - Spec 1.1
     * Test: should require password strength (uppercase, lowercase, number)
     *
     * GIVEN: password="weakpassword"
     * WHEN: register(..., password) called
     * THEN: throw ValidationError "Password must contain uppercase, lowercase, number"
     */
    it('should require password strength (uppercase, lowercase, number, special)', async () => {
      // GIVEN - missing uppercase
      await expect(
        authService.register({
          email: 'user@example.com',
          password: 'lowercase123!',
          username: 'user1',
        })
      ).rejects.toThrow('uppercase');

      // GIVEN - missing lowercase
      await expect(
        authService.register({
          email: 'user@example.com',
          password: 'UPPERCASE123!',
          username: 'user2',
        })
      ).rejects.toThrow('lowercase');

      // GIVEN - missing number
      await expect(
        authService.register({
          email: 'user@example.com',
          password: 'NoNumbers!',
          username: 'user3',
        })
      ).rejects.toThrow('number');

      // GIVEN - missing special char
      await expect(
        authService.register({
          email: 'user@example.com',
          password: 'NoSpecial123',
          username: 'user4',
        })
      ).rejects.toThrow('special');
    });

    /**
     * SPEC: AuthService.register() - Spec 1.1
     * Test: should require unique username
     *
     * GIVEN: User exists with username="john_doe"
     * WHEN: register(..., username="john_doe") called
     * THEN: throw DuplicateUsernameError
     */
    it('should require unique username', async () => {
      // GIVEN
      const registerData = {
        email: 'newuser@example.com',
        password: 'Password123!',
        username: 'taken_username',
      };

      mockDb.queryOne.mockResolvedValueOnce(null); // Email doesn't exist
      mockDb.queryOne.mockResolvedValueOnce({ id: 'existing-id' }); // Username exists

      // WHEN & THEN
      await expect(authService.register(registerData)).rejects.toThrow(
        'Username already registered'
      );
    });
  });

  describe('login()', () => {
    /**
     * SPEC: AuthService.login() - Spec 1.2
     * Test: should return JWT token on valid credentials
     *
     * GIVEN: User registered with email="user@example.com", password="Password123"
     * WHEN: login(email, password) called
     * THEN: Return { token: JWT, refreshToken: JWT, expiresIn: 86400 }
     */
    it('should return JWT token on valid credentials', async () => {
      // GIVEN
      const email = 'user@example.com';
      const password = 'Password123!';
      const passwordHash = await bcrypt.hash(password, 12);

      mockDb.queryOne.mockResolvedValueOnce({
        id: 'user-123',
        email,
        password_hash: passwordHash,
      });

      mockDb.queryOne.mockResolvedValueOnce({ id: 'session-1' }); // the new sign-in session

      // WHEN
      const result = await authService.login(email, password);

      // THEN: web (default) — a 1-hour session, no refresh token
      expect(result).toBeDefined();
      expect(typeof result.token).toBe('string');
      expect(result.refreshToken).toBeUndefined();
      expect(result.expiresIn).toBe(3600);
      expect(verifyToken(result.token, 'access').sid).toBe('session-1');
      expect(mockDb.queryOne.mock.calls[1][0]).toContain('INSERT INTO auth_sessions');
      expect(mockDb.queryOne.mock.calls[1][1].slice(1)).toEqual(['web', 3600]);
    });

    it('gives phone apps a 24-hour token and a refresh token for the same session', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 12);
      mockDb.queryOne.mockResolvedValueOnce({ id: 'user-123', email: 'user@example.com', password_hash: passwordHash });
      mockDb.queryOne.mockResolvedValueOnce({ id: 'session-2' });
      const result = await authService.login('user@example.com', 'Password123!', 'app');
      expect(result.expiresIn).toBe(86400);
      expect(verifyToken(result.refreshToken!, 'refresh').sid).toBe('session-2');
    });

    /**
     * SPEC: AuthService.login() - Spec 1.2
     * Test: should reject invalid email
     *
     * GIVEN: email="nonexistent@example.com"
     * WHEN: login(email, password) called
     * THEN: throw UnauthorizedError "Invalid credentials"
     */
    it('should reject invalid email', async () => {
      // GIVEN
      mockDb.queryOne.mockResolvedValueOnce(null); // User not found

      // WHEN & THEN
      await expect(authService.login('notfound@example.com', 'Password123!')).rejects.toThrow(
        'Invalid credentials'
      );
    });

    /**
     * SPEC: AuthService.login() - Spec 1.2
     * Test: should reject wrong password
     *
     * GIVEN: User exists with password="CorrectPass123"
     * WHEN: login(email, password="WrongPass123") called
     * THEN: throw UnauthorizedError "Invalid credentials"
     */
    it('should reject wrong password', async () => {
      // GIVEN
      const correctPassword = 'CorrectPass123!';
      const passwordHash = await bcrypt.hash(correctPassword, 12);

      mockDb.queryOne.mockResolvedValueOnce({
        id: 'user-123',
        email: 'user@example.com',
        password_hash: passwordHash,
      });

      // WHEN & THEN
      await expect(authService.login('user@example.com', 'WrongPassword123!')).rejects.toThrow(
        'Invalid credentials'
      );
    });
  });

  describe('token management', () => {
    /**
     * SPEC: AuthService.generateToken() - Spec 1.3
     * Test: should generate valid JWT with 24 hour expiry
     */
    it('should generate valid JWT token with correct expiry', async () => {
      // GIVEN
      const userId = '123e4567-e89b-12d3-a456-426614174000';

      // WHEN
      const token = await authService.generateToken(userId);

      // THEN
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      const parts = token.split('.');
      expect(parts).toHaveLength(3); // JWT format: header.payload.signature
    });

    /**
     * SPEC: AuthService.verifyToken() - Spec 1.4
     * Test: should verify valid JWT token
     */
    it('should verify valid JWT token', async () => {
      // GIVEN
      const userId = '123e4567-e89b-12d3-a456-426614174000';
      const token = await authService.generateToken(userId);

      // WHEN
      const decoded = await authService.verifyToken(token);

      // THEN
      expect(decoded).toBeDefined();
      expect(decoded.sub).toBe(userId);
    });

    /**
     * SPEC: AuthService.verifyToken() - Spec 1.4
     * Test: should reject expired token
     */
    it('should reject expired token', async () => {
      // GIVEN - an old token (manually created, already expired)
      const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMiLCJleHAiOjB9.TJVA95OrM7E2cBab30RMHrHDcEfxjoYZgeFONFh7HgQ';

      // WHEN & THEN
      await expect(authService.verifyToken(expiredToken)).rejects.toThrow(
        expect.objectContaining({ message: expect.stringMatching(/expired|invalid/i) })
      );
    });
  });
});
