/**
 * Upload manager — app-wide, survives navigation.
 *
 * Each file is sent in chunks (size chosen by the server from the file size: bigger
 * chunks for bigger files), about 24 MiB of chunks in flight per file, and 2 files at
 * a time (4 when they are small, e.g. photos). An upload runs to the end by itself:
 * network drops are retried, and a chunk that stops making progress (a request
 * that hangs without failing — phones locking the screen, flaky Wi-Fi) is
 * cancelled and sent again. It stops only on a real error (e.g. storage locked,
 * disk full), shown on the item. While uploading, the screen is kept awake
 * where the browser allows it.
 * Pause stops sending (the computer keeps what it has); resume asks the server
 * which chunks are missing and sends only those; cancel throws the upload away.
 * After a reload, interrupted uploads can be resumed by choosing the same file.
 *
 * Chunks are Blob slices on web and binary reads with expo-file-system on phones.
 */

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { File, FileHandle } from 'expo-file-system';
import { errorCode, errorMessage } from '../services/api';
import { ChunkBody, uploadService, UploadSummary } from '../services/upload.service';

export type UploadSource = { kind: 'blob'; blob: Blob } | { kind: 'uri'; uri: string };

export interface PickedFile {
  name: string;
  size: number;
  source: UploadSource;
  relativeDir?: string; // folder uploads: sub-folder inside the chosen folder ("" = top)
  replace?: boolean; // overwrite a file with the same name (chosen when names clashed)
}

export interface UploadDestination {
  deviceId: string;
  deviceName: string;
  root: string;
  path: string;
  label: string; // shown to the user, e.g. "Backup › Photos"
}

export type UploadStatus = 'queued' | 'uploading' | 'paused' | 'completing' | 'completed' | 'failed' | 'cancelled';

export interface UploadItem extends UploadDestination {
  key: string;
  uploadId?: string;
  name: string;
  size: number;
  sent: number; // bytes the computer has (plus chunks in flight)
  status: UploadStatus;
  speed: number; // bytes per second (recent)
  error?: string;
  needsFile?: boolean; // the file became unreadable: choose it again to continue
  finalName?: string;
  replace?: boolean;
  addedAt: number;
}

interface Entry {
  item: UploadItem;
  source: UploadSource;
  chunkSize: number;
  missing: number[];
  confirmed: number; // bytes acknowledged by the server
  inFlight: Map<number, number>; // chunk index → bytes sent so far
  controllers: Set<AbortController>;
  samples: { t: number; bytes: number }[];
}

// Files at a time: 2, or up to 4 while every running/next file is small (photos): their
// start/complete round trips then overlap instead of leaving the connection idle
const MAX_FILES = 2;
const MAX_SMALL_FILES = 4;
export const SMALL_FILE_BYTES = 8 * 1024 * 1024;
// Chunks in flight per file: about 24 MiB, so the link stays busy while each chunk is
// acknowledged (4 MiB chunks → 6, 8 MiB → 3, 16 MiB → 2). The server picks the chunk size
// from the file size (bigger chunks for bigger files: fewer requests).
const IN_FLIGHT_BYTES = 24 * 1024 * 1024;
export const parallelChunks = (chunkSize: number) => Math.max(2, Math.min(6, Math.round(IN_FLIGHT_BYTES / chunkSize)));
const NOT_RETRYABLE = new Set([400, 401, 403, 404, 409, 413]);

/** Timings (adjustable for tests). */
export const uploadTiming = {
  retries: 10, // network drops / stalls per chunk before the upload fails (≈ 2 min of outage)
  backoffMs: 1000, // first wait, doubling…
  maxBackoffMs: 15_000, // …up to this
  stallMs: 30_000, // no upload progress for this long while sending → resend
  replyMs: 90_000, // chunk fully sent but no reply for this long → resend (the server waits up to 60 s for the computer)
  watchdogMs: 2_000,
};

/** A chunk request in flight, watched for stalls. */
interface Transfer {
  lastActivity: number;
  bodySent: boolean;
  stall: () => void;
}
const transfers = new Set<Transfer>();
let watchdog: ReturnType<typeof setInterval> | undefined;

