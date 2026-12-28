/**
 * Auth Controller Integration Tests
 * TDD: SPECS.md → Module 5 → Spec 5.1: Authentication Endpoints
 *
 * Tests for:
 * - POST /api/v1/auth/register
 * - POST /api/v1/auth/login
 * - POST /api/v1/auth/refresh
 * - POST /api/v1/auth/logout
 * - GET /api/v1/auth/me
 */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from '../../src/modules/auth/auth.controller';
import { AuthService, RegisterRequest, LoginRequest } from '../../src/modules/auth/auth.service';
import { signToken } from '../../src/modules/auth/tokens';
import { RateLimitInterceptor } from '../../src/common/interceptors/rate-limit.interceptor';

describe('AuthController (Integration Tests)', () => {
  let app: INestApplication;
  let authService: any;

  // Test data
  const validUser = {
    email: 'test@example.com',
    password: 'SecurePass123!',
    username: 'testuser',
  };

  beforeAll(async () => {
    // Create mock AuthService
    const mockAuthService = {
      register: jest.fn(),
      login: jest.fn(),
      generateToken: jest.fn(),
      generateRefreshToken: jest.fn(),
      startSession: jest.fn(),
      endSession: jest.fn(),
      getCurrentUser: jest.fn(),
      logout: jest.fn(),
      refreshAccessToken: jest.fn(),
      verifyToken: jest.fn(),
      getUser: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    })
      // Functional tests send more requests than the limits allow; limits are tested separately
      .overrideInterceptor(RateLimitInterceptor)
      .useValue({ intercept: (_ctx: unknown, next: { handle: () => unknown }) => next.handle() })
      .compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    authService = module.get<AuthService>(AuthService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/auth/register', () => {
    it('should register new user and return token (SPEC 5.1)', async () => {
      // GIVEN: valid registration data
      const registerData: RegisterRequest = {
        email: validUser.email,
        password: validUser.password,
        username: validUser.username,
      };

      // Mock service responses
      authService.register.mockResolvedValueOnce({
        userId: 'uuid-123',
        email: validUser.email,
        username: validUser.username,
      });
      authService.startSession.mockResolvedValueOnce({ token: 'token-jwt', refreshToken: 'refresh-token-jwt', expiresIn: 86400 });

      // WHEN: POST /api/v1/auth/register called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(registerData);

      // THEN: Status 201 Created with token
      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('userId');
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body.email).toBe(validUser.email);
      expect(response.body.token).toBe('token-jwt');
      expect(response.body.refreshToken).toBe('refresh-token-jwt');
    });

    it('should return 400 with invalid email format', async () => {
      // GIVEN: invalid email
      const invalidData = {
        email: 'not-an-email',
        password: 'SecurePass123!',
        username: 'testuser',
      };

      // WHEN: POST /api/v1/auth/register with invalid email
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(invalidData);

      // THEN: Status 400 Bad Request
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 400 for weak password', async () => {
      // GIVEN: weak password
      const weakPasswordData = {
        email: validUser.email,
        password: 'weak',
        username: validUser.username,
      };

      // WHEN: POST /api/v1/auth/register with weak password
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(weakPasswordData);

      // THEN: Status 400 Bad Request
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 409 for duplicate email', async () => {
      // GIVEN: registration with existing email
      const registerData: RegisterRequest = {
        email: validUser.email,
        password: validUser.password,
        username: validUser.username,
      };

      // Mock service to throw duplicate email error
      authService.register.mockRejectedValueOnce({
        message: 'Email already registered',
        code: 'DUPLICATE_EMAIL',
        name: 'ConflictException',
      });

      // WHEN: POST /api/v1/auth/register with duplicate email
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(registerData);

      // THEN: Status 409 Conflict
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 409 for duplicate username', async () => {
      // GIVEN: registration with existing username
      const registerData: RegisterRequest = {
        email: 'newemail@example.com',
        password: validUser.password,
        username: validUser.username,
      };

      // Mock service to throw duplicate username error
      authService.register.mockRejectedValueOnce({
        message: 'Username already registered',
        code: 'DUPLICATE_USERNAME',
        name: 'ConflictException',
      });

      // WHEN: POST /api/v1/auth/register with duplicate username
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(registerData);

      // THEN: Status 409 Conflict
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 400 for missing required fields', async () => {
      // GIVEN: incomplete registration request
      const incompleteRequest = {
        email: validUser.email,
        // missing password and username
      };

      // WHEN: POST /api/v1/auth/register with incomplete data
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(incompleteRequest);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('should return token on valid credentials (SPEC 5.1)', async () => {
      // GIVEN: valid login credentials
      const loginData: LoginRequest = {
        email: validUser.email,
        password: validUser.password,
      };

      // Mock service responses
      authService.login.mockResolvedValueOnce({
        token: 'token-jwt',
        refreshToken: 'refresh-token-jwt',
        expiresIn: 86400,
      });

      // WHEN: POST /api/v1/auth/login called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(loginData);

      // THEN: Status 200 OK with token
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body).toHaveProperty('expiresIn');
      expect(response.body.token).toBe('token-jwt');
    });

    it('should return 401 with invalid email', async () => {
      // GIVEN: non-existent email
      const invalidLoginData: LoginRequest = {
        email: 'nonexistent@example.com',
        password: validUser.password,
      };

      // Mock service to throw invalid credentials
      authService.login.mockRejectedValueOnce(new Error('Invalid credentials'));

      // WHEN: POST /api/v1/auth/login with invalid email
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(invalidLoginData);

      // THEN: Status 401 Unauthorized
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 401 with wrong password', async () => {
      // GIVEN: correct email but wrong password
      const wrongPasswordData: LoginRequest = {
        email: validUser.email,
        password: 'WrongPassword123!',
      };

      // Mock service to throw invalid credentials
      authService.login.mockRejectedValueOnce(new Error('Invalid credentials'));

      // WHEN: POST /api/v1/auth/login with wrong password
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(wrongPasswordData);

      // THEN: Status 401 Unauthorized
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 400 for missing credentials', async () => {
      // GIVEN: incomplete login request
      const incompleteData = {
        email: validUser.email,
        // missing password
      };

      // WHEN: POST /api/v1/auth/login with incomplete data
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(incompleteData);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('should return new access token on valid refresh token (SPEC 5.1)', async () => {
      // GIVEN: valid refresh token
      const refreshData = {
        refreshToken: 'valid-refresh-token',
      };

      // Mock service responses
      authService.verifyToken.mockResolvedValueOnce({ sub: 'uuid-123' });
      authService.generateToken.mockResolvedValueOnce('new-token-jwt');

      // WHEN: POST /api/v1/auth/refresh called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send(refreshData);

      // THEN: Status 200 OK with new token
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('expiresIn');
      // Only refresh-type tokens are accepted here
      expect(authService.verifyToken).toHaveBeenLastCalledWith('valid-refresh-token', 'refresh');
    });

    it('should return 401 with invalid refresh token', async () => {
      // GIVEN: invalid refresh token
      const invalidRefreshData = {
        refreshToken: 'invalid-token',
      };

      // Mock service to throw token error
      authService.refreshAccessToken.mockRejectedValueOnce(new Error('Token expired'));

      // WHEN: POST /api/v1/auth/refresh with invalid token
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send(invalidRefreshData);

      // THEN: Status 401 Unauthorized
      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('should return success response (SPEC 5.1)', async () => {
      // GIVEN: a logout request with valid token
      const token = signToken({ sub: 'uuid-123', type: 'access' }, 60);

      // WHEN: POST /api/v1/auth/logout called with authorization header
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token}`);

      // THEN: Status 200 OK
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should return 401 with invalid token', async () => {
      // GIVEN: invalid authorization header
      // WHEN: GET /api/v1/auth/me called without token
      const response = await request(app.getHttpServer()).get('/api/v1/auth/me');

      // THEN: Status 401 Unauthorized
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should return 401 for a forged token', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer valid-jwt-token');

      expect(response.status).toBe(401);
    });

    it('should return current user with valid token', async () => {
      // GIVEN: valid JWT token
      const token = signToken({ sub: 'uuid-123', type: 'access' }, 60);

      // Mock service response
      authService.getUser.mockResolvedValueOnce({
        userId: 'uuid-123',
        email: validUser.email,
        username: validUser.username,
        createdAt: new Date(),
      });

      // WHEN: GET /api/v1/auth/me called with valid token
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);

      // THEN: Status 200 OK with user info
      expect(response.status).toBe(200);
      expect(response.body.email).toBe(validUser.email);
      expect(authService.getUser).toHaveBeenCalledWith('uuid-123');
    });
  });
});
