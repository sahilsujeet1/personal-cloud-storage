/**
 * Rate limiting on auth endpoints
 * Each endpoint has its own per-client budget.
 */

import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from '../../src/modules/auth/auth.controller';
import { AuthService, InvalidCredentialsError } from '../../src/modules/auth/auth.service';
import { RATE_LIMITS } from '../../src/common/decorators/rate-limit.decorator';

describe('Rate limiting (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: jest.fn().mockRejectedValue(new InvalidCredentialsError()),
            register: jest.fn().mockResolvedValue({ userId: 'u', email: 'a@b.co', username: 'a' }),
            generateToken: jest.fn().mockResolvedValue('t'),
            generateRefreshToken: jest.fn().mockResolvedValue('r'),
            startSession: jest.fn().mockResolvedValue({ token: 't', expiresIn: 3600 }),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 429 once the login limit is exceeded, without affecting other endpoints', async () => {
    const login = () =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'a@b.co', password: 'wrong-password' });

    for (let i = 0; i < RATE_LIMITS.AUTH_LOGIN.limit; i++) {
      expect((await login()).status).toBe(401);
    }
    expect((await login()).status).toBe(429);

    const register = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'a@b.co', password: 'Str0ng!pass', username: 'a' });
    expect(register.status).toBe(201);
  });
});
