/**
 * FsHandler tests — the agent's read-only file operations
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import { FsHandler } from '../src/relay/fs-handler';
import { ShareResolver, shareId } from '../src/relay/shares';

async function collect(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

describe('FsHandler', () => {
  let shareRoot: string;
  let root: string;
  let handler: FsHandler;
  const content = Buffer.from('0123456789abcdefghij');

  beforeAll(() => {
    shareRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-fs-'));
    fs.mkdirSync(path.join(shareRoot, 'Music'));
    fs.writeFileSync(path.join(shareRoot, 'notes.txt'), content);
    fs.writeFileSync(path.join(shareRoot, 'empty.bin'), '');
    handler = new FsHandler(new ShareResolver({ sharePaths: [shareRoot] }));
    root = shareId(shareRoot);
  });

  it('describes configured shares as drives', async () => {
    const drives = await handler.drives();
    expect(drives).toHaveLength(1);
    expect(drives[0]).toMatchObject({ id: root, name: path.basename(shareRoot) });
    expect(drives[0].totalBytes).toBeGreaterThan(0);
  });

  it('lists a directory with folders first', async () => {
    const result = await handler.list(root, '');
    expect(result.entries.map((e) => e.name)).toEqual(['Music', 'empty.bin', 'notes.txt']);
    expect(result.entries[0].type).toBe('dir');
    expect(result.entries[2]).toMatchObject({ type: 'file', size: content.length });
    expect(result.truncated).toBe(false);
  });

  it('rejects unknown roots', async () => {
    await expect(handler.list('bm9wZQ', '')).rejects.toMatchObject({ code: 'UNKNOWN_ROOT' });
  });

  it('rejects listing a file', async () => {
    await expect(handler.list(root, 'notes.txt')).rejects.toMatchObject({ code: 'NOT_A_DIRECTORY' });
  });

  it('reads a whole file', async () => {
    const { meta, stream } = await handler.read(root, 'notes.txt');
    expect(meta).toMatchObject({ name: 'notes.txt', totalSize: 20, start: 0, end: 19 });
    expect((await collect(stream)).equals(content)).toBe(true);
  });

  it.each([
    [{ start: 5, end: 9 }, '56789', 5, 9],
    [{ start: 15 }, 'fghij', 15, 19],
    [{ suffix: 3 }, 'hij', 17, 19],
    [{ start: 18, end: 999 }, 'ij', 18, 19],
  ])('reads range %j', async (range, expected, start, end) => {
    const { meta, stream } = await handler.read(root, 'notes.txt', range);
    expect(meta.start).toBe(start);
    expect(meta.end).toBe(end);
    expect((await collect(stream)).toString()).toBe(expected);
  });

  it('rejects an unsatisfiable range', async () => {
    await expect(handler.read(root, 'notes.txt', { start: 20 })).rejects.toMatchObject({
      code: 'RANGE_NOT_SATISFIABLE',
    });
  });

  it('reads an empty file', async () => {
    const { meta, stream } = await handler.read(root, 'empty.bin');
    expect(meta.totalSize).toBe(0);
    expect((await collect(stream)).length).toBe(0);
  });

  it('rejects reading a directory', async () => {
    await expect(handler.read(root, 'Music')).rejects.toMatchObject({ code: 'NOT_A_FILE' });
  });

  it('rejects traversal', async () => {
    await expect(handler.read(root, '../outside.txt')).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
  });
});
