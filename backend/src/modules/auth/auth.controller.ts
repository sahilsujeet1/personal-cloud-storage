/**
 * Authentication Controller
 * TDD Implementation: SPECS.md → Module 5 → Spec 5.1: Authentication Endpoints
 *
 * REST API endpoints for:
 * - User registration
 * - User login
 * - Token refresh
 * - Logout
 * - Get current user info
 */

import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  UseInterceptors,
  Request,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { RateLimit, RATE_LIMITS } from '../../common/decorators/rate-limit.decorator';
import { RateLimitInterceptor } from '../../common/interceptors/rate-limit.interceptor';
import { AuthService, RegisterRequest, LoginRequest, ValidationError, DuplicateEmailError, DuplicateUsernameError, InvalidCredentialsError, TokenExpiredError, JWT_EXPIRY_SECONDS, sessionClient } from './auth.service';
import { isSessionActive } from './sessions';
import { JwtAuthGuard } from './jwt-auth.guard';

// DTO: Refresh token request
export interface RefreshTokenRequest {
  refreshToken: string;
}

/** Sign-in from the web app ("web", the default: 1-hour session) or a phone app ("app"). */
type WithClient = { client?: string };

// DTO: Refresh token response
export interface RefreshTokenResponse {
  token: string;
  expiresIn: number;
}

// DTO: Logout response
export interface LogoutResponse {
  success: boolean;
}

// DTO: User info response
export interface UserInfoResponse {
  userId: string;
  email: string;
  username: string;
  createdAt: Date;
}

// DTO: Register response
export interface RegisterResponse {
  userId: string;
  email: string;
  username: string;
  token: string;
  refreshToken?: string;
  expiresIn: number;
}

// DTO: Login response
export interface LoginResponse {
  token: string;
  refreshToken?: string; // phone apps only
  expiresIn: number;
}

@Controller('v1/auth')
@UseInterceptors(RateLimitInterceptor)
export class AuthController {
  constructor(private authService: AuthService) {}

