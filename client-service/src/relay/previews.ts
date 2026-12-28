/**
 * Previews — small JPEG versions of photos, made on the PC.
 *
 * Over a slow home upload (e.g. a Cloudflare tunnel) sending a 5 MB original
 * for every thumbnail, or before showing a photo, is what makes browsing feel
 * slow. The app asks for a preview instead: 320 px for tiles, 1600 px for the
 * viewer (the original is loaded only when zooming in); high-density and large
 * screens (4K TVs) ask for 640 / 2560 px. HEIC/HEIF photos
 * (iPhone) are converted, so they show in every browser and on Android.
 *
 * Previews are cached in the agent's folder (keyed by path, size and
 * modification time) and at most two are made at a time, in worker threads
 * (so converting photos never pauses video and file streams). The viewer's size
 * goes ahead of waiting thumbnails (the photo someone is looking at comes
 * first), and requests for a preview already being made share that work.
 *
 * Thumbnails of a listed folder are made in the background (pregenerate), one
 * at a time and only while nothing else is waiting or streaming, so they are
 * usually ready when the app asks for them.
 *
 * Switches (agent environment): PCS_THUMBNAILS=off (no tile thumbnails),
 * PCS_PREVIEWS=off (no viewer previews: originals are sent; iPhone HEIC photos
 * then only show in Safari), PCS_PREVIEW_PREGENERATE=off (thumbnails only when
 * asked for).
 */

import { createHash } from 'crypto';
import { promises as fsp } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import { ReadMeta } from './relay.protocol';
import { PathError } from './safe-path';
import { ShareResolver } from './shares';
import { PreviewPool } from './preview-pool';

/** Tiles (320, or 640 on high-density screens such as 4K TVs) and the viewer (1600, or 2560 on large screens). */
export const PREVIEW_SIZES = [320, 640, 1600, 2560];
const MAX_TILE_SIZE = 640;
export const isTileSize = (size: number) => size <= MAX_TILE_SIZE;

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
  thumbnails?: boolean; // 320/640 px tiles (default on)
  viewer?: boolean; // 1600/2560 px viewer previews (default on)
  pregenerate?: boolean; // make a listed folder's thumbnails in the background (default on)
  pool?: PreviewPool;
}

/** On unless set to off / false / 0. */
export const envSwitch = (value: string | undefined) => !/^(off|false|0|no)$/i.test((value || '').trim());

export const previewOptionsFromEnv = (env = process.env): PreviewOptions => ({
  thumbnails: envSwitch(env.PCS_THUMBNAILS),
  viewer: envSwitch(env.PCS_PREVIEWS),
  pregenerate: envSwitch(env.PCS_PREVIEW_PREGENERATE),
});

const BACKGROUND_MAX = 400;
const IDLE_POLL_MS = 250;

export class Previews {
  private readonly cacheDir: string;
  private running = 0;
  private waiting: (() => void)[] = [];
  private inFlight = new Map<string, Promise<Buffer>>();
  private writes = 0;
  private readonly thumbnails: boolean;
  private readonly viewer: boolean;
  private readonly pregenerateOn: boolean;
  private readonly pool: PreviewPool;
  private background: { root: string; path: string; size: number }[] = [];
  private backgroundRunning = false;
  private busy: () => boolean = () => false;
  // Background work makes the sizes the app asked for last (a 4K TV wants larger ones)
  private tileSize = 320;
  private viewerSize = 1600;

  constructor(
    private readonly shares: ShareResolver,
    options: PreviewOptions = {}
  ) {
    this.cacheDir = options.cacheDir || path.join(os.homedir(), '.pcs-agent', 'previews');
    this.thumbnails = options.thumbnails ?? true;
    this.viewer = options.viewer ?? true;
    this.pregenerateOn = options.pregenerate ?? true;
    this.pool = options.pool || new PreviewPool(MAX_PARALLEL);
  }

  /** Stops background work and the worker threads (agent shutdown). */
  async close(): Promise<void> {
    this.background = [];
    await this.pool.close();
  }

  /** Capability flags for the server: which previews this computer doesn't make. */
  flags(): string[] {
    // hd-previews: makes the 640/2560 sizes too (older agents only 320/1600)
    return [...(this.thumbnails ? [] : ['no-thumbnails']), ...(this.viewer ? [] : ['no-previews']), 'hd-previews'];
  }

  /** Background work waits while this says the agent is busy (e.g. streaming a video). */
  setBusyCheck(check: () => boolean): void {
    this.busy = check;
  }

  /**
   * A folder was listed: make its thumbnails (and iPhone photos' viewer previews) in the
   * background. The newest folder replaces what was still waiting.
   */
  pregenerate(root: string, folder: string, entries: { name: string; type: string }[]): void {
    if (!this.pregenerateOn) return;
    const images = entries.filter((e) => e.type === 'file' && canPreview(e.name));
    const at = (name: string) => (folder ? `${folder}/${name}` : name);
    const jobs = [
      ...(this.thumbnails ? images.map((e) => ({ root, path: at(e.name), size: this.tileSize })) : []),
      ...(this.viewer ? images.filter((e) => HEIC.has(path.extname(e.name).slice(1).toLowerCase())).map((e) => ({ root, path: at(e.name), size: this.viewerSize })) : []),
    ];
    this.background = jobs.slice(0, BACKGROUND_MAX);
    if (!this.backgroundRunning && this.background.length) void this.runBackground();
  }

  private async runBackground(): Promise<void> {
    this.backgroundRunning = true;
    try {
      while (this.background.length) {
        // Only when nothing the user is waiting for is running or queued
        while (this.running > 0 || this.waiting.length > 0 || this.busy()) {
          await new Promise((resolve) => setTimeout(resolve, IDLE_POLL_MS));
        }
        const job = this.background.shift();
        if (!job) break;
        try {
          await this.preview(job.root, job.path, job.size); // cached for when it's asked for
        } catch {
          // unreadable, removed, locked...: skip
        }
      }
    } finally {
      this.backgroundRunning = false;
    }
  }

  /**
   * A JPEG preview no larger than size × size (never enlarged).
   * @throws PathError BAD_REQUEST (size / type) | NOT_A_FILE | NOT_FOUND | FORBIDDEN_PATH
   */
  /** @param signal cancelled while waiting for its turn: the preview isn't made (unless others want it too) */
  async preview(root: string, remotePath: string, size: number, signal?: AbortSignal): Promise<{ meta: ReadMeta; stream: Readable }> {
    if (!PREVIEW_SIZES.includes(size)) throw new PathError('BAD_REQUEST', 'Unsupported preview size');
    const tile = isTileSize(size);
    if (tile ? !this.thumbnails : !this.viewer) {
      throw new PathError('BAD_REQUEST', tile ? 'Thumbnails are turned off on this computer' : 'Previews are turned off on this computer');
    }
    if (!signal?.aborted) {
      if (tile) this.tileSize = size;
      else this.viewerSize = size;
    }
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

  /** Made in a worker thread (see preview-pool.ts). */
  private async render(file: string, size: number): Promise<Buffer> {
    try {
      return await this.pool.render(file, size);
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
        return await this.renderOnce(key, () => this.limit(() => this.render(target, size), !isTileSize(size), signal), cached);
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
