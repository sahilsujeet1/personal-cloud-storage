/**
 * Authentication Service
 * TDD Implementation: SPECS.md → Module 1: Authentication Service
 *
 * Handles:
 * - User registration with email validation and bcrypt hashing
 * - User login with JWT token generation
 * - Token verification and refresh
 * - Session management
 * - Password reset flow (future)
 */

import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { signToken, verifyToken, TokenType } from './tokens';
import { forgetSession, setSessionLookup } from './sessions';

// Custom error types
export class AuthError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'AuthError';
  }
}

export class ValidationError extends AuthError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR');
  }
}

export class DuplicateEmailError extends AuthError {
  constructor() {
    super('Email already registered', 'DUPLICATE_EMAIL');
  }
}

export class DuplicateUsernameError extends AuthError {
  constructor() {
    super('Username already registered', 'DUPLICATE_USERNAME');
  }
}

export class InvalidCredentialsError extends AuthError {
  constructor() {
    super('Invalid credentials', 'INVALID_CREDENTIALS');
  }
}

export class TokenExpiredError extends AuthError {
  constructor(message = 'Token has expired') {
    super(message, 'TOKEN_EXPIRED');
  }
}

// Constants
const BCRYPT_COST = 12;
const PASSWORD_MIN_LENGTH = 8;
export const JWT_EXPIRY_SECONDS = 86400; // 24 hours (phone apps; renewed with the refresh token)
const REFRESH_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days
/** Web sessions end after one hour (no refresh token): sign in again. */
export const WEB_SESSION_SECONDS = 60 * 60;

/** Who signs in: the web app (short sessions) or a phone app. */
export type SessionClient = 'web' | 'app';
export const sessionClient = (value: unknown): SessionClient => (value === 'app' ? 'app' : 'web');

// DTO types
export interface RegisterRequest {
  email: string;
  password: string;
  username: string;
}

export interface RegisterResponse {
  userId: string;
  email: string;
  username: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  refreshToken?: string; // phone apps only
  expiresIn: number;
}

export interface TokenPayload {
  sub: string; // subject (user ID)
  type: TokenType;
  iat: number; // issued at
  exp: number; // expiration
  sid?: string; // sign-in session
}

