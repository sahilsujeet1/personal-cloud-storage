/**
 * safe-path tests
 * Remote callers must never reach anything outside a shared root.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolveInsideRoot, PathError } from '../src/relay/safe-path';

describe('resolveInsideRoot', () => {
  let root: string;
  let outside: string;

  beforeAll(() => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-safe-'));
    root = path.join(base, 'share');
    outside = path.join(base, 'secret');
    fs.mkdirSync(path.join(root, 'Photos', '2026'), { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(root, 'Photos', 'a.jpg'), 'x');
    fs.writeFileSync(path.join(outside, 'passwords.txt'), 'nope');
    try {
      fs.symlinkSync(outside, path.join(root, 'escape'), 'junction');
    } catch {
      // symlink creation may be unavailable; the symlink test then skips itself
    }
  });

  it('resolves the root itself for an empty path', async () => {
    await expect(resolveInsideRoot(root, '')).resolves.toBe(fs.realpathSync.native(root));
  });

  it('resolves nested paths with either separator', async () => {
    const expected = fs.realpathSync.native(path.join(root, 'Photos', 'a.jpg'));
    await expect(resolveInsideRoot(root, 'Photos/a.jpg')).resolves.toBe(expected);
    await expect(resolveInsideRoot(root, 'Photos\\a.jpg')).resolves.toBe(expected);
    await expect(resolveInsideRoot(root, '/Photos/a.jpg')).resolves.toBe(expected);
  });

  it.each([
    '../secret/passwords.txt',
    'Photos/../../secret/passwords.txt',
    '..\\secret\\passwords.txt',
  ])('rejects traversal: %s', async (p) => {
    await expect(resolveInsideRoot(root, p)).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
  });

  it('rejects absolute paths to other locations', async () => {
    const target = path.join(outside, 'passwords.txt');
    await expect(resolveInsideRoot(root, target)).rejects.toBeInstanceOf(PathError);
  });

  it('rejects NUL bytes', async () => {
    await expect(resolveInsideRoot(root, 'Photos/a.jpg\0.txt')).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('reports missing paths as NOT_FOUND', async () => {
    await expect(resolveInsideRoot(root, 'Photos/missing.jpg')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('rejects symlinks that point outside the root', async () => {
    if (!fs.existsSync(path.join(root, 'escape'))) return;
    await expect(resolveInsideRoot(root, 'escape/passwords.txt')).rejects.toMatchObject({
      code: 'FORBIDDEN_PATH',
    });
  });
});
