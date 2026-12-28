/**
 * RelayAgent — keeps an outbound WebSocket to the backend relay open and
 * answers file requests from it. Outbound-only, so it works behind NAT
 * without port forwarding.
 *
 * Events: 'connected', 'disconnected', 'unauthorized' (token revoked), 'error'
 */

import { EventEmitter } from 'events';
import { Readable } from 'stream';
import WebSocket from 'ws';
import { FsHandler } from './fs-handler';
import { FileOps } from './file-ops';
import { BIG_CHUNKS_CAPABILITY, Uploads } from './uploads';
import { Previews } from './previews';
import { PathError } from './safe-path';
import { AgentMessage, CAPABILITIES_HEADER, REQUEST_ID_BYTES, RelayError, ServerMessage, VOLUMES_CAPABILITY } from './relay.protocol';

// Every operation this agent handles (announced to the backend on connect)
export const SUPPORTED_OPERATIONS = [
  'drives', 'list', 'read', 'detect', 'localList', 'addShare', 'removeShare',
  'mkdir', 'rename', 'delete', 'copy', 'move', 'stat',
  'uploadStart', 'uploadChunk', 'uploadComplete', 'uploadCancel', 'preview', 'search',
  VOLUMES_CAPABILITY, // sends storage events (disks attached, shares)
  BIG_CHUNKS_CAPABILITY, // upload chunks up to 16 MiB
];

const MIN_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 60_000;
const SOCKET_HIGH_WATER = 8 * 1024 * 1024; // pause disk reads above this
const SOCKET_LOW_WATER = 1 * 1024 * 1024;
const DRAIN_POLL_MS = 20;
const STORAGE_EVENT_DEBOUNCE_MS = 500;
const CHUNK_WAIT_MS = 60_000; // an uploadChunk request's bytes must follow promptly

interface ActiveRead {
  stream: Readable;
  serverPaused: boolean; // server asked us to wait (slow HTTP client)
  socketPaused: boolean; // our own send buffer is full
}

