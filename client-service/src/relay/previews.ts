/**
 * Previews — small JPEG versions of photos, made on the PC.
 *
 * Over a slow home upload (e.g. a Cloudflare tunnel) sending a 5 MB original
 * for every thumbnail, or before showing a photo, is what makes browsing feel
 * slow. The app asks for a preview instead: 320 px for tiles, 1600 px for the
 * viewer (the original is loaded only when zooming in). HEIC/HEIF photos
 * (iPhone) are converted, so they show in every browser and on Android.
 *
 * Previews are cached in the agent's folder (keyed by path, size and
 * modification time) and at most two are made at a time. The viewer's size
 * goes ahead of waiting thumbnails (the photo someone is looking at comes
 * first), and requests for a preview already being made share that work.
 */

import { createHash } from 'crypto';
import { promises as fsp } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import { ReadMeta } from './relay.protocol';
import { PathError } from './safe-path';
import { ShareResolver } from './shares';

export const PREVIEW_SIZES = [320, 1600];

/** The preview was no longer wanted when its turn came. */
export class PreviewCancelled extends PathError {
  constructor() {
    super('BAD_REQUEST', 'Preview cancelled');
  }
}
const HEIC = new Set(['heic', 'heif']);
const SUPPORTED = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'tif', 'tiff', 'avif', ...HEIC]);
const MAX_INPUT_BYTES = 200 * 1024 * 1024;
const MAX_CACHE_FILES = 5000;
const MAX_PARALLEL = 2;

export const canPreview = (name: string) => SUPPORTED.has(path.extname(name).slice(1).toLowerCase());

export interface PreviewOptions {
  cacheDir?: string;
}

export class Previews {
  private readonly cacheDir: string;
  private running = 0;
  private waiting: (() => void)[] = [];
  private inFlight = new Map<string, Promise<Buffer>>();
  private writes = 0;

  constructor(
    private readonly shares: ShareResolver,
    options: PreviewOptions = {}
  ) {
    this.cacheDir = options.cacheDir || path.join(os.homedir(), '.pcs-agent', 'previews');
  }

  /**
   * A JPEG preview no larger than size × size (never enlarged).
   * @throws PathError BAD_REQUEST (size / type) | NOT_A_FILE | NOT_FOUND | FORBIDDEN_PATH
   */
  /** @param signal cancelled while waiting for its turn: the preview isn't made (unless others want it too) */
  async preview(root: string, remotePath: string, size: number, signal?: AbortSignal): Promise<{ meta: ReadMeta; stream: Readable }> {
    if (!PREVIEW_SIZES.includes(size)) throw new PathError('BAD_REQUEST', 'Unsupported preview size');
    const { target } = await this.shares.resolve(root, remotePath);
    const stats = await fsp.stat(target);
    if (!stats.isFile()) throw new PathError('NOT_A_FILE', 'Not a file');
    if (!canPreview(target)) throw new PathError('BAD_REQUEST', 'No preview for this file type');
    if (stats.size > MAX_INPUT_BYTES) throw new PathError('BAD_REQUEST', 'File too large for a preview');

    const key = createHash('sha1').update(`${target}\n${stats.size}\n${stats.mtimeMs}\n${size}`).digest('hex');
    const cached = path.join(this.cacheDir, `${key}.jpg`);
    let data: Buffer;
    try {
      data = await fsp.readFile(cached);
    } catch {
      data = await this.renderShared(key, size, target, cached, signal);
    }

    const base = path.basename(target, path.extname(target));
    return {
      meta: { name: `${base}.jpg`, totalSize: data.length, start: 0, end: data.length - 1, modifiedAt: stats.mtime.toISOString() },
      stream: Readable.from([data]),
    };
  }

  private async render(file: string, size: number): Promise<Buffer> {
    // Loaded on first use: the agent starts fast and works even if they are unavailable
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sharp = require('sharp');
    let input: string | Buffer = file;
    if (HEIC.has(path.extname(file).slice(1).toLowerCase())) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const heicConvert = require('heic-convert');
      input = Buffer.from(await heicConvert({ buffer: await fsp.readFile(file), format: 'JPEG', quality: 0.92 }));
    }
    try {
      return await sharp(input, { failOn: 'none' })
        .rotate() // apply the camera's orientation
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: size <= 320 ? 72 : 84 })
        .toBuffer();
    } catch {
      throw new PathError('BAD_REQUEST', 'This image could not be read');
    }
  }

  /**
   * One rendering per preview at a time: later requests wait for the same result. A
   * rendering cancelled before it started (its requester left) is made again for the
   * others who still want it.
   */
  private async renderShared(key: string, size: number, target: string, cached: string, signal?: AbortSignal): Promise<Buffer> {
    for (;;) {
      try {
        return await this.renderOnce(key, () => this.limit(() => this.render(target, size), size > 320, signal), cached);
      } catch (error) {
        if (!(error instanceof PreviewCancelled) || signal?.aborted) throw error;
      }
    }
  }

  /** One rendering per preview at a time: later requests wait for the same result. */
  private renderOnce(key: string, work: () => Promise<Buffer>, cached: string): Promise<Buffer> {
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = work()
        .then((data) => {
          void this.store(cached, data);
          return data;
        })
        .finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, pending);
    }
    return pending;
  }

  private async store(file: string, data: Buffer): Promise<void> {
    try {
      await fsp.mkdir(this.cacheDir, { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await fsp.writeFile(temp, data);
      await fsp.rename(temp, file);
      if (++this.writes % 200 === 0) await this.prune();
    } catch {
      // caching is best effort
    }
  }

  /** Keeps the cache to MAX_CACHE_FILES, removing the oldest. */
  private async prune(): Promise<void> {
    const names = (await fsp.readdir(this.cacheDir)).filter((n) => n.endsWith('.jpg'));
    if (names.length <= MAX_CACHE_FILES) return;
    const withTimes = await Promise.all(
      names.map(async (n) => ({ n, t: (await fsp.stat(path.join(this.cacheDir, n)).catch(() => null))?.mtimeMs ?? 0 }))
    );
    withTimes.sort((a, b) => a.t - b.t);
    for (const { n } of withTimes.slice(0, names.length - MAX_CACHE_FILES)) {
      await fsp.rm(path.join(this.cacheDir, n), { force: true });
    }
  }

  /** At most MAX_PARALLEL at a time; `urgent` work (the viewer's photo) waits at the front. */
  private async limit<T>(work: () => Promise<T>, urgent = false, signal?: AbortSignal): Promise<T> {
    if (this.running >= MAX_PARALLEL) {
      await new Promise<void>((resolve) => (urgent ? this.waiting.unshift(resolve) : this.waiting.push(resolve)));
    }
    if (signal?.aborted) {
      this.waiting.shift()?.(); // pass the turn on
      throw new PreviewCancelled();
    }
    this.running++;
    try {
      return await work();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}
