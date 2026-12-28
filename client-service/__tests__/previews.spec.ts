/**
 * Previews: small JPEGs of photos (HEIC converted), cached, safe.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { Previews } from '../src/relay/previews';
import { ShareResolver, shareId } from '../src/relay/shares';

const read = async (stream: NodeJS.ReadableStream) => {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
};

describe('Previews', () => {
  let dir: string;
  let cacheDir: string;
  let previews: Previews;
  let root: string;

  beforeAll(async () => {
    dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-prev-')));
    cacheDir = path.join(dir, '.cache');
    fs.mkdirSync(path.join(dir, 'share'));
    await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#3366cc' } }).jpeg().toFile(path.join(dir, 'share', 'big.jpg'));
    fs.copyFileSync(path.join(__dirname, 'fixtures', 'sample.heic'), path.join(dir, 'share', 'iphone.HEIC'));
    fs.writeFileSync(path.join(dir, 'share', 'notes.txt'), 'hi');
    fs.writeFileSync(path.join(dir, 'secret.jpg'), 'x');
    const shares = new ShareResolver({ sharePaths: [path.join(dir, 'share')] });
    root = shareId(path.join(dir, 'share'));
    previews = new Previews(shares, { cacheDir });
  });
  afterAll(async () => {
    await previews.close(); // its worker threads
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('makes a small JPEG that fits the requested size, and caches it', async () => {
    const { meta, stream } = await previews.preview(root, 'big.jpg', 320);
    const data = await read(stream);
    const info = await sharp(data).metadata();
    expect([info.format, info.width, info.height]).toEqual(['jpeg', 320, 213]);
    expect(meta).toMatchObject({ name: 'big.jpg', totalSize: data.length, start: 0, end: data.length - 1 });
    // cached in the background (not delaying the response)
    const cachedFiles = () => (fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir).filter((n) => n.endsWith('.jpg')) : []);
    for (let i = 0; i < 50 && cachedFiles().length === 0; i++) await new Promise((r) => setTimeout(r, 20));
    expect(cachedFiles()).toHaveLength(1);

    const again = await read((await previews.preview(root, 'big.jpg', 320)).stream);
    expect(again.equals(data)).toBe(true);
  });

  it('makes a preview once when it is asked for several times at once', async () => {
    const fresh = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: path.join(dir, '.cache-once') });
    const render = jest.spyOn(fresh as any, 'render');
    const results = await Promise.all([1, 2, 3].map(() => fresh.preview(root, 'big.jpg', 1600).then((r) => read(r.stream))));
    expect(render).toHaveBeenCalledTimes(1);
    expect(results[1].equals(results[0]) && results[2].equals(results[0])).toBe(true);
    await fresh.close();
  });

  it("puts the viewer's photo ahead of waiting thumbnails", async () => {
    const fresh = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: path.join(dir, '.cache-order') });
    const order: string[] = [];
    const gates: (() => void)[] = [];
    jest.spyOn(fresh as any, 'render').mockImplementation(async (file: unknown, size: unknown) => {
      order.push(`${path.basename(String(file))}@${size}`);
      await new Promise<void>((resolve) => gates.push(resolve));
      return Buffer.from('jpeg');
    });
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']) fs.copyFileSync(path.join(dir, 'share', 'big.jpg'), path.join(dir, 'share', name));
    const thumbs: Promise<unknown>[] = [];
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) {
      thumbs.push(fresh.preview(root, name, 320)); // in this order: two busy, one waiting
      await new Promise((r) => setTimeout(r, 30));
    }
    const viewer = fresh.preview(root, 'd.jpg', 1600);
    await new Promise((r) => setTimeout(r, 50));
    while (gates.length) {
      gates.shift()!();
      await new Promise((r) => setTimeout(r, 30));
    }
    await Promise.all([...thumbs, viewer]);
    expect(order).toEqual(['a.jpg@320', 'b.jpg@320', 'd.jpg@1600', 'c.jpg@320']);
  });

  it('skips a preview cancelled while it waited for its turn', async () => {
    const fresh = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: path.join(dir, '.cache-cancel') });
    const made: string[] = [];
    const gates: (() => void)[] = [];
    jest.spyOn(fresh as any, 'render').mockImplementation(async (file: unknown) => {
      made.push(path.basename(String(file)));
      await new Promise<void>((resolve) => gates.push(resolve));
      return Buffer.from('jpeg');
    });
    for (const name of ['p.jpg', 'q.jpg', 'r.jpg']) fs.copyFileSync(path.join(dir, 'share', 'big.jpg'), path.join(dir, 'share', name));
    const busy: Promise<unknown>[] = [];
    for (const name of ['p.jpg', 'q.jpg']) {
      busy.push(fresh.preview(root, name, 320));
      await new Promise((r) => setTimeout(r, 30));
    }
    const cancel = new AbortController();
    const unwanted = fresh.preview(root, 'r.jpg', 320, cancel.signal).catch((e) => e);
    await new Promise((r) => setTimeout(r, 20));
    cancel.abort();
    gates.splice(0).forEach((open) => open());
    await Promise.all(busy);
    expect((await unwanted).message).toBe('Preview cancelled');
    expect(made).toEqual(['p.jpg', 'q.jpg']);
  });

  it('converts iPhone HEIC photos so every browser can show them', async () => {
    const { meta, stream } = await previews.preview(root, 'iphone.HEIC', 1600);
    const info = await sharp(await read(stream)).metadata();
    expect(info.format).toBe('jpeg');
    expect(info.width).toBeGreaterThan(0);
    expect(meta.name).toBe('iphone.jpg');
  });

  it('refuses other sizes, other file types, and paths outside the share', async () => {
    await expect(previews.preview(root, 'big.jpg', 999)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(previews.preview(root, 'notes.txt', 320)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(previews.preview(root, '../secret.jpg', 320)).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
  });

  it('keeps the main thread free while converting an iPhone photo (streams keep flowing)', async () => {
    const fresh = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: path.join(dir, '.cache-thread') });
    let ticks = 0;
    const timer = setInterval(() => ticks++, 5);
    const started = Date.now();
    try {
      await read((await fresh.preview(root, 'iphone.HEIC', 1600)).stream);
    } finally {
      clearInterval(timer);
      await fresh.close();
    }
    const elapsed = Date.now() - started;
    // A blocked event loop would tick (almost) never during the conversion
    expect(ticks).toBeGreaterThan(Math.min(20, elapsed / 5 / 4));
  }, 60_000);

  it('can be switched off, and tells the server', async () => {
    const off = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: path.join(dir, '.cache-off'), thumbnails: false, viewer: false });
    expect(off.flags()).toEqual(['no-thumbnails', 'no-previews', 'hd-previews']);
    await expect(off.preview(root, 'big.jpg', 320)).rejects.toThrow('Thumbnails are turned off');
    await expect(off.preview(root, 'big.jpg', 640)).rejects.toThrow('Thumbnails are turned off');
    await expect(off.preview(root, 'big.jpg', 1600)).rejects.toThrow('Previews are turned off');
    expect(new Previews(new ShareResolver({ sharePaths: [] })).flags()).toEqual(['hd-previews']);
  });

  it("makes a listed folder's thumbnails in the background, waiting while the agent is busy", async () => {
    const cache = path.join(dir, '.cache-background');
    const fresh = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: cache });
    const render = jest.spyOn(fresh as any, 'render').mockResolvedValue(Buffer.from('jpeg'));
    let busy = true;
    fresh.setBusyCheck(() => busy);
    fresh.pregenerate(root, '', [
      { name: 'big.jpg', type: 'file' },
      { name: 'iphone.HEIC', type: 'file' },
      { name: 'notes.txt', type: 'file' },
      { name: 'Album', type: 'dir' },
    ]);
    await new Promise((r) => setTimeout(r, 600));
    expect(render).not.toHaveBeenCalled(); // streaming: wait
    busy = false;
    for (let i = 0; i < 40 && render.mock.calls.length < 3; i++) await new Promise((r) => setTimeout(r, 100));
    expect(render.mock.calls.map((c) => [path.basename(String(c[0])), c[1]])).toEqual([
      ['big.jpg', 320],
      ['iphone.HEIC', 320],
      ['iphone.HEIC', 1600], // iPhone photos: the viewer's preview too
    ]);
  });

  it('makes the larger sizes for high-density and large screens (4K TVs)', async () => {
    const tile = await read((await previews.preview(root, 'big.jpg', 640)).stream);
    const viewer = await read((await previews.preview(root, 'big.jpg', 2560)).stream);
    expect([(await sharp(tile).metadata()).width, (await sharp(viewer).metadata()).width]).toEqual([640, 2560]);
  });

  it('makes background thumbnails at the size the app asked for last', async () => {
    const fresh = new Previews(new ShareResolver({ sharePaths: [path.join(dir, 'share')] }), { cacheDir: path.join(dir, '.cache-hd') });
    const render = jest.spyOn(fresh as any, 'render').mockResolvedValue(Buffer.from('jpeg'));
    await fresh.preview(root, 'big.jpg', 640); // a 4K TV's tile
    await fresh.preview(root, 'big.jpg', 2560); // and its viewer
    render.mockClear();
    fresh.pregenerate(root, '', [{ name: 'iphone.HEIC', type: 'file' }]);
    for (let i = 0; i < 40 && render.mock.calls.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
    expect(render.mock.calls.map((c) => c[1])).toEqual([640, 2560]);
    await fresh.close();
  });
});