function watch(transfer: Transfer): () => void {
  transfers.add(transfer);
  if (!watchdog) {
    watchdog = setInterval(() => {
      const now = Date.now();
      for (const t of transfers) {
        if (now - t.lastActivity > (t.bodySent ? uploadTiming.replyMs : uploadTiming.stallMs)) t.stall();
      }
    }, uploadTiming.watchdogMs);
  }
  return () => {
    transfers.delete(transfer);
    if (transfers.size === 0) {
      clearInterval(watchdog);
      watchdog = undefined;
    }
  };
}

/** Back on the page / back online: resend chunks that went quiet instead of waiting for the watchdog. */
function kickIdleTransfers(): void {
  const now = Date.now();
  for (const t of transfers) if (now - t.lastActivity > 5_000) t.stall();
}

let counter = 0;
const entries = new Map<string, Entry>();
const listeners = new Set<(items: UploadItem[]) => void>();
const completedListeners = new Set<(item: UploadItem) => void>();
let notifyTimer: ReturnType<typeof setTimeout> | undefined;
const PROGRESS_UPDATE_MS = Platform.OS === 'web' ? 100 : 300;

const snapshot = () => [...entries.values()].map((e) => ({ ...e.item }));

function notify(immediate = false): void {
  if (immediate) {
    clearTimeout(notifyTimer);
    notifyTimer = undefined;
    const items = snapshot();
    listeners.forEach((l) => l(items));
    return;
  }
  // Progress updates are frequent: coalesce them. Phones: ~3 per second — each update copies every
  // item and re-renders the panel on the JS thread, which also has to prepare the next chunks
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = undefined;
    const items = snapshot();
    listeners.forEach((l) => l(items));
  }, PROGRESS_UPDATE_MS);
}

function setStatus(entry: Entry, status: UploadStatus, extra: Partial<UploadItem> = {}): void {
  Object.assign(entry.item, { status, ...extra });
  if (status !== 'uploading') entry.item.speed = 0;
  notify(true);
  updateWakeLock();
}

