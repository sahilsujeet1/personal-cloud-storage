/**
 * Uploads — files sent from the app in chunks.
 *
 * Each upload is written next to its destination as `.pcs-upload-<id>.part`
 * (chunks land at their offset, in any order, several at once) with a sidecar
 * `.pcs-upload-<id>.json` listing the chunks received. So an upload can be
 * paused and resumed — even after the agent restarts — and cancelled.
 * complete() checks every byte arrived, then renames the part to its final
 * name ("name (1).ext" on clashes, unless the upload was started with `replace`:
 * then it takes the existing file's place — never a folder's).
 *
 * Same safety rules as other changes: the folder is resolved inside a share
 * (ShareResolver.resolve, registered-disk boundary included), names are
 * validated, PCS_READ_ONLY refuses uploads. Listings hide these temp files.
 */

import { promises as fsp } from 'fs';
import * as path from 'path';
import { UploadState } from './relay.protocol';
import { PathError } from './safe-path';
import { ShareResolver } from './shares';
import { uniqueTarget, validateName } from './file-ops';

export const UPLOAD_PREFIX = '.pcs-upload-';
export const MIN_CHUNK_BYTES = 64 * 1024;
export const MAX_CHUNK_BYTES = 16 * 1024 * 1024; // announced as BIG_CHUNKS_CAPABILITY (older agents: 8 MiB)
/** Tells the server this agent takes chunks up to 16 MiB (it then uses them for big files). */
export const BIG_CHUNKS_CAPABILITY = 'upload-chunks-16m';
const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UploadTarget {
  uploadId: string;
  root: string;
  path: string;
}

export interface UploadStart extends UploadTarget {
  name: string;
  size: number;
  chunkSize: number;
  replace?: boolean;
}

interface Sidecar {
  name: string;
  size: number;
  chunkSize: number;
  received: number[];
  replace?: boolean;
}

export const chunkCount = (size: number, chunkSize: number) => Math.ceil(size / chunkSize);

