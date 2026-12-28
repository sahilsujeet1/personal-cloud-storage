/**
 * Resolve a remote, root-relative path to an absolute path that is
 * guaranteed to stay inside the shared root — after following symlinks.
 */

import { promises as fsp } from 'fs';
import * as path from 'path';
import { RelayErrorCode } from './relay.protocol';

export class PathError extends Error {
  constructor(public readonly code: RelayErrorCode, message: string) {
    super(message);
    this.name = 'PathError';
  }
}

const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin';

function isInside(root: string, candidate: string): boolean {
  const a = caseInsensitive ? root.toLowerCase() : root;
  const b = caseInsensitive ? candidate.toLowerCase() : candidate;
  const relative = path.relative(a, b);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * @throws PathError BAD_REQUEST | FORBIDDEN_PATH | NOT_FOUND
 */
export async function resolveInsideRoot(root: string, remotePath: string): Promise<string> {
  if (remotePath.includes('\0')) {
    throw new PathError('BAD_REQUEST', 'Invalid path');
  }

  // Remote paths always use "/" and are relative to the root, whatever the host OS
  const segments = remotePath.split(/[\\/]+/).filter((s) => s !== '' && s !== '.');
  if (segments.some((s) => s === '..') || /^[a-zA-Z]:/.test(segments[0] || '')) {
    throw new PathError('FORBIDDEN_PATH', 'Path escapes the shared root');
  }

  let realRoot: string;
  try {
    realRoot = await fsp.realpath(root);
  } catch {
    throw new PathError('NOT_FOUND', 'Shared root is not available');
  }

  const candidate = path.join(realRoot, ...segments);
  if (!isInside(realRoot, candidate)) {
    throw new PathError('FORBIDDEN_PATH', 'Path escapes the shared root');
  }

  let real: string;
  try {
    real = await fsp.realpath(candidate);
  } catch {
    throw new PathError('NOT_FOUND', 'File or folder not found');
  }

  // A symlink/junction inside the root may point elsewhere
  if (!isInside(realRoot, real)) {
    throw new PathError('FORBIDDEN_PATH', 'Path escapes the shared root');
  }
  return real;
}
