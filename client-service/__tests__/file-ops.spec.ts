/**
 * FileOps — changes the agent makes on the PC: new folder, rename, delete,
 * copy, move, and properties. Everything stays inside shared folders.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FileOps, validateName } from '../src/relay/file-ops';
import { ShareResolver, shareId } from '../src/relay/shares';

describe('FileOps', () => {
  let base: string;
  let shareA: string;
  let shareB: string;
  let rootA: string;
  let rootB: string;
  let ops: FileOps;

  const exists = (...p: string[]) => fs.existsSync(path.join(...p));
  const read = (...p: string[]) => fs.readFileSync(path.join(...p), 'utf8');

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-ops-'));
    shareA = path.join(base, 'A');
    shareB = path.join(base, 'B');
    fs.mkdirSync(path.join(shareA, 'Docs', 'Old'), { recursive: true });
    fs.mkdirSync(shareB);
    fs.writeFileSync(path.join(shareA, 'report.txt'), 'hello');
    fs.writeFileSync(path.join(shareA, 'Docs', 'a.txt'), 'aaa');
    fs.writeFileSync(path.join(shareA, 'Docs', 'Old', 'b.txt'), 'bbbb');
    fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
    ops = new FileOps(new ShareResolver({ sharePaths: [shareA, shareB] }));
    rootA = shareId(shareA);
    rootB = shareId(shareB);
  });

  describe('validateName', () => {
    it.each(['notes.txt', 'My Folder', 'résumé 2026.pdf'])('accepts %s', (name) => {
      expect(validateName(name)).toBe(name);
    });

    it.each(['', '   ', '.', '..', 'a/b', 'a\\b', 'a:b', 'what?', 'x*', 'CON', 'nul.txt', 'trailing.', 'x'.repeat(256)])(
      'rejects %j',
      (name) => {
        expect(() => validateName(name)).toThrow(expect.objectContaining({ code: 'INVALID_NAME' }));
      }
    );
  });

  it('creates a folder', async () => {
    await ops.mkdir(rootA, 'Docs', 'New');
    expect(fs.statSync(path.join(shareA, 'Docs', 'New')).isDirectory()).toBe(true);
    await expect(ops.mkdir(rootA, 'Docs', 'New')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  });

  it('renames a file and refuses clashes', async () => {
    await ops.rename(rootA, 'report.txt', 'final.txt');
    expect(read(shareA, 'final.txt')).toBe('hello');
    expect(exists(shareA, 'report.txt')).toBe(false);
    await expect(ops.rename(rootA, 'final.txt', 'Docs')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  });

  it('allows changing only the letter case of a name', async () => {
    await ops.rename(rootA, 'report.txt', 'Report.txt');
    expect(fs.readdirSync(shareA)).toContain('Report.txt');
  });

  it('refuses to rename or delete a shared folder itself', async () => {
    await expect(ops.rename(rootA, '', 'X')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(ops.remove(rootA, [''])).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(exists(shareA)).toBe(true);
  });

  it('deletes files and folders (recursively)', async () => {
    const result = await ops.remove(rootA, ['report.txt', 'Docs']);
    expect(result.deleted).toBe(2);
    expect(fs.readdirSync(shareA)).toEqual([]);
  });

  it('refuses paths outside the shared folder', async () => {
    await expect(ops.remove(rootA, ['../outside.txt'])).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
    await expect(ops.copy(rootA, ['report.txt'], rootA, '../')).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
    expect(read(base, 'outside.txt')).toBe('secret');
  });

  it('copies files and folders, renaming on clashes instead of overwriting', async () => {
    const first = await ops.copy(rootA, ['report.txt', 'Docs'], rootB, '');
    expect(first.names).toEqual(['report.txt', 'Docs']);
    expect(read(shareB, 'Docs', 'Old', 'b.txt')).toBe('bbbb');

    const second = await ops.copy(rootA, ['report.txt'], rootB, '');
    expect(second.names).toEqual(['report (1).txt']);
    expect(read(shareB, 'report.txt')).toBe('hello');
    expect(exists(shareA, 'report.txt')).toBe(true); // source untouched
  });

  it('copies into the same folder as a duplicate', async () => {
    const result = await ops.copy(rootA, ['Docs'], rootA, '');
    expect(result.names).toEqual(['Docs (1)']);
    expect(read(shareA, 'Docs (1)', 'a.txt')).toBe('aaa');
  });

  it('refuses to copy or move a folder into itself', async () => {
    await expect(ops.copy(rootA, ['Docs'], rootA, 'Docs/Old')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(ops.move(rootA, ['Docs'], rootA, 'Docs')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('moves between shared folders', async () => {
    const result = await ops.move(rootA, ['Docs'], rootB, '');
    expect(result.names).toEqual(['Docs']);
    expect(exists(shareA, 'Docs')).toBe(false);
    expect(read(shareB, 'Docs', 'a.txt')).toBe('aaa');
  });

  it('moving within the same folder is a no-op', async () => {
    const result = await ops.move(rootA, ['report.txt'], rootA, '');
    expect(result.names).toEqual(['report.txt']);
    expect(read(shareA, 'report.txt')).toBe('hello');
  });

  it('reports properties: counts and total size, including folder contents', async () => {
    const props = await ops.stat(rootA, ['report.txt', 'Docs']);
    expect(props).toMatchObject({ files: 3, folders: 2, totalBytes: 5 + 3 + 4, truncated: false });
    expect(props.items.map((i) => [i.name, i.type, i.size])).toEqual([
      ['report.txt', 'file', 5],
      ['Docs', 'dir', 7],
    ]);
    expect(props.items[0].modifiedAt).toEqual(expect.any(String));
  });

  it('can be switched to read-only', async () => {
    const readOnly = new FileOps(new ShareResolver({ sharePaths: [shareA] }), { readOnly: true });
    await expect(readOnly.remove(rootA, ['report.txt'])).rejects.toMatchObject({ code: 'READ_ONLY' });
    await expect(readOnly.mkdir(rootA, '', 'X')).rejects.toMatchObject({ code: 'READ_ONLY' });
    expect((await readOnly.stat(rootA, ['report.txt'])).files).toBe(1); // reading still works
  });
});