function updateProgress(entry: Entry): void {
  let inFlight = 0;
  entry.inFlight.forEach((bytes) => (inFlight += bytes));
  entry.item.sent = Math.min(entry.item.size, entry.confirmed + inFlight);
  const now = Date.now();
  entry.samples.push({ t: now, bytes: entry.item.sent });
  while (entry.samples.length > 2 && now - entry.samples[0].t > 5000) entry.samples.shift();
  const first = entry.samples[0];
  const seconds = (now - first.t) / 1000;
  entry.item.speed = seconds > 0.5 ? Math.max(0, (entry.item.sent - first.bytes) / seconds) : entry.item.speed;
  notify();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The file can't be read any more (e.g. iOS released the picked photo/video). Not retried by sending. */
class FileUnreadableError extends Error {
  constructor() {
    super('This file can no longer be read on this device (the browser released it). Choose it again under Uploads to resume.');
  }
}

/**
 * Reads one chunk. In browsers the slice is read into memory and its size checked
 * before sending: iOS hands the page a temporary copy of picked photos/videos that
 * can become unreadable (or read short) later; sending such a slice would fail on
 * the server as a wrong-size chunk.
 */
async function readChunk(source: UploadSource, start: number, end: number): Promise<ChunkBody> {
  if (source.kind === 'blob') {
    for (let attempt = 0; ; attempt++) {
      try {
        const slice = source.blob.slice(start, end);
        const data = typeof (slice as any).arrayBuffer === 'function' ? await (slice as any).arrayBuffer() : null;
        if (!data) return { kind: 'binary', data: slice }; // very old browsers: send the slice as is
        if (data.byteLength === end - start) return { kind: 'binary', data };
      } catch {
        // NotReadableError and friends: try again shortly
      }
      if (attempt >= 2) throw new FileUnreadableError();
      await sleep(500 * (attempt + 1));
    }
  }
  // Phones: the bytes as they are. React Native sends an ArrayBuffer body as binary on the
  // wire (base64 text would be a third larger: 1 GiB → 1.33 GiB over mobile data)
  let handle: FileHandle | null = null;
  try {
    handle = new File(source.uri).open();
    handle.offset = start;
    const bytes = await handle.readBytes(end - start);
    if (bytes.byteLength === end - start) {
      const exact = bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.byteLength;
      return { kind: 'binary', data: exact ? bytes.buffer : bytes.slice().buffer };
    }
  } catch {
    // A file the new file API can't open (e.g. some content:// URIs): read it as base64 below
  } finally {
    handle?.close();
  }
  const data = await FileSystem.readAsStringAsync(source.uri, {
    encoding: FileSystem.EncodingType.Base64,
    position: start,
    length: end - start,
  });
  return { kind: 'base64', data };
}

const isAbort = (err: any) => err?.name === 'CanceledError' || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED';

class StalledError extends Error {
  constructor() {
    super('The connection stopped sending');
  }
}

async function sendChunk(entry: Entry, index: number): Promise<void> {
  const { item } = entry;
  const start = index * entry.chunkSize;
  const end = Math.min(item.size, start + entry.chunkSize);
  for (let attempt = 0; ; attempt++) {
    if (item.status !== 'uploading') throw new Error('stopped');
    const controller = new AbortController();
    entry.controllers.add(controller);
    let stalled = false;
    const transfer: Transfer = {
      lastActivity: Date.now(),
      bodySent: false,
      stall: () => {
        stalled = true;
        controller.abort();
      },
    };
    const unwatch = watch(transfer);
    try {
      const body = await readChunk(entry.source, start, end);
      const bodySize = body.kind === 'base64' ? body.data.length : end - start;
      const scale = (end - start) / Math.max(1, bodySize); // progress is in sent body bytes
      transfer.lastActivity = Date.now();
      await uploadService.sendChunk(item.deviceId, item.uploadId!, index, body, {
        signal: controller.signal,
        onProgress: (loaded) => {
          transfer.lastActivity = Date.now();
          if (loaded >= bodySize) transfer.bodySent = true;
          entry.inFlight.set(index, Math.min(end - start, loaded * scale));
          updateProgress(entry);
        },
      });
      entry.inFlight.delete(index);
      entry.confirmed += end - start;
      updateProgress(entry);
      return;
    } catch (err: any) {
      entry.inFlight.delete(index);
      updateProgress(entry);
      if (item.status !== 'uploading') throw new Error('stopped');
      if (isAbort(err) && !stalled) throw new Error('stopped'); // paused or cancelled
      if (err instanceof FileUnreadableError) throw err;
      const status = err?.response?.status;
      if (!stalled && NOT_RETRYABLE.has(status)) throw err; // a real error: show it
      if (attempt >= uploadTiming.retries) throw stalled ? new StalledError() : err;
      // Network drop, server busy, or a request that hung: wait a little and send it again
      await sleep(Math.min(uploadTiming.maxBackoffMs, uploadTiming.backoffMs * 2 ** attempt));
    } finally {
      unwatch();
      entry.controllers.delete(controller);
    }
  }
}

async function run(entry: Entry): Promise<void> {
  const { item } = entry;
  setStatus(entry, 'uploading', { error: undefined });
  try {
    const session = item.uploadId
      ? await uploadService.resume(item.deviceId, item.uploadId)
      : await uploadService.start(item.deviceId, item.root, item.path, item.name, item.size, !!item.replace);
    if (item.status !== 'uploading') {
      if (!item.uploadId) item.uploadId = session.upload.id;
      return;
    }
    item.uploadId = session.upload.id;
    entry.chunkSize = session.chunkSize;
    const have = new Set(session.received);
    const count = Math.ceil(item.size / session.chunkSize);
    entry.missing = Array.from({ length: count }, (_, i) => i).filter((i) => !have.has(i));
    entry.confirmed = session.upload.receivedBytes;
    entry.inFlight.clear();
    entry.samples = [];
    updateProgress(entry);

    const worker = async () => {
      while (entry.missing.length && item.status === 'uploading') {
        const index = entry.missing.shift()!;
        try {
          await sendChunk(entry, index);
        } catch (err) {
          entry.missing.unshift(index); // send it again on resume
          throw err;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallelChunks(entry.chunkSize), Math.max(1, entry.missing.length)) }, worker));
    if (item.status !== 'uploading') return;

    setStatus(entry, 'completing');
    const done = await uploadService.complete(item.deviceId, item.uploadId);
    setStatus(entry, 'completed', { finalName: done.finalName || item.name, sent: item.size });
    completedListeners.forEach((l) => l({ ...item }));
  } catch (err: any) {
    if (item.status === 'paused' || item.status === 'cancelled' || err?.message === 'stopped') return;
    const message =
      errorCode(err) === 'DEVICE_OFFLINE'
        ? `${item.deviceName} went offline. Resume when it is back.`
        : err instanceof StalledError || err instanceof FileUnreadableError
          ? err instanceof StalledError
            ? 'The connection keeps stopping. Check the network, then resume.'
            : err.message
          : errorMessage(err, 'Upload failed');
    setStatus(entry, 'failed', { error: message, needsFile: err instanceof FileUnreadableError });
    stopTransfers(entry);
    entry.item.sent = entry.confirmed;
    if (item.uploadId) uploadService.pause(item.uploadId, message).catch(() => {});
  } finally {
    pump();
  }
}