export interface UserProfile {
  userId: string;
  email: string;
  username: string;
  createdAt: Date;
}

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(private db: DatabaseService) {}

  onModuleInit(): void {
    // Guards check every token's session here (revoked sessions end their tokens)
    setSessionLookup(async (sid) => {
      const row = await this.db.queryOne<{ revoked_at: Date | null; expires_at: Date }>(
        'SELECT revoked_at, expires_at FROM auth_sessions WHERE id = $1',
        [sid]
      );
      return row ? { revokedAt: row.revoked_at, expiresAt: row.expires_at } : null;
    });
  }

  /**
   * Starts a sign-in session and issues its tokens. Web: a 1-hour access token, no
   * refresh token. Phone apps: a 24-hour access token and a 7-day refresh token.
   */
  async startSession(userId: string, client: SessionClient): Promise<LoginResponse> {
    const lifetime = client === 'web' ? WEB_SESSION_SECONDS : REFRESH_EXPIRY_SECONDS;
    const session = await this.db.queryOne<{ id: string }>(
      `INSERT INTO auth_sessions (user_id, client, expires_at) VALUES ($1, $2, NOW() + make_interval(secs => $3)) RETURNING id`,
      [userId, client, lifetime]
    );
    const sid = session!.id;
    if (client === 'web') {
      return { token: signToken({ sub: userId, type: 'access', sid }, WEB_SESSION_SECONDS), expiresIn: WEB_SESSION_SECONDS };
    }
    return {
      token: signToken({ sub: userId, type: 'access', sid }, JWT_EXPIRY_SECONDS),
      refreshToken: signToken({ sub: userId, type: 'refresh', sid }, REFRESH_EXPIRY_SECONDS),
      expiresIn: JWT_EXPIRY_SECONDS,
    };
  }

  /** Signing out: the session's tokens stop working at once. */
  async endSession(sid: string): Promise<void> {
    await this.db.query('UPDATE auth_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL', [sid]);
    forgetSession(sid);
  }

  /**
   * Register a new user
   * SPEC: SPECS.md → Module 1 → Spec 1.1
   *
   * @throws ValidationError if email or password invalid
   * @throws DuplicateEmailError if email already registered
   * @throws DuplicateUsernameError if username already registered
   */
  async register(request: RegisterRequest): Promise<RegisterResponse> {
    const { email, password, username } = request;

    // Validate email format
    if (!this.isValidEmail(email)) {
      throw new ValidationError('Invalid email format');
    }

    // Validate password strength
    const passwordValidation = this.validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      throw new ValidationError(passwordValidation.errors.join(', '));
    }

    // Check for duplicate email
    const existingEmail = await this.db.queryOne(
      'SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL',
      [email.toLowerCase()] // Normalize email
    );

    if (existingEmail) {
      throw new DuplicateEmailError();
    }

    // Check for duplicate username
    const existingUsername = await this.db.queryOne(
      'SELECT id FROM users WHERE username = $1 AND deleted_at IS NULL',
      [username]
    );

    if (existingUsername) {
      throw new DuplicateUsernameError();
    }

    // Hash password with bcrypt (cost 12)
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    // Create user
    const userId = uuidv4();
    const now = new Date();

    const user = await this.db.queryOne(
      'INSERT INTO users (id, email, username, password_hash, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, email, username',
      [userId, email.toLowerCase(), username, passwordHash, now, now]
    );

    return {
      userId: user.id,
      email: user.email,
      username: user.username,
    };
  }

  /**
   * Authenticate user with email and password
   * SPEC: SPECS.md → Module 1 → Spec 1.2
   *
   * @throws InvalidCredentialsError if email not found or password wrong
   * @throws RateLimitError if too many failed attempts (future implementation)
   */
  async login(email: string, password: string, client: SessionClient = 'web'): Promise<LoginResponse> {
    // Find user by email (case-insensitive)
    const user = await this.db.queryOne(
      'SELECT id, email, password_hash FROM users WHERE email = $1 AND deleted_at IS NULL',
      [email.toLowerCase()]
    );

    // User not found
    if (!user) {
      throw new InvalidCredentialsError();
    }

    // Verify password
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      throw new InvalidCredentialsError();
    }

    return this.startSession(user.id, client);
  }

  /**
   * Generate JWT access token
   * SPEC: SPECS.md → Module 1 → Spec 1.3
   *
   * Token expires in 24 hours
   * Algorithm: HS256
   */
  async generateToken(userId: string, sid?: string): Promise<string> {
    return signToken({ sub: userId, type: 'access', ...(sid ? { sid } : {}) }, JWT_EXPIRY_SECONDS);
  }

  /**
   * Generate JWT refresh token
   * Token expires in 7 days
   * Used only for token refresh, not API access
   */
  async generateRefreshToken(userId: string): Promise<string> {
    return signToken({ sub: userId, type: 'refresh' }, REFRESH_EXPIRY_SECONDS);
  }

  /**
   * Verify JWT token of the expected type (access by default)
   * SPEC: SPECS.md → Module 1 → Spec 1.4
   *
   * @throws TokenExpiredError if token expired
   * @throws Error if token invalid, signature wrong, or wrong type
   */
  async verifyToken(token: string, expectedType: TokenType = 'access'): Promise<TokenPayload> {
    try {
      return verifyToken(token, expectedType) as TokenPayload;
    } catch (error) {
      if ((error as any).name === 'TokenExpiredError') {
        throw new TokenExpiredError();
      }
      throw new Error(`Invalid token format: ${(error as any).message}`);
    }
  }

  /**
   * Fetch the profile of an existing user
   * @throws InvalidCredentialsError if the user no longer exists
   */
  async getUser(userId: string): Promise<UserProfile> {
    const user = await this.db.queryOne(
      'SELECT id, email, username, created_at FROM users WHERE id = $1 AND deleted_at IS NULL',
      [userId]
    );

    if (!user) {
      throw new InvalidCredentialsError();
    }

    return {
      userId: user.id,
      email: user.email,
      username: user.username,
      createdAt: user.created_at,
    };
  }

  /**
   * Validate email format
   * Accepts most common email formats
   */
  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 255;
  }

  /**
   * Validate password strength
   * Requirements:
   * - At least 8 characters
   * - At least one uppercase letter
   * - At least one lowercase letter
   * - At least one number
   * - At least one special character (!@#$%^&*)
   */
  private validatePasswordStrength(
    password: string
  ): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (password.length < PASSWORD_MIN_LENGTH) {
      errors.push(`must be at least ${PASSWORD_MIN_LENGTH} characters`);
    }

    if (!/[A-Z]/.test(password)) {
      errors.push('must contain at least one uppercase letter');
    }

    if (!/[a-z]/.test(password)) {
      errors.push('must contain at least one lowercase letter');
    }

    if (!/\d/.test(password)) {
      errors.push('must contain at least one number');
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      errors.push('must contain at least one special character (!@#$%^&* etc.)');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }
}
