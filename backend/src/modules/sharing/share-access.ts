/**
 * Checks used outside the sharing module (e.g. by the file stream endpoint)
 * without a module dependency on it.
 */

import { DatabaseService } from '../../database/database.service';
import { ShareGoneError, ShareNotFoundError } from './sharing.types';

/** @throws ShareNotFoundError | ShareGoneError */
export async function assertShareActive(db: DatabaseService, shareId: string): Promise<void> {
  const share = await db.queryOne<{ revoked_at: Date | null; expires_at: Date | null }>(
    'SELECT revoked_at, expires_at FROM file_shares WHERE id = $1',
    [shareId]
  );
  if (!share) throw new ShareNotFoundError();
  if (share.revoked_at) throw new ShareGoneError('revoked');
  if (share.expires_at && new Date(share.expires_at).getTime() <= Date.now()) throw new ShareGoneError('expired');
}

/**
 * Normalizes a path relative to a shared folder: "/" separators, no "."/".."
 * segments, no NUL. Returns null if it tries to leave the shared item.
 */
export function cleanSubPath(subPath: unknown): string | null {
  if (subPath === undefined || subPath === null || subPath === '') return '';
  if (typeof subPath !== 'string' || subPath.length > 4096 || subPath.includes('\0')) return null;
  const segments = subPath.split(/[\\/]+/).filter((s) => s !== '' && s !== '.');
  if (segments.some((s) => s === '..') || /^[a-zA-Z]:/.test(segments[0] || '')) return null;
  return segments.join('/');
}