/** Starts queued uploads: up to MAX_FILES at a time, MAX_SMALL_FILES while they are all small. */
function pump(): void {
  const running = [...entries.values()].filter((e) => e.item.status === 'uploading' || e.item.status === 'completing');
  let allSmall = running.every((e) => e.item.size <= SMALL_FILE_BYTES);
  let count = running.length;
  for (const entry of entries.values()) {
    if (entry.item.status !== 'queued') continue;
    const small = entry.item.size <= SMALL_FILE_BYTES;
    if (count >= (allSmall && small ? MAX_SMALL_FILES : MAX_FILES)) break; // keep the queue order
    allSmall = allSmall && small;
    count++;
    void run(entry);
  }
}

// ---- keep the screen awake while uploading (web Wake Lock API) ----------------

let wakeLock: { release: () => Promise<void> } | null = null;
let wakeLockPending = false;

function hasActiveUploads(): boolean {
  return [...entries.values()].some((e) => ['queued', 'uploading', 'completing'].includes(e.item.status));
}

function updateWakeLock(): void {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;
  const api = (navigator as any).wakeLock;
  if (!api) return;
  const want = hasActiveUploads() && (typeof document === 'undefined' || document.visibilityState === 'visible');
  if (want && !wakeLock && !wakeLockPending) {
    wakeLockPending = true;
    api
      .request('screen')
      .then((lock: any) => {
        wakeLock = lock;
        lock.addEventListener?.('release', () => {
          if (wakeLock === lock) wakeLock = null;
        });
        if (!hasActiveUploads()) updateWakeLock();
      })
      .catch(() => {}) // not allowed (battery saver, iframe…): uploads still work
      .finally(() => {
        wakeLockPending = false;
      });
  } else if (!want && wakeLock) {
    const lock = wakeLock;
    wakeLock = null;
    lock.release().catch(() => {});
  }
}

function stopTransfers(entry: Entry): void {
  entry.controllers.forEach((c) => c.abort());
  entry.controllers.clear();
  entry.inFlight.clear();
}

