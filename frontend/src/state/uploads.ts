/**
 * Upload manager — app-wide, survives navigation.
 *
 * Each file is sent in chunks (size chosen by the server), several chunks at a
 * time and a couple of files at a time, with retries on network hiccups.
 * Pause stops sending (the computer keeps what it has); resume asks the server
 * which chunks are missing and sends only those; cancel throws the upload away.
 * After a reload, interrupted uploads can be resumed by choosing the same file.
 *
 * Chunks are Blob slices on web, base64 text read with expo-file-system on phones.
 */

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { errorCode, errorMessage } from '../services/api';
import { ChunkBody, uploadService, UploadSummary } from '../services/upload.service';

export type UploadSource = { kind: 'blob'; blob: Blob } | { kind: 'uri'; uri: string };

export interface PickedFile {
  name: string;
  size: number;
  source: UploadSource;
  relativeDir?: string; // folder uploads: sub-folder inside the chosen folder ("" = top)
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
  finalName?: string;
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

const MAX_FILES = 2;
const PARALLEL_CHUNKS = 3;
const RETRIES = 4;
const NOT_RETRYABLE = new Set([400, 401, 403, 404, 409, 413]);

let counter = 0;
const entries = new Map<string, Entry>();
const listeners = new Set<(items: UploadItem[]) => void>();
const completedListeners = new Set<(item: UploadItem) => void>();
let notifyTimer: ReturnType<typeof setTimeout> | undefined;

const snapshot = () => [...entries.values()].map((e) => ({ ...e.item }));

function notify(immediate = false): void {
  if (immediate) {
    clearTimeout(notifyTimer);
    notifyTimer = undefined;
    const items = snapshot();
    listeners.forEach((l) => l(items));
    return;
  }
  // Progress updates are frequent: coalesce to ~10 per second
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = undefined;
    const items = snapshot();
    listeners.forEach((l) => l(items));
  }, 100);
}

function setStatus(entry: Entry, status: UploadStatus, extra: Partial<UploadItem> = {}): void {
  Object.assign(entry.item, { status, ...extra });
  if (status !== 'uploading') entry.item.speed = 0;
  notify(true);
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

async function readChunk(source: UploadSource, start: number, end: number): Promise<ChunkBody> {
  if (source.kind === 'blob') return { kind: 'binary', data: source.blob.slice(start, end) };
  const data = await FileSystem.readAsStringAsync(source.uri, {
    encoding: FileSystem.EncodingType.Base64,
    position: start,
    length: end - start,
  });
  return { kind: 'base64', data };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isAbort = (err: any) => err?.name === 'CanceledError' || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED';

async function sendChunk(entry: Entry, index: number): Promise<void> {
  const { item } = entry;
  const start = index * entry.chunkSize;
  const end = Math.min(item.size, start + entry.chunkSize);
  for (let attempt = 0; ; attempt++) {
    if (item.status !== 'uploading') throw new Error('stopped');
    const controller = new AbortController();
    entry.controllers.add(controller);
    try {
      const body = await readChunk(entry.source, start, end);
      const scale = body.kind === 'base64' ? (end - start) / Math.max(1, body.data.length) : 1; // progress is in sent body bytes
      await uploadService.sendChunk(item.deviceId, item.uploadId!, index, body, {
        signal: controller.signal,
        onProgress: (loaded) => {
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
      if (isAbort(err) || item.status !== 'uploading') throw new Error('stopped');
      const status = err?.response?.status;
      if (NOT_RETRYABLE.has(status) || attempt >= RETRIES) throw err;
      await sleep(1000 * 2 ** attempt); // network hiccup or computer busy: try again
    } finally {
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
      : await uploadService.start(item.deviceId, item.root, item.path, item.name, item.size);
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
    await Promise.all(Array.from({ length: Math.min(PARALLEL_CHUNKS, Math.max(1, entry.missing.length)) }, worker));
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
        : errorMessage(err, 'Upload failed');
    setStatus(entry, 'failed', { error: message });
    stopTransfers(entry);
    entry.item.sent = entry.confirmed;
    if (item.uploadId) uploadService.pause(item.uploadId, message).catch(() => {});
  } finally {
    pump();
  }
}

/** Starts queued uploads while fewer than MAX_FILES are running. */
function pump(): void {
  const running = [...entries.values()].filter((e) => e.item.status === 'uploading' || e.item.status === 'completing').length;
  let free = MAX_FILES - running;
  for (const entry of entries.values()) {
    if (free <= 0) break;
    if (entry.item.status === 'queued') {
      free--;
      void run(entry);
    }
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
        item: { ...destination, key, name: file.name, size: file.size, sent: 0, status: 'queued', speed: 0, addedAt: Date.now() },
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
  entries.clear();
  listeners.clear();
  completedListeners.clear();
  clearTimeout(notifyTimer);
  notifyTimer = undefined;
}

// Phones lose uploads when the app is closed; web shows the browser's "leave page?" prompt
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (event) => {
    if ([...entries.values()].some((e) => ['queued', 'uploading', 'completing'].includes(e.item.status))) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}