  /**
   * POST /api/v1/auth/register
   * SPEC: SPECS.md → Module 5 → Spec 5.1
   *
   * Register new user with email, password, username
   * Returns: { userId, token, refreshToken }
   * Status: 201 Created
   *
   * Rate Limit: 3 attempts per minute
   *
   * @throws ValidationError (400) - Invalid email or weak password
   * @throws DuplicateEmailError (409) - Email already registered
   * @throws DuplicateUsernameError (409) - Username already registered
   * @throws TooManyRequestsException (429) - Rate limit exceeded
   */
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @RateLimit(RATE_LIMITS.AUTH_REGISTER.limit, RATE_LIMITS.AUTH_REGISTER.windowMs)
  async register(@Body() registerRequest: RegisterRequest & WithClient): Promise<RegisterResponse> {
    try {
      // Validate request body exists
      if (!registerRequest.email || !registerRequest.password || !registerRequest.username) {
        throw new BadRequestException('email, password, and username are required');
      }

      // Call auth service (will throw on validation errors)
      const user = await this.authService.register(registerRequest);

      // Signed in right away: a session like a sign-in
      const session = await this.authService.startSession(user.userId, sessionClient(registerRequest.client));

      return {
        userId: user.userId,
        email: user.email,
        username: user.username,
        ...session,
      };
    } catch (error) {
      // Handle validation errors (400)
      if (error instanceof ValidationError) {
        throw new BadRequestException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle duplicate email (409)
      if (error instanceof DuplicateEmailError) {
        throw new ConflictException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle duplicate username (409)
      if (error instanceof DuplicateUsernameError) {
        throw new ConflictException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }

  /**
   * POST /api/v1/auth/login
   * SPEC: SPECS.md → Module 5 → Spec 5.1
   *
   * Authenticate user with email and password
   * Returns: { token, refreshToken, expiresIn }
   * Status: 200 OK
   *
   * Rate Limit: 5 attempts per minute
   *
   * @throws InvalidCredentialsError (401) - Wrong email or password
   * @throws TooManyRequestsException (429) - Rate limit exceeded
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @RateLimit(RATE_LIMITS.AUTH_LOGIN.limit, RATE_LIMITS.AUTH_LOGIN.windowMs)
  async login(@Body() loginRequest: LoginRequest & WithClient): Promise<LoginResponse> {
    try {
      // Validate request body
      if (!loginRequest.email || !loginRequest.password) {
        throw new BadRequestException('email and password are required');
      }

      // Call auth service (will throw InvalidCredentialsError if wrong)
      const result = await this.authService.login(loginRequest.email, loginRequest.password, sessionClient(loginRequest.client));

      return {
        token: result.token,
        ...(result.refreshToken ? { refreshToken: result.refreshToken } : {}),
        expiresIn: result.expiresIn,
      };
    } catch (error) {
      // Handle invalid credentials (401)
      if (error instanceof InvalidCredentialsError) {
        throw new UnauthorizedException({
          error: error.message,
          code: error.code,
        });
      }

      throw error;
    }
  }

  /**
   * POST /api/v1/auth/refresh
   * SPEC: SPECS.md → Module 5 → Spec 5.1
   *
   * Issue new access token from refresh token
   * Refresh token must be valid and not expired (7 days)
   *
   * @throws TokenExpiredError (401) - Refresh token expired
   * @throws InvalidTokenError (401) - Token invalid or malformed
   */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() refreshRequest: RefreshTokenRequest): Promise<RefreshTokenResponse> {
    try {
      // Validate request body
      if (!refreshRequest.refreshToken) {
        throw new BadRequestException('refreshToken is required');
      }

      // Verify refresh token
      const payload = await this.authService.verifyToken(refreshRequest.refreshToken, 'refresh');

      if (!payload.sub) {
        throw new UnauthorizedException('Invalid token payload');
      }
      // The session must still be active (not signed out)
      const sid = typeof payload.sid === 'string' ? payload.sid : undefined;
      if (sid && !(await isSessionActive(sid))) {
        throw new UnauthorizedException({ error: 'This session has ended. Sign in again.', code: 'SESSION_ENDED' });
      }

      // Generate new access token (same session)
      const token = await this.authService.generateToken(payload.sub, sid);

      return {
        token,
        expiresIn: JWT_EXPIRY_SECONDS,
      };
    } catch (error) {
      // Handle token errors (401)
      if (error instanceof TokenExpiredError || error instanceof InvalidCredentialsError) {
        throw new UnauthorizedException({
          error: error.message,
          code: error.code,
        });
      }

      // Handle other JWT errors
      if (error instanceof Error && error.message.includes('Invalid token')) {
        throw new UnauthorizedException({
          error: error.message,
          code: 'INVALID_TOKEN',
        });
      }

      throw error;
    }
  }

  /**
   * POST /api/v1/auth/logout
   * SPEC: SPECS.md → Module 5 → Spec 5.1
   *
   * Invalidate user session and token
   * Requires valid JWT in Authorization header
   *
   * @throws UnauthorizedException (401) - No valid token provided
   */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async logout(@Request() req: any): Promise<LogoutResponse> {
    // Revoke the session: its access and refresh tokens (and file links) stop working
    if (req.user?.sessionId) await this.authService.endSession(req.user.sessionId);
    return { success: true };
  }

  /**
   * GET /api/v1/auth/me
   * SPEC: SPECS.md → Module 5 → Spec 5.1
   *
   * Get current authenticated user's information
   * Requires valid JWT in Authorization header
   *
   * @throws UnauthorizedException (401) - No valid token provided, or user deleted
   */
  @Get('me')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async getCurrentUser(@Request() req: any): Promise<UserInfoResponse> {
    try {
      return await this.authService.getUser(req.user.userId);
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        throw new UnauthorizedException({ error: 'User not found', code: 'INVALID_TOKEN' });
      }
      throw error;
    }
  }
}
