/**
 * JwtAuthGuard
 * Verifies the Bearer access token and sets req.user = { userId }.
 */

import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { verifyToken } from './tokens';

export interface AuthenticatedUser {
  userId: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException({ error: 'Missing bearer token', code: 'UNAUTHORIZED' });
    }

    try {
      const payload = verifyToken(header.substring('Bearer '.length), 'access');
      req.user = { userId: payload.sub } as AuthenticatedUser;
      return true;
    } catch (error) {
      const expired = (error as Error).name === 'TokenExpiredError';
      throw new UnauthorizedException({
        error: expired ? 'Token has expired' : 'Invalid token',
        code: expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      });
    }
  }
}
