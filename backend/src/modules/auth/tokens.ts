/**
 * JWT helpers shared by auth, devices and the relay.
 *
 * Every token carries a `type` claim so one kind can never be used as
 * another (e.g. a refresh token as an access token, or a user token as
 * a device token).
 */

import * as jwt from 'jsonwebtoken';

export type TokenType =
  | 'access'
  | 'refresh'
  | 'registration'
  | 'device'
  | 'device-unlock'
  | 'storage-unlock'
  | 'file-access';

export interface TokenClaims {
  sub: string;
  type: TokenType;
  [claim: string]: unknown;
}

export interface VerifiedToken extends TokenClaims {
  iat: number;
  exp: number;
}

const ALGORITHM = 'HS256';

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  return 'dev-secret-key';
}

export function signToken(claims: TokenClaims, expiresInSeconds: number): string {
  return jwt.sign(claims, secret(), { algorithm: ALGORITHM, expiresIn: expiresInSeconds });
}

/**
 * @throws jwt.TokenExpiredError if expired
 * @throws Error if invalid, forged, or of the wrong type
 */
export function verifyToken(token: string, expectedType: TokenType): VerifiedToken {
  const decoded = jwt.verify(token, secret(), { algorithms: [ALGORITHM] });
  if (typeof decoded !== 'object' || decoded.type !== expectedType || typeof decoded.sub !== 'string') {
    throw new Error(`Invalid token type: expected ${expectedType}`);
  }
  return decoded as VerifiedToken;
}

export function assertJwtSecretConfigured(): void {
  secret();
}
