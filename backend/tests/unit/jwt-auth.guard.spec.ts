/**
 * JwtAuthGuard + token helper tests
 * The guard must reject missing/invalid/expired tokens and refresh tokens,
 * and populate req.user for valid access tokens.
 */

import * as jwt from 'jsonwebtoken';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from '../../src/modules/auth/jwt-auth.guard';
import { signToken, verifyToken } from '../../src/modules/auth/tokens';
import { forgetSession, setSessionLookup } from '../../src/modules/auth/sessions';

function contextFor(headers: Record<string, string>): { ctx: ExecutionContext; req: any } {
  const req: any = { headers };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req };
}

describe('tokens', () => {
  it('round-trips a typed token', () => {
    const token = signToken({ sub: 'user-1', type: 'access' }, 60);
    const payload = verifyToken(token, 'access');
    expect(payload.sub).toBe('user-1');
    expect(payload.type).toBe('access');
  });

  it('rejects a token of the wrong type', async () => {
    const token = signToken({ sub: 'user-1', type: 'refresh' }, 60);
    expect(() => verifyToken(token, 'access')).toThrow();
  });

  it('rejects a token signed with another secret', async () => {
    const forged = jwt.sign({ sub: 'user-1', type: 'access' }, 'not-the-secret');
    expect(() => verifyToken(forged, 'access')).toThrow();
  });
});

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard();

  it('allows a valid access token and sets req.user', async () => {
    const token = signToken({ sub: 'user-1', type: 'access' }, 60);
    const { ctx, req } = contextFor({ authorization: `Bearer ${token}` });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual({ userId: 'user-1', sessionId: undefined });
  });

  it('rejects a request with no Authorization header', async () => {
    const { ctx } = contextFor({});
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a malformed token', async () => {
    const { ctx } = contextFor({ authorization: 'Bearer garbage' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects an expired token', async () => {
    const token = signToken({ sub: 'user-1', type: 'access' }, -10);
    const { ctx } = contextFor({ authorization: `Bearer ${token}` });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a refresh token used as an access token', async () => {
    const token = signToken({ sub: 'user-1', type: 'refresh' }, 60);
    const { ctx } = contextFor({ authorization: `Bearer ${token}` });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  describe('sign-in sessions', () => {
    const sessions = new Map<string, { revokedAt: Date | null; expiresAt: Date }>();
    beforeAll(() => setSessionLookup(async (sid) => sessions.get(sid) ?? null));
    afterAll(() => setSessionLookup(null));

    it("accepts a token of an active session and exposes the session id", async () => {
      sessions.set('s-active', { revokedAt: null, expiresAt: new Date(Date.now() + 60_000) });
      const { ctx, req } = contextFor({ authorization: `Bearer ${signToken({ sub: 'user-1', type: 'access', sid: 's-active' }, 60)}` });
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(req.user).toEqual({ userId: 'user-1', sessionId: 's-active' });
    });

    it('rejects tokens of a signed-out session at once', async () => {
      sessions.set('s-out', { revokedAt: null, expiresAt: new Date(Date.now() + 60_000) });
      const token = signToken({ sub: 'user-1', type: 'access', sid: 's-out' }, 60);
      await expect(guard.canActivate(contextFor({ authorization: `Bearer ${token}` }).ctx)).resolves.toBe(true);
      sessions.set('s-out', { revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) });
      forgetSession('s-out'); // what signing out does
      await expect(guard.canActivate(contextFor({ authorization: `Bearer ${token}` }).ctx)).rejects.toMatchObject({ response: { code: 'SESSION_ENDED' } });
    });

    it('rejects tokens of an unknown or expired session', async () => {
      sessions.set('s-old', { revokedAt: null, expiresAt: new Date(Date.now() - 1000) });
      for (const sid of ['s-missing', 's-old']) {
        const token = signToken({ sub: 'user-1', type: 'access', sid }, 60);
        await expect(guard.canActivate(contextFor({ authorization: `Bearer ${token}` }).ctx)).rejects.toThrow(UnauthorizedException);
      }
    });
  });
});
