/**
 * OptionalJwtGuard
 * Sets req.user = { userId } when a valid access token is sent, otherwise null.
 * Never rejects: used by share links, which anyone may open (access is decided later).
 */

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { verifyToken } from './tokens';
import { isSessionActive } from './sessions';

@Injectable()
export class OptionalJwtGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    req.user = null;
    if (header && header.startsWith('Bearer ')) {
      try {
        const payload = verifyToken(header.substring('Bearer '.length), 'access');
        const sessionId = typeof payload.sid === 'string' ? payload.sid : undefined;
        if (!sessionId || (await isSessionActive(sessionId))) req.user = { userId: payload.sub, sessionId };
      } catch {
        // invalid or expired token: treat as signed out
      }
    }
    return true;
  }
}