export class Uploads {
  // Chunk writes of one upload update its sidecar one at a time
  private queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly shares: ShareResolver,
    private readonly options: { readOnly?: boolean } = {}
  ) {}

  /** Starts an upload, or returns what was received so far (resume). */
  async start(op: UploadStart): Promise<UploadState> {
    this.assertWritable();
    const name = validateName(op.name);
    if (!Number.isSafeInteger(op.size) || op.size < 0) throw new PathError('BAD_REQUEST', 'Invalid file size');
    if (!Number.isInteger(op.chunkSize) || op.chunkSize < MIN_CHUNK_BYTES || op.chunkSize > MAX_CHUNK_BYTES) {
      throw new PathError('BAD_REQUEST', 'Invalid chunk size');
    }
    const files = await this.files(op);

    const existing = await this.readSidecar(files.sidecar);
    if (existing) {
      if (existing.name !== name || existing.size !== op.size || existing.chunkSize !== op.chunkSize) {
        throw new PathError('BAD_REQUEST', 'This upload was started with a different file');
      }
      if (!(await exists(files.part))) {
        existing.received = []; // part lost: start over
        await this.writeSidecar(files.sidecar, existing);
        await fsp.writeFile(files.part, '');
      }
      return state(existing);
    }

    await fsp.writeFile(files.part, '');
    const sidecar: Sidecar = { name, size: op.size, chunkSize: op.chunkSize, received: [], ...(op.replace ? { replace: true } : {}) };
    await this.writeSidecar(files.sidecar, sidecar);
    return state(sidecar);
  }

  /** Writes one chunk at its offset. */
  chunk(op: UploadTarget & { index: number }, data: Buffer): Promise<UploadState> {
    return this.serialize(op.uploadId, async () => {
      this.assertWritable();
      const files = await this.files(op);
      const sidecar = await this.readSidecar(files.sidecar);
      if (!sidecar) throw new PathError('NOT_FOUND', 'This upload was cancelled or never started');
      const count = chunkCount(sidecar.size, sidecar.chunkSize);
      if (!Number.isInteger(op.index) || op.index < 0 || op.index >= count) throw new PathError('BAD_REQUEST', 'Invalid chunk');
      const expected = op.index === count - 1 ? sidecar.size - op.index * sidecar.chunkSize : sidecar.chunkSize;
      if (data.length !== expected) throw new PathError('BAD_REQUEST', `Chunk ${op.index} should be ${expected} bytes, got ${data.length}`);

      const handle = await fsp.open(files.part, 'r+');
      try {
        await handle.write(data, 0, data.length, op.index * sidecar.chunkSize);
      } finally {
        await handle.close();
      }
      if (!sidecar.received.includes(op.index)) {
        sidecar.received.push(op.index);
        sidecar.received.sort((a, b) => a - b);
        await this.writeSidecar(files.sidecar, sidecar);
      }
      return state(sidecar);
    });
  }

  /** Every chunk arrived: give the file its name. */
  complete(op: UploadTarget): Promise<{ name: string }> {
    return this.serialize(op.uploadId, async () => {
      this.assertWritable();
      const files = await this.files(op);
      const sidecar = await this.readSidecar(files.sidecar);
      if (!sidecar) throw new PathError('NOT_FOUND', 'This upload was cancelled or never started');
      const missing = chunkCount(sidecar.size, sidecar.chunkSize) - sidecar.received.length;
      if (missing > 0) throw new PathError('BAD_REQUEST', `${missing} part${missing > 1 ? 's are' : ' is'} still missing`);
      const size = (await fsp.stat(files.part)).size;
      if (size !== sidecar.size) throw new PathError('BAD_REQUEST', 'The received file has the wrong size');

      const wanted = path.join(files.dir, sidecar.name);
      const replaceable = sidecar.replace && (await fsp.stat(wanted).then((s) => s.isFile(), () => false));
      // rename() replaces an existing file atomically (also on Windows)
      const target = replaceable ? wanted : await uniqueTarget(files.dir, sidecar.name, false);
      await fsp.rename(files.part, target);
      await fsp.rm(files.sidecar, { force: true });
      return { name: path.basename(target) };
    });
  }

  /** Throws away what was received. */
  cancel(op: UploadTarget): Promise<{ cancelled: boolean }> {
    return this.serialize(op.uploadId, async () => {
      const files = await this.files(op);
      await fsp.rm(files.part, { force: true });
      await fsp.rm(files.sidecar, { force: true });
      return { cancelled: true };
    });
  }

  // ---- helpers ----------------------------------------------------------------

  private async files(op: UploadTarget): Promise<{ dir: string; part: string; sidecar: string }> {
    if (typeof op.uploadId !== 'string' || !UPLOAD_ID.test(op.uploadId)) throw new PathError('BAD_REQUEST', 'Invalid upload id');
    const { target: dir } = await this.shares.resolve(op.root, op.path || '');
    if (!(await fsp.stat(dir)).isDirectory()) throw new PathError('NOT_A_DIRECTORY', 'Not a folder');
    const base = path.join(dir, `${UPLOAD_PREFIX}${op.uploadId.toLowerCase()}`);
    return { dir, part: `${base}.part`, sidecar: `${base}.json` };
  }

  private async readSidecar(file: string): Promise<Sidecar | null> {
    try {
      const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
      if (typeof parsed?.name === 'string' && Number.isSafeInteger(parsed.size) && Number.isInteger(parsed.chunkSize) && Array.isArray(parsed.received)) {
        return parsed;
      }
    } catch {
      // missing or unreadable
    }
    return null;
  }

  /** Atomic replace, so a crash never leaves a half-written sidecar. */
  private async writeSidecar(file: string, sidecar: Sidecar): Promise<void> {
    const temp = `${file}.tmp`;
    await fsp.writeFile(temp, JSON.stringify(sidecar));
    await fsp.rename(temp, file);
  }

  private serialize<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) || Promise.resolve();
    const next = previous.then(work, work);
    const settled = next.catch(() => undefined);
    this.queues.set(key, settled);
    settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return next;
  }

  private assertWritable(): void {
    if (this.options.readOnly) throw new PathError('READ_ONLY', 'Changes are turned off on this computer (PCS_READ_ONLY)');
  }
}

function state(sidecar: Sidecar): UploadState {
  const count = chunkCount(sidecar.size, sidecar.chunkSize);
  const last = count - 1;
  const receivedBytes = sidecar.received.reduce(
    (sum, index) => sum + (index === last ? sidecar.size - index * sidecar.chunkSize : sidecar.chunkSize),
    0
  );
  return { received: sidecar.received, receivedBytes };
}

async function exists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}
