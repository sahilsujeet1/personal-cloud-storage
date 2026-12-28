/**
 * Uploads: chunks written in any order, resume after a restart, complete
 * without overwriting, cancel, and the usual safety rules.
 */

import { randomBytes, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FsHandler } from '../src/relay/fs-handler';
import { ShareResolver, shareId } from '../src/relay/shares';
import { BIG_CHUNKS_CAPABILITY, MAX_CHUNK_BYTES, MIN_CHUNK_BYTES, UPLOAD_PREFIX, Uploads } from '../src/relay/uploads';
import { SUPPORTED_OPERATIONS } from '../src/relay/relay-agent';

const CHUNK = MIN_CHUNK_BYTES; // 64 KiB

describe('Uploads', () => {
  let dir: string;
  let root: string;
  let shares: ShareResolver;
  let uploads: Uploads;

  beforeEach(() => {
    dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-up-')));
    fs.mkdirSync(path.join(dir, 'Photos'));
    shares = new ShareResolver({ sharePaths: [dir] });
    root = shareId(dir);
    uploads = new Uploads(shares);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const target = (uploadId: string) => ({ uploadId, root, path: 'Photos' });
  const chunksOf = (data: Buffer) => Array.from({ length: Math.ceil(data.length / CHUNK) }, (_, i) => data.subarray(i * CHUNK, (i + 1) * CHUNK));

  it('receives chunks in any order (and in parallel) and assembles the exact file', async () => {
    const data = randomBytes(CHUNK * 3 + 1234);
    const id = randomUUID();
    expect(await uploads.start({ ...target(id), name: 'trip.mp4', size: data.length, chunkSize: CHUNK })).toEqual({ received: [], receivedBytes: 0 });

    const chunks = chunksOf(data);
    await Promise.all([3, 0, 2, 1].map((i) => uploads.chunk({ ...target(id), index: i }, chunks[i])));
    expect(await uploads.complete(target(id))).toEqual({ name: 'trip.mp4' });

    expect(fs.readFileSync(path.join(dir, 'Photos', 'trip.mp4')).equals(data)).toBe(true);
    expect(fs.readdirSync(path.join(dir, 'Photos'))).toEqual(['trip.mp4']); // temp files gone
  });

  it('remembers received chunks across restarts (resume)', async () => {
    const data = randomBytes(CHUNK * 2 + 10);
    const id = randomUUID();
    const start = { ...target(id), name: 'big.bin', size: data.length, chunkSize: CHUNK };
    await uploads.start(start);
    await uploads.chunk({ ...target(id), index: 1 }, chunksOf(data)[1]);

    const afterRestart = new Uploads(shares);
    expect(await afterRestart.start(start)).toEqual({ received: [1], receivedBytes: CHUNK });
    await afterRestart.chunk({ ...target(id), index: 0 }, chunksOf(data)[0]);
    await afterRestart.chunk({ ...target(id), index: 2 }, chunksOf(data)[2]);
    await afterRestart.complete(target(id));
    expect(fs.readFileSync(path.join(dir, 'Photos', 'big.bin')).equals(data)).toBe(true);
  });

  it('refuses to finish with missing parts, wrong chunk sizes, or a different file', async () => {
    const id = randomUUID();
    await uploads.start({ ...target(id), name: 'a.bin', size: CHUNK * 2, chunkSize: CHUNK });
    await expect(uploads.chunk({ ...target(id), index: 0 }, Buffer.alloc(10))).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(uploads.chunk({ ...target(id), index: 5 }, Buffer.alloc(CHUNK))).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await uploads.chunk({ ...target(id), index: 0 }, Buffer.alloc(CHUNK));
    await expect(uploads.complete(target(id))).rejects.toMatchObject({ code: 'BAD_REQUEST', message: '1 part is still missing' });
    await expect(uploads.start({ ...target(id), name: 'other.bin', size: CHUNK * 2, chunkSize: CHUNK })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('never overwrites: a clash gets "name (1)"', async () => {
    fs.writeFileSync(path.join(dir, 'Photos', 'note.txt'), 'original');
    const id = randomUUID();
    await uploads.start({ ...target(id), name: 'note.txt', size: 3, chunkSize: CHUNK });
    await uploads.chunk({ ...target(id), index: 0 }, Buffer.from('new'));
    expect(await uploads.complete(target(id))).toEqual({ name: 'note (1).txt' });
    expect(fs.readFileSync(path.join(dir, 'Photos', 'note.txt'), 'utf8')).toBe('original');
  });

  it('replaces the existing file when asked to (also after a resume)', async () => {
    fs.writeFileSync(path.join(dir, 'Photos', 'note.txt'), 'original');
    const id = randomUUID();
    await uploads.start({ ...target(id), name: 'note.txt', size: 3, chunkSize: CHUNK, replace: true });
    await new Uploads(shares).start({ ...target(id), name: 'note.txt', size: 3, chunkSize: CHUNK }); // resumed without the flag
    await uploads.chunk({ ...target(id), index: 0 }, Buffer.from('new'));
    expect(await uploads.complete(target(id))).toEqual({ name: 'note.txt' });
    expect(fs.readFileSync(path.join(dir, 'Photos', 'note.txt'), 'utf8')).toBe('new');
    expect(fs.readdirSync(path.join(dir, 'Photos')).filter((n) => !n.startsWith('.pcs-upload'))).toEqual(['note.txt']);
  });

  it('never replaces a folder: the upload gets "name (1)"', async () => {
    fs.mkdirSync(path.join(dir, 'Photos', 'album'));
    const id = randomUUID();
    await uploads.start({ ...target(id), name: 'album', size: 3, chunkSize: CHUNK, replace: true });
    await uploads.chunk({ ...target(id), index: 0 }, Buffer.from('new'));
    expect(await uploads.complete(target(id))).toEqual({ name: 'album (1)' });
    expect(fs.statSync(path.join(dir, 'Photos', 'album')).isDirectory()).toBe(true);
  });

  it('uploads empty files', async () => {
    const id = randomUUID();
    await uploads.start({ ...target(id), name: 'empty.txt', size: 0, chunkSize: CHUNK });
    expect(await uploads.complete(target(id))).toEqual({ name: 'empty.txt' });
    expect(fs.statSync(path.join(dir, 'Photos', 'empty.txt')).size).toBe(0);
  });

  it('cancels, removing what was received', async () => {
    const id = randomUUID();
    await uploads.start({ ...target(id), name: 'x.bin', size: CHUNK, chunkSize: CHUNK });
    await uploads.cancel(target(id));
    expect(fs.readdirSync(path.join(dir, 'Photos'))).toEqual([]);
    await expect(uploads.chunk({ ...target(id), index: 0 }, Buffer.alloc(CHUNK))).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('applies the usual safety rules', async () => {
    const base = { name: 'a.bin', size: 1, chunkSize: CHUNK };
    await expect(uploads.start({ ...target('../../evil'), ...base })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(uploads.start({ uploadId: randomUUID(), root, path: '../outside', ...base })).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
    await expect(uploads.start({ ...target(randomUUID()), ...base, name: 'bad/name' })).rejects.toMatchObject({ code: 'INVALID_NAME' });
    await expect(uploads.start({ ...target(randomUUID()), ...base, chunkSize: 10 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(new Uploads(shares, { readOnly: true }).start({ ...target(randomUUID()), ...base })).rejects.toMatchObject({ code: 'READ_ONLY' });
  });

  it('hides uploads in progress from folder listings', async () => {
    await uploads.start({ ...target(randomUUID()), name: 'wip.bin', size: CHUNK, chunkSize: CHUNK });
    expect(fs.readdirSync(path.join(dir, 'Photos')).some((n) => n.startsWith(UPLOAD_PREFIX))).toBe(true);
    const listing = await new FsHandler(shares).list(root, 'Photos');
    expect(listing.entries).toEqual([]);
  });
});

describe('Uploads: chunk sizes', () => {
  let dir: string;
  let uploads: Uploads;
  let root: string;
  beforeEach(() => {
    dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-up-')));
    uploads = new Uploads(new ShareResolver({ sharePaths: [dir] }));
    root = shareId(dir);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const start = (chunkSize: number) => uploads.start({ uploadId: randomUUID(), root, path: '', name: `f${chunkSize}.bin`, size: 1024 ** 3, chunkSize });

  it('takes chunks up to 16 MiB (big files) and tells the server so', async () => {
    await expect(start(16 * 1024 * 1024)).resolves.toEqual({ received: [], receivedBytes: 0 });
    await expect(start(16 * 1024 * 1024 + 1)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(MAX_CHUNK_BYTES).toBe(16 * 1024 * 1024);
    expect(SUPPORTED_OPERATIONS).toContain(BIG_CHUNKS_CAPABILITY);
  });
});
