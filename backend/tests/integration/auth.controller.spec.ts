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
import * as request from 'supertest';
import { AuthController } from '../../src/modules/auth/auth.controller';
import {
  AuthService,
  RegisterRequest,
  LoginRequest,
} from '../../src/modules/auth/auth.service';

describe('AuthController (Integration Tests)', () => {
  let app: INestApplication;
  let authService: AuthService;

  // Mock database
  const mockDb = {
    query: jest.fn(),
  };

  // Test data
  const validUser = {
    email: 'test@example.com',
    password: 'SecurePass123!',
    username: 'testuser',
  };

  const validLogin = {
    email: 'test@example.com',
    password: 'SecurePass123!',
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        {
          provide: 'Database',
          useValue: mockDb,
        },
      ],
    }).compile();

    app = module.createNestApplication();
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

      // Mock database returns null (no existing user)
      mockDb.query.mockResolvedValueOnce(null); // email check
      mockDb.query.mockResolvedValueOnce(null); // username check
      mockDb.query.mockResolvedValueOnce({
        id: 'uuid-123',
        email: validUser.email,
        username: validUser.username,
      }); // insert user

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
    });

    it('should return 400 with invalid email format', async () => {
      // GIVEN: invalid email
      const invalidData = {
        email: 'not-an-email',
        password: 'SecurePass123!',
        username: 'testuser',
      };

      // WHEN: POST /api/v1/auth/register called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(invalidData);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('email');
    });

    it('should return 400 with weak password', async () => {
      // GIVEN: weak password (no special char)
      const weakData = {
        email: 'user@example.com',
        password: 'weak123',
        username: 'testuser',
      };

      // WHEN: POST /api/v1/auth/register called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(weakData);

      // THEN: Status 400 Bad Request
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('password');
    });

    it('should return 409 for duplicate email', async () => {
      // GIVEN: email already exists
      const duplicateData = {
        email: 'existing@example.com',
        password: 'SecurePass123!',
        username: 'newuser',
      };

      // Mock database returns existing user
      mockDb.query.mockResolvedValueOnce({
        id: 'uuid-existing',
      }); // email check returns existing

      // WHEN: POST /api/v1/auth/register called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(duplicateData);

      // THEN: Status 409 Conflict
      expect(response.status).toBe(409);
      expect(response.body.error).toContain('already registered');
    });

    it('should return 409 for duplicate username', async () => {
      // GIVEN: username already exists
      const duplicateData = {
        email: 'newemail@example.com',
        password: 'SecurePass123!',
        username: 'existinguser',
      };

      // Mock database
      mockDb.query.mockResolvedValueOnce(null); // email check
      mockDb.query.mockResolvedValueOnce({
        id: 'uuid-existing',
      }); // username check returns existing

      // WHEN: POST /api/v1/auth/register called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(duplicateData);

      // THEN: Status 409 Conflict
      expect(response.status).toBe(409);
      expect(response.body.error).toContain('username');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('should return JWT token on valid credentials (SPEC 5.1)', async () => {
      // GIVEN: valid login credentials
      const loginData: LoginRequest = {
        email: validUser.email,
        password: validUser.password,
      };

      // Mock user exists with correct password
      mockDb.query.mockResolvedValueOnce({
        id: 'uuid-123',
        email: validUser.email,
        password_hash: '$2b$12$hashedpasswordhere', // bcrypt hash (will be verified)
      });

      // WHEN: POST /api/v1/auth/login called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(loginData);

      // THEN: Status 200 OK with tokens
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body).toHaveProperty('expiresIn');
      expect(response.body.expiresIn).toBe(86400); // 24 hours
    });

    it('should return 401 for invalid email', async () => {
      // GIVEN: non-existent email
      const invalidData = {
        email: 'nonexistent@example.com',
        password: 'SecurePass123!',
      };

      // Mock user not found
      mockDb.query.mockResolvedValueOnce(null);

      // WHEN: POST /api/v1/auth/login called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(invalidData);

      // THEN: Status 401 Unauthorized
      expect(response.status).toBe(401);
      expect(response.body.error).toContain('Invalid credentials');
    });

    it('should return 401 for wrong password', async () => {
      // GIVEN: correct email, wrong password
      const wrongPassData = {
        email: validUser.email,
        password: 'WrongPassword123!',
      };

      // Mock user exists
      mockDb.query.mockResolvedValueOnce({
        id: 'uuid-123',
        email: validUser.email,
        password_hash: '$2b$12$differenthash', // wrong hash
      });

      // WHEN: POST /api/v1/auth/login called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(wrongPassData);

      // THEN: Status 401 Unauthorized
      expect(response.status).toBe(401);
      expect(response.body.error).toContain('Invalid credentials');
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('should issue new access token from refresh token (SPEC 5.1)', async () => {
      // GIVEN: valid refresh token
      const validRefreshToken = await authService.generateRefreshToken(
        'uuid-123'
      );

      const refreshData = {
        refreshToken: validRefreshToken,
      };

      // WHEN: POST /api/v1/auth/refresh called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send(refreshData);

      // THEN: Status 200 OK with new token
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('expiresIn');
      expect(response.body.expiresIn).toBe(86400); // 24 hours
    });

    it('should return 401 for expired refresh token', async () => {
      // GIVEN: expired refresh token
      const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjB9.fakesignature'; // exp: 0 (expired)

      const refreshData = {
        refreshToken: expiredToken,
      };

      // WHEN: POST /api/v1/auth/refresh called
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send(refreshData);

      // THEN: Status 401 Unauthorized
      expect(response.status).toBe(401);
      expect(response.body.error).toContain('expired');
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('should invalidate session on valid token (SPEC 5.1)', async () => {
      // GIVEN: valid JWT token
      const validToken = await authService.generateToken('uuid-123');

      // WHEN: POST /api/v1/auth/logout called with Authorization header
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${validToken}`);

      // THEN: Status 200 OK
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success');
      expect(response.body.success).toBe(true);
    });

    it('should return 401 without Authorization header', async () => {
      // WHEN: POST /api/v1/auth/logout called without header
      const response = await request(app.getHttpServer()).post(
        '/api/v1/auth/logout'
      );

      // THEN: Status 401 Unauthorized
      expect(response.status).toBe(401);
      expect(response.body.error).toContain('Unauthorized');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should return current user info with valid token (SPEC 5.1)', async () => {
      // GIVEN: valid JWT token
      const validToken = await authService.generateToken('uuid-123');

      // Mock user data
      mockDb.query.mockResolvedValueOnce({
        id: 'uuid-123',
        email: validUser.email,
        username: validUser.username,
        created_at: new Date('2026-09-07'),
      });

      // WHEN: GET /api/v1/auth/me called with token
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${validToken}`);

      // THEN: Status 200 OK with user info
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('userId');
      expect(response.body).toHaveProperty('email');
      expect(response.body).toHaveProperty('username');
      expect(response.body).toHaveProperty('createdAt');
    });

    it('should return 401 without Authorization header', async () => {
      // WHEN: GET /api/v1/auth/me called without header
      const response = await request(app.getHttpServer()).get('/api/v1/auth/me');

      // THEN: Status 401 Unauthorized
      expect(response.status).toBe(401);
      expect(response.body.error).toContain('Unauthorized');
    });

    it('should return 401 with invalid token', async () => {
      // WHEN: GET /api/v1/auth/me called with invalid token
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid.token.here');

      // THEN: Status 401 Unauthorized
      expect(response.status).toBe(401);
      expect(response.body.error).toContain('Invalid');
    });
  });
});
