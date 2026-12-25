/**
 * Server identity (public) and local-network addresses (signed-in users only).
 */

import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ServerModule } from '../../src/modules/server/server.module';
import { signToken } from '../../src/modules/auth/tokens';
import { serverId } from '../../src/modules/server/lan-addresses';

describe('Server info (integration)', () => {
  let app: INestApplication;
  const previous = process.env.LAN_URLS;

  beforeAll(async () => {
    process.env.LAN_URLS = 'http://192.168.1.20:3001';
    const moduleRef = await Test.createTestingModule({ imports: [ServerModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    process.env.LAN_URLS = previous;
    await app.close();
  });

  it('answers the health check without signing in', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', serverId: serverId() });
    expect(new Date(res.body.time).getTime()).toBeGreaterThan(0);
  });

  it('tells anyone which server this is', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/server/info').expect(200);
    expect(res.body).toEqual({ serverId: serverId() });
  });

  it('shows the local-network addresses only to signed-in users', async () => {
    await request(app.getHttpServer()).get('/api/v1/server/addresses').expect(401);

    const token = signToken({ sub: 'user-1', type: 'access' }, 60);
    const res = await request(app.getHttpServer()).get('/api/v1/server/addresses').set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body).toEqual({ serverId: serverId(), lanUrls: ['http://192.168.1.20:3001/api'] });
  });
});
