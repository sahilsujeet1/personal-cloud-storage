/**
 * JwtAuthGuard
 * Verifies the Bearer access token, checks that its sign-in session is still
 * active (not signed out or expired), and sets req.user = { userId, sessionId }.
 */

import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { verifyToken } from './tokens';
import { isSessionActive } from './sessions';

export interface AuthenticatedUser {
  userId: string;
  sessionId?: string; // absent only on tokens issued before sessions existed
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException({ error: 'Missing bearer token', code: 'UNAUTHORIZED' });
    }

    let payload;
    try {
      payload = verifyToken(header.substring('Bearer '.length), 'access');
    } catch (error) {
      const expired = (error as Error).name === 'TokenExpiredError';
      throw new UnauthorizedException({
        error: expired ? 'Token has expired' : 'Invalid token',
        code: expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      });
    }
    const sessionId = typeof payload.sid === 'string' ? payload.sid : undefined;
    if (sessionId && !(await isSessionActive(sessionId))) {
      throw new UnauthorizedException({ error: 'This session has ended. Sign in again.', code: 'SESSION_ENDED' });
    }
    req.user = { userId: payload.sub, sessionId } as AuthenticatedUser;
    return true;
  }
}
