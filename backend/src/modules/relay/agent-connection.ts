/**
 * AgentConnection
 * Server-side handle for one connected PC agent. Multiplexes many
 * concurrent requests over the agent's WebSocket.
 *
 * - request(): one JSON reply
 * - requestWithData(): one JSON reply for a request followed by a binary frame (upload chunks)
 * - openRead(): metadata + a Readable of file bytes, with flow control
 *   (pause/resume sent to the agent when the HTTP client is slow) and
 *   cancellation when the consumer goes away.
 *
 * Events: 'storage' (StorageEvent) — disks/shares snapshot pushed by the agent.
 */

import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { Readable } from 'stream';
import WebSocket from 'ws';
import {
  AgentMessage,
  ByteRange,
  ReadMeta,
  RelayError,
  RelayOperation,
  REQUEST_ID_BYTES,
  LEGACY_OPERATIONS,
  ServerMessage,
  StorageEvent,
} from './relay.protocol';

export class RelayRequestError extends Error {
  constructor(public readonly code: RelayError['code'] | 'DEVICE_OFFLINE' | 'TIMEOUT' | 'AGENT_OUTDATED' | 'CANCELLED', message: string) {
    super(message);
    this.name = 'RelayRequestError';
  }
}

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

interface ActiveStream {
  stream: Readable;
  paused: boolean; // agent told to stop sending until the consumer drains
}

const DEFAULT_TIMEOUT_MS = 30_000;
// Making a preview can wait behind others on the computer (iPhone HEIC conversion is slow)
const PREVIEW_TIMEOUT_MS = 120_000;
const STREAM_HIGH_WATER_MARK = 4 * 1024 * 1024;

export class AgentConnection extends EventEmitter {
  private pending = new Map<string, PendingRequest>();
  private streams = new Map<string, ActiveStream>();
  private closed = false;

  constructor(
    public readonly deviceId: string,
    private readonly socket: WebSocket,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
    public readonly capabilities: ReadonlySet<string> = new Set(LEGACY_OPERATIONS)
  ) {
    super();
    socket.on('message', (data, isBinary) => this.onMessage(data as Buffer, isBinary));
    socket.on('close', () => this.onClose());
    socket.on('error', () => this.onClose());
  }

  get isOpen(): boolean {
    return !this.closed && this.socket.readyState === WebSocket.OPEN;
  }

  /** @param timeoutMs override for slow operations (e.g. copying large folders) */
  request<T>(operation: Exclude<RelayOperation, { op: 'read' | 'preview' }>, timeoutMs?: number): Promise<T> {
    return this.send<T>(randomUUID(), operation, timeoutMs);
  }

  /** Sends the operation, then `data` as one binary frame with the same id (e.g. an upload chunk). */
  requestWithData<T>(operation: Extract<RelayOperation, { op: 'uploadChunk' }>, data: Buffer, timeoutMs?: number): Promise<T> {
    return this.send<T>(randomUUID(), operation, timeoutMs, data);
  }

  /** @param signal abort (e.g. the HTTP client went away): the agent stops working on it */
  async openRead(
    root: string,
    path: string,
    range?: ByteRange,
    signal?: AbortSignal
  ): Promise<{ meta: ReadMeta; stream: Readable }> {
    return this.openStream({ op: 'read', root, path, range }, undefined, signal);
  }

  /** A JPEG preview of a photo (size: one of the agent's preview sizes). */
  openPreview(root: string, path: string, size: number, signal?: AbortSignal): Promise<{ meta: ReadMeta; stream: Readable }> {
    return this.openStream({ op: 'preview', root, path, size }, PREVIEW_TIMEOUT_MS, signal);
  }