export class RelayAgent extends EventEmitter {
  private ws?: WebSocket;
  private reads = new Map<string, ActiveRead>();
  // Previews not started yet: the server may cancel them (nobody waiting any more)
  private pendingPreviews = new Map<string, AbortController>();
  // uploadChunk requests waiting for their binary frame
  private chunkRequests = new Map<string, { message: Extract<ServerMessage, { t: 'req' }>; timer: NodeJS.Timeout }>();
  private backoffMs = MIN_BACKOFF_MS;
  private reconnectTimer?: NodeJS.Timeout;
  private drainTimer?: NodeJS.Timeout;
  private storageTimer?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    private readonly relayUrl: string,
    private readonly deviceToken: string,
    private readonly fsHandler: FsHandler,
    private readonly fileOps?: FileOps,
    private readonly uploads?: Uploads,
    private readonly previews?: Previews,
    /** The server's own certificate to trust (its self-signed local https address) */
    private readonly tls: { ca?: string } = {}
  ) {
    super();
    // Background thumbnails wait while files or videos are being sent
    this.previews?.setBusyCheck(() => this.reads.size > 0);
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.drainTimer);
    clearTimeout(this.storageTimer);
    this.abortAllReads();
    this.ws?.close(1000, 'Agent shutting down');
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** Tells the backend (soon, coalesced) that disks or shares changed. */
  notifyStorageChanged(delayMs = STORAGE_EVENT_DEBOUNCE_MS): void {
    clearTimeout(this.storageTimer);
    this.storageTimer = setTimeout(() => void this.sendStorageEvent(), delayMs);
  }

  private async sendStorageEvent(): Promise<void> {
    if (!this.connected) return;
    try {
      const snapshot = await this.fsHandler.storageSnapshot();
      this.send({ t: 'event', event: 'storage', ...snapshot });
    } catch (error) {
      this.emit('error', error as Error);
    }
  }

  private connect(): void {
    const ws = new WebSocket(this.relayUrl, {
      headers: {
        Authorization: `Bearer ${this.deviceToken}`,
        [CAPABILITIES_HEADER]: [...SUPPORTED_OPERATIONS, ...(this.previews?.flags() || [])].join(','),
      },
      perMessageDeflate: false, // most media is already compressed
      ...(this.tls.ca ? { ca: this.tls.ca } : {}),
    });
    this.ws = ws;

    ws.on('open', () => {
      this.backoffMs = MIN_BACKOFF_MS;
      this.emit('connected');
      this.notifyStorageChanged(0);
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) this.onBinary(data as Buffer);
      else this.onControl(data.toString());
    });

    ws.on('unexpected-response', (_req, res) => {
      if (res.statusCode === 401) {
        this.stopped = true; // device deleted or token invalid — retrying won't help
        this.emit('unauthorized');
      } else {
        this.emit('error', new Error(`Relay refused connection: HTTP ${res.statusCode}`));
      }
      ws.terminate();
    });

    ws.on('error', (error) => this.emit('error', error));

    ws.on('close', (code) => {
      this.abortAllReads();
      if (this.ws === ws) this.ws = undefined;
      this.emit('disconnected', code);
      if (code === 4001) {
        this.stopped = true; // device removed by its owner
        this.emit('unauthorized');
      }
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delayMs = Math.round(this.backoffMs + Math.random() * 0.3 * this.backoffMs);
    this.emit('reconnecting', delayMs);
    this.reconnectTimer = setTimeout(() => this.connect(), delayMs);
    this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
  }

  private onControl(raw: string): void {
    let message: ServerMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }

    switch (message.t) {
      case 'req':
        if (message.op === 'uploadChunk') {
          // Its bytes arrive in the next binary frame with the same id
          const timer = setTimeout(() => {
            if (this.chunkRequests.delete(message.id)) {
              this.send({ t: 'res', id: message.id, ok: false, error: { code: 'BAD_REQUEST', message: 'Upload chunk data did not arrive' } });
            }
          }, CHUNK_WAIT_MS);
          this.chunkRequests.set(message.id, { message, timer });
          return;
        }
        void this.handleRequest(message);
        return;
      case 'cancel': {
        this.pendingPreviews.get(message.id)?.abort();
        const read = this.reads.get(message.id);
        if (read) {
          this.reads.delete(message.id);
          read.stream.destroy();
        }
        return;
      }
      case 'pause':
      case 'resume': {
        const read = this.reads.get(message.id);
        if (read) {
          read.serverPaused = message.t === 'pause';
          this.applyFlow(read);
        }
        return;
      }
    }
  }

  private onBinary(frame: Buffer): void {
    if (frame.length < REQUEST_ID_BYTES) return;
    const id = frame.subarray(0, REQUEST_ID_BYTES).toString('ascii');
    const pending = this.chunkRequests.get(id);
    if (!pending) return;
    this.chunkRequests.delete(id);
    clearTimeout(pending.timer);
    void this.handleRequest(pending.message, frame.subarray(REQUEST_ID_BYTES));
  }

  private async handleRequest(message: Extract<ServerMessage, { t: 'req' }>, data?: Buffer): Promise<void> {
    const { id } = message;
    try {
      switch (message.op) {
        case 'drives':
          return this.send({ t: 'res', id, ok: true, data: await this.fsHandler.drives() });
        case 'list': {
          const listing = await this.fsHandler.list(message.root, message.path);
          this.send({ t: 'res', id, ok: true, data: listing });
          // The listing first; then its thumbnails in the background
          this.previews?.pregenerate(message.root, message.path, listing.entries);
          return;
        }
        case 'read':
          return this.startStream(id, await this.fsHandler.read(message.root, message.path, message.range));
        case 'preview': {
          if (!this.previews) throw new PathError('BAD_REQUEST', 'Previews are not available on this computer');
          const cancel = new AbortController();
          this.pendingPreviews.set(id, cancel);
          try {
            const opened = await this.previews.preview(message.root, message.path, message.size, cancel.signal);
            if (cancel.signal.aborted) return; // the server stopped waiting
            return this.startStream(id, opened);
          } finally {
            this.pendingPreviews.delete(id);
          }
        }
        case 'search':
          return this.send({ t: 'res', id, ok: true, data: await this.fsHandler.search(message.root, message.path, message.query, message.limit) });
        case 'detect':
          return this.send({ t: 'res', id, ok: true, data: await this.fsHandler.detect() });
        case 'localList':
          return this.send({ t: 'res', id, ok: true, data: await this.fsHandler.localList(message.path) });
        case 'addShare': {
          const data = await this.fsHandler.addShare(message.path, message.name, { volumeKey: message.volumeKey, rootId: message.rootId });
          this.notifyStorageChanged();
          return this.send({ t: 'res', id, ok: true, data });
        }
        case 'removeShare': {
          const data = await this.fsHandler.removeShare(message.shareId);
          this.notifyStorageChanged();
          return this.send({ t: 'res', id, ok: true, data });
        }
        case 'mkdir':
          return this.send({ t: 'res', id, ok: true, data: await this.ops().mkdir(message.root, message.path, message.name) });
        case 'rename':
          return this.send({ t: 'res', id, ok: true, data: await this.ops().rename(message.root, message.path, message.newName) });
        case 'delete':
          return this.send({ t: 'res', id, ok: true, data: await this.ops().remove(message.root, message.paths) });
        case 'copy':
          return this.send({ t: 'res', id, ok: true, data: await this.ops().copy(message.root, message.paths, message.destRoot, message.destPath) });
        case 'move':
          return this.send({ t: 'res', id, ok: true, data: await this.ops().move(message.root, message.paths, message.destRoot, message.destPath) });
        case 'stat':
          return this.send({ t: 'res', id, ok: true, data: await this.ops().stat(message.root, message.paths) });
        case 'uploadStart':
          return this.send({ t: 'res', id, ok: true, data: await this.uploader().start(message) });
        case 'uploadChunk':
          return this.send({ t: 'res', id, ok: true, data: await this.uploader().chunk(message, data || Buffer.alloc(0)) });
        case 'uploadComplete':
          return this.send({ t: 'res', id, ok: true, data: await this.uploader().complete(message) });
        case 'uploadCancel':
          return this.send({ t: 'res', id, ok: true, data: await this.uploader().cancel(message) });
        default:
          return this.send({ t: 'res', id, ok: false, error: { code: 'BAD_REQUEST', message: 'This PCS agent doesn’t support that action. Update and restart it.' } });
      }
    } catch (error) {
      this.send({ t: 'res', id, ok: false, error: toRelayError(error) });
    }
  }

  /** Sends `res` (metadata), then the bytes as binary frames, then `end`. */
  private startStream(id: string, opened: { meta: unknown; stream: Readable }): void {
    const { meta, stream } = opened;
    const read: ActiveRead = { stream, serverPaused: false, socketPaused: false };
    this.reads.set(id, read);
    this.send({ t: 'res', id, ok: true, data: meta });

    const prefix = Buffer.from(id, 'ascii');
    stream.on('data', (chunk) => {
      if (!this.connected) return;
      this.ws!.send(Buffer.concat([prefix, chunk as Buffer]));
      if (this.ws!.bufferedAmount > SOCKET_HIGH_WATER) {
        read.socketPaused = true;
        this.applyFlow(read);
        this.watchDrain();
      }
    });
    stream.on('end', () => {
      if (this.reads.delete(id)) this.send({ t: 'end', id });
    });
    stream.on('error', (error) => {
      if (this.reads.delete(id)) this.send({ t: 'err', id, error: toRelayError(error) });
    });
  }

  private uploader(): Uploads {
    if (!this.uploads) throw new PathError('READ_ONLY', 'Uploads are not available on this computer');
    return this.uploads;
  }

  private ops(): FileOps {
    if (!this.fileOps) throw new PathError('READ_ONLY', 'File changes are not available on this computer');
    return this.fileOps;
  }

  private applyFlow(read: ActiveRead): void {
    if (read.serverPaused || read.socketPaused) read.stream.pause();
    else read.stream.resume();
  }

  /** Resume socket-paused reads once the send buffer drains. */
  private watchDrain(): void {
    if (this.drainTimer) return;
    this.drainTimer = setInterval(() => {
      if (!this.connected || this.ws!.bufferedAmount < SOCKET_LOW_WATER) {
        clearInterval(this.drainTimer);
        this.drainTimer = undefined;
        for (const read of this.reads.values()) {
          if (read.socketPaused) {
            read.socketPaused = false;
            this.applyFlow(read);
          }
        }
      }
    }, DRAIN_POLL_MS);
  }

  private abortAllReads(): void {
    for (const read of this.reads.values()) read.stream.destroy();
    this.reads.clear();
    for (const pending of this.chunkRequests.values()) clearTimeout(pending.timer);
    this.chunkRequests.clear();
  }

  private send(message: AgentMessage): void {
    if (this.connected) this.ws!.send(JSON.stringify(message));
  }
}

function toRelayError(error: unknown): RelayError {
  if (error instanceof PathError) {
    return { code: error.code, message: error.message };
  }
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === 'ENOENT') return { code: 'NOT_FOUND', message: 'File or folder not found' };
  if (code === 'EACCES' || code === 'EPERM') return { code: 'FORBIDDEN_PATH', message: 'Permission denied on this computer' };
  if (code === 'ENOTDIR') return { code: 'NOT_A_DIRECTORY', message: 'Not a folder' };
  if (code === 'EISDIR') return { code: 'NOT_A_FILE', message: 'Not a file' };
  if (code === 'EROFS') return { code: 'READ_ONLY', message: 'This disk is read-only' };
  if (code === 'EEXIST') return { code: 'ALREADY_EXISTS', message: 'An item with this name already exists' };
  if (code === 'EBUSY') return { code: 'FORBIDDEN_PATH', message: 'The file is in use on this computer' };
  if (code === 'ENOTEMPTY') return { code: 'BAD_REQUEST', message: 'The folder is not empty' };
  // Don't leak local paths or stack traces to the network
  return { code: 'INTERNAL', message: 'The device could not complete the request' };
}
