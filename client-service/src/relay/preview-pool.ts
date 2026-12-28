/**
 * A small pool of preview worker threads. Each worker makes one preview at a
 * time; if workers can't be started (or one fails), previews are made on the
 * main thread instead, so they keep working.
 */

import * as path from 'path';
import { Worker } from 'worker_threads';
import { renderPreview } from './preview-render';

interface Job {
  id: number;
  file: string;
  size: number;
  resolve: (data: Buffer) => void;
  reject: (error: Error) => void;
}

export class PreviewPool {
  private workers: { worker: Worker; job: Job | null }[] = [];
  private queue: Job[] = [];
  private nextId = 1;
  private broken = false;

  constructor(private readonly size = 2) {}

  render(file: string, size: number): Promise<Buffer> {
    if (this.broken) return renderPreview(file, size);
    return new Promise<Buffer>((resolve, reject) => {
      this.queue.push({ id: this.nextId++, file, size, resolve, reject });
      this.pump();
    });
  }

  async close(): Promise<void> {
    const workers = this.workers.splice(0);
    await Promise.all(workers.map(({ worker }) => worker.terminate()));
  }

  private pump(): void {
    while (this.queue.length) {
      let slot = this.workers.find((w) => !w.job);
      if (!slot && this.workers.length < this.size) slot = this.start();
      if (!slot) return;
      const job = this.queue.shift()!;
      slot.job = job;
      slot.worker.postMessage({ id: job.id, file: job.file, size: job.size });
    }
  }

  private start(): { worker: Worker; job: Job | null } | undefined {
    try {
      // Running from TypeScript sources (ts-node, Jest): the worker needs ts-node too
      const ext = path.extname(__filename);
      const worker = new Worker(path.join(__dirname, `preview-worker${ext}`), ext === '.ts' ? { execArgv: ['--require', 'ts-node/register/transpile-only'] } : {});
      worker.unref(); // don't keep the agent (or a test run) alive
      const slot = { worker, job: null as Job | null };
      worker.on('message', ({ id, data, error }: { id: number; data?: Uint8Array; error?: string }) => {
        const job = slot.job;
        if (!job || job.id !== id) return;
        slot.job = null;
        if (data) job.resolve(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
        else job.reject(new Error(error || 'This image could not be read'));
        this.pump();
      });
      worker.on('error', (error) => this.fail(slot, error));
      worker.on('exit', (code) => code !== 0 && this.fail(slot, new Error(`preview worker stopped (${code})`)));
      this.workers.push(slot);
      return slot;
    } catch {
      this.fallBack();
      return undefined;
    }
  }

  /** A worker died: finish its job (and everything waiting) on the main thread from now on. */
  private fail(slot: { worker: Worker; job: Job | null }, _error: Error): void {
    this.workers = this.workers.filter((w) => w !== slot);
    const job = slot.job;
    slot.job = null;
    if (job) this.queue.unshift(job);
    this.fallBack();
  }

  private fallBack(): void {
    this.broken = true;
    for (const job of this.queue.splice(0)) renderPreview(job.file, job.size).then(job.resolve, job.reject);
  }
}
