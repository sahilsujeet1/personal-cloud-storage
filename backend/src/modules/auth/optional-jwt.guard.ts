/**
 * OptionalJwtGuard
 * Sets req.user = { userId } when a valid access token is sent, otherwise null.
 * Never rejects: used by share links, which anyone may open (access is decided later).
 */

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { verifyToken } from './tokens';

@Injectable()
export class OptionalJwtGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    req.user = null;
    if (header && header.startsWith('Bearer ')) {
      try {
        req.user = { userId: verifyToken(header.substring('Bearer '.length), 'access').sub };
      } catch {
        // invalid or expired token: treat as signed out
      }
    }
    return true;
  }
}