export const uploadManager = {
  /** Queues files for one destination folder. */
  add(files: PickedFile[], destination: UploadDestination): void {
    for (const file of files) {
      const key = `u${Date.now()}-${counter++}`;
      entries.set(key, {
        item: { ...destination, key, name: file.name, size: file.size, sent: 0, status: 'queued', speed: 0, addedAt: Date.now(), ...(file.replace ? { replace: true } : {}) },
        source: file.source,
        chunkSize: 0,
        missing: [],
        confirmed: 0,
        inFlight: new Map(),
        controllers: new Set(),
        samples: [],
      });
    }
    notify(true);
    pump();
  },

  /** Continues an upload interrupted by a reload, with the same file chosen again. */
  resumeWithFile(summary: UploadSummary, file: PickedFile): string {
    if (file.size !== summary.size) throw new Error(`That isn't the same file (${summary.name}, ${summary.size} bytes)`);
    const existing = [...entries.values()].find((e) => e.item.uploadId === summary.id);
    if (existing) {
      existing.source = file.source;
      uploadManager.resume(existing.item.key);
      return existing.item.key;
    }
    const key = `u${Date.now()}-${counter++}`;
    entries.set(key, {
      item: {
        key,
        uploadId: summary.id,
        deviceId: summary.deviceId,
        deviceName: summary.deviceName,
        root: summary.root,
        path: summary.path,
        label: summary.path ? summary.path.split('/').join(' › ') : summary.deviceName,
        name: summary.name,
        size: summary.size,
        sent: summary.receivedBytes,
        status: 'queued',
        speed: 0,
        addedAt: Date.now(),
      },
      source: file.source,
      chunkSize: 0,
      missing: [],
      confirmed: summary.receivedBytes,
      inFlight: new Map(),
      controllers: new Set(),
      samples: [],
    });
    notify(true);
    pump();
    return key;
  },

  /** Continues a failed upload with the same file chosen again (e.g. after iOS released it). */
  replaceFile(key: string, file: PickedFile): void {
    const entry = entries.get(key);
    if (!entry) return;
    if (file.size !== entry.item.size) throw new Error(`That isn't the same file (${entry.item.name}, ${entry.item.size} bytes)`);
    entry.source = file.source;
    entry.item.needsFile = false;
    uploadManager.resume(key);
  },

  pause(key: string): void {
    const entry = entries.get(key);
    if (!entry || !['queued', 'uploading'].includes(entry.item.status)) return;
    setStatus(entry, 'paused');
    stopTransfers(entry);
    entry.item.sent = entry.confirmed;
    if (entry.item.uploadId) uploadService.pause(entry.item.uploadId).catch(() => {});
    pump();
  },

  resume(key: string): void {
    const entry = entries.get(key);
    if (!entry || !['paused', 'failed'].includes(entry.item.status)) return;
    setStatus(entry, 'queued', { error: undefined });
    pump();
  },

  cancel(key: string): void {
    const entry = entries.get(key);
    if (!entry || ['completed', 'cancelled'].includes(entry.item.status)) return;
    setStatus(entry, 'cancelled');
    stopTransfers(entry);
    if (entry.item.uploadId) uploadService.cancel(entry.item.uploadId).catch(() => {});
    pump();
  },

  /** Forgets finished uploads in this session's list (the server history keeps them). */
  clearFinished(): void {
    for (const [key, entry] of entries) {
      if (['completed', 'cancelled'].includes(entry.item.status)) entries.delete(key);
    }
    notify(true);
  },

  list(): UploadItem[] {
    return snapshot();
  },

  /** Called after each upload finishes (e.g. to refresh the folder it went to). */
  onCompleted(listener: (item: UploadItem) => void): () => void {
    completedListeners.add(listener);
    return () => {
      completedListeners.delete(listener);
    };
  },

  subscribe(listener: (items: UploadItem[]) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The current uploads, updated live. */
export function useUploads(): UploadItem[] {
  const [items, setItems] = useState<UploadItem[]>(snapshot);
  useEffect(() => {
    setItems(snapshot());
    return uploadManager.subscribe(setItems);
  }, []);
  return items;
}

/** Test helper. */
export function resetUploadsForTests(): void {
  entries.forEach(stopTransfers);
  transfers.clear();
  clearInterval(watchdog);
  watchdog = undefined;
  entries.clear();
  listeners.clear();
  completedListeners.clear();
  clearTimeout(notifyTimer);
  notifyTimer = undefined;
}

// Phones lose uploads when the app is closed; web shows the browser's "leave page?" prompt.
// Coming back to the page or back online resends chunks that went quiet.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('online', kickIdleTransfers);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') kickIdleTransfers();
      updateWakeLock();
    });
  }
  window.addEventListener('beforeunload', (event) => {
    if ([...entries.values()].some((e) => ['queued', 'uploading', 'completing'].includes(e.item.status))) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}
