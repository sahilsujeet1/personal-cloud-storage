/**
 * JwtAuthGuard + token helper tests
 * The guard must reject missing/invalid/expired tokens and refresh tokens,
 * and populate req.user for valid access tokens.
 */

import * as jwt from 'jsonwebtoken';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from '../../src/modules/auth/jwt-auth.guard';
import { signToken, verifyToken } from '../../src/modules/auth/tokens';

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

  it('rejects a token of the wrong type', () => {
    const token = signToken({ sub: 'user-1', type: 'refresh' }, 60);
    expect(() => verifyToken(token, 'access')).toThrow();
  });

  it('rejects a token signed with another secret', () => {
    const forged = jwt.sign({ sub: 'user-1', type: 'access' }, 'not-the-secret');
    expect(() => verifyToken(forged, 'access')).toThrow();
  });
});

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard();

  it('allows a valid access token and sets req.user', () => {
    const token = signToken({ sub: 'user-1', type: 'access' }, 60);
    const { ctx, req } = contextFor({ authorization: `Bearer ${token}` });

    expect(guard.canActivate(ctx)).toBe(true);
    expect(req.user).toEqual({ userId: 'user-1' });
  });

  it('rejects a request with no Authorization header', () => {
    const { ctx } = contextFor({});
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a malformed token', () => {
    const { ctx } = contextFor({ authorization: 'Bearer garbage' });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects an expired token', () => {
    const token = signToken({ sub: 'user-1', type: 'access' }, -10);
    const { ctx } = contextFor({ authorization: `Bearer ${token}` });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a refresh token used as an access token', () => {
    const token = signToken({ sub: 'user-1', type: 'refresh' }, 60);
    const { ctx } = contextFor({ authorization: `Bearer ${token}` });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