  private async openStream(
    operation: Extract<RelayOperation, { op: 'read' | 'preview' }>,
    timeoutMs?: number,
    signal?: AbortSignal
  ): Promise<{ meta: ReadMeta; stream: Readable }> {
    if (signal?.aborted) throw new RelayRequestError('CANCELLED', 'Request cancelled');
    const id = randomUUID();
    const stream = new Readable({
      highWaterMark: STREAM_HIGH_WATER_MARK,
      read: () => {
        const active = this.streams.get(id);
        if (active?.paused) {
          active.paused = false;
          this.post({ t: 'resume', id });
        }
      },
      destroy: (error, callback) => {
        if (this.streams.delete(id)) {
          this.post({ t: 'cancel', id });
        }
        callback(error);
      },
    });

    // Register before sending so no early chunk is dropped
    this.streams.set(id, { stream, paused: false });
    // Given up before the agent answered (e.g. a thumbnail scrolled away or a file opened):
    // tell the agent, which drops it from its queue
    const onAbort = () => {
      const pending = this.pending.get(id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.reject(new RelayRequestError('CANCELLED', 'Request cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const meta = await this.send<ReadMeta>(id, operation, timeoutMs);
      return { meta, stream };
    } catch (error) {
      stream.destroy(); // posts "cancel" to the agent while the stream is registered
      this.streams.delete(id);
      throw error;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  close(code = 1000, reason = ''): void {
    this.socket.close(code, reason);
    this.onClose();
  }

  private send<T>(id: string, operation: RelayOperation, timeoutMs = this.timeoutMs, data?: Buffer): Promise<T> {
    if (!this.isOpen) {
      return Promise.reject(new RelayRequestError('DEVICE_OFFLINE', 'Device is offline'));
    }
    if (!this.capabilities.has(operation.op)) {
      return Promise.reject(
        new RelayRequestError(
          'AGENT_OUTDATED',
          'The PCS agent on this computer is out of date. Restart it (npm run agent) to use this feature.'
        )
      );
    }

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new RelayRequestError('TIMEOUT', 'Device did not respond in time'));
      }, timeoutMs);

      this.pending.set(id, { resolve: resolve as (d: unknown) => void, reject, timer });
      this.post({ t: 'req', id, ...operation } as ServerMessage);
      if (data && this.isOpen) this.socket.send(Buffer.concat([Buffer.from(id, 'ascii'), data]));
    });
  }

  private post(message: ServerMessage): void {
    if (this.isOpen) {
      this.socket.send(JSON.stringify(message));
    }
  }

  private onMessage(data: Buffer, isBinary: boolean): void {
    if (isBinary) {
      this.onChunk(data);
      return;
    }

    let message: AgentMessage;
    try {
      message = JSON.parse(data.toString('utf8'));
    } catch {
      return; // ignore malformed frames
    }

    switch (message.t) {
      case 'res': {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.ok) {
          pending.resolve(message.data);
        } else {
          pending.reject(new RelayRequestError(message.error.code, message.error.message));
        }
        return;
      }
      case 'end': {
        const active = this.streams.get(message.id);
        if (active) {
          this.streams.delete(message.id);
          active.stream.push(null);
        }
        return;
      }
      case 'err': {
        const active = this.streams.get(message.id);
        if (active) {
          this.streams.delete(message.id);
          active.stream.destroy(new RelayRequestError(message.error.code, message.error.message));
        }
        return;
      }
      case 'event':
        if (message.event === 'storage') this.emit('storage', message as StorageEvent);
        return;
    }
  }

  private onChunk(frame: Buffer): void {
    if (frame.length < REQUEST_ID_BYTES) return;
    const id = frame.subarray(0, REQUEST_ID_BYTES).toString('ascii');
    const active = this.streams.get(id);
    if (!active) return; // cancelled or unknown

    if (!active.stream.push(frame.subarray(REQUEST_ID_BYTES)) && !active.paused) {
      active.paused = true;
      this.post({ t: 'pause', id });
    }
  }

  private onClose(): void {
    if (this.closed) return;
    this.closed = true;

    const offline = () => new RelayRequestError('DEVICE_OFFLINE', 'Device disconnected');
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(offline());
    }
    this.pending.clear();

    const active = [...this.streams.values()];
    this.streams.clear();
    for (const { stream } of active) {
      stream.destroy(offline());
    }
  }
}
