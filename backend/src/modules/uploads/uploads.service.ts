/**
 * Uploads Service — chunked, resumable uploads from the app to a folder on a PC.
 *
 * Flow: create (agent prepares a temp file) → chunks (any order, several at
 * once; each forwarded to the agent as a binary frame) → complete (agent
 * checks every byte and names the file) — or pause / resume / cancel.
 * The agent remembers received chunks, so resume asks it what is missing.
 * Rows double as the upload history.
 *
 * Every request re-checks the computer (owner, device password) and the
 * storage passwords covering the destination, like other file operations.
 */

import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { DeviceService } from '../devices/device.service';
import { StorageDeviceService, StorageHeaders } from '../devices/storage-device.service';
import { validateLocation } from '../devices/remote-fs.controller';
import { RelayRegistry } from '../relay/relay.registry';
import { UploadState } from '../relay/relay.protocol';

const MiB = 1024 * 1024;
export const UPLOAD_CHUNK_BYTES = 4 * MiB; // small files (and the smallest chunk size)
/** Largest chunk the server accepts (and asks for, from agents announcing BIG_CHUNKS_CAPABILITY). */
export const MAX_UPLOAD_CHUNK_BYTES = 16 * MiB;
/** Agents that take chunks up to 16 MiB announce this; older ones take at most 8 MiB. */
export const BIG_CHUNKS_CAPABILITY = 'upload-chunks-16m';
const OLD_AGENT_MAX_CHUNK = 8 * MiB;

/**
 * Chunk size for a file: bigger files get bigger chunks, so fewer requests (each costs a round
 * trip through the tunnel) — up to 64 MiB: 4 MiB, up to 1 GiB: 8 MiB, larger: 16 MiB. Chunks stay
 * far below Cloudflare's 100 MB request limit, and a failed chunk resends at most 16 MiB.
 */
export function chunkSizeFor(size: number, capabilities?: ReadonlySet<string>): number {
  const wanted = size <= 64 * MiB ? 4 * MiB : size <= 1024 * MiB ? 8 * MiB : MAX_UPLOAD_CHUNK_BYTES;
  return Math.min(wanted, capabilities?.has(BIG_CHUNKS_CAPABILITY) ? MAX_UPLOAD_CHUNK_BYTES : OLD_AGENT_MAX_CHUNK);
}
const MAX_FILE_BYTES = 10 * 1024 ** 4; // 10 TiB
const AGENT_TIMEOUT_MS = 60_000;
const HISTORY_LIMIT = 200;

export type UploadStatus = 'active' | 'paused' | 'completed' | 'cancelled';

export interface UploadSummary {
  id: string;
  deviceId: string;
  deviceName: string;
  root: string;
  path: string;
  name: string;
  size: number;
  chunkSize: number;
  receivedBytes: number;
  status: UploadStatus;
  finalName: string | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export interface UploadSession {
  upload: UploadSummary;
  chunkSize: number;
  received: number[]; // chunk indexes the PC already has
}

export interface CreateUploadInput {
  root?: string;
  path?: string;
  name?: string;
  size?: number;
  /** Overwrite a file with the same name (otherwise the upload is saved as "name (1)") */
  replace?: boolean;
}

export class UploadError extends Error {
  constructor(public readonly code: string, message: string, public readonly status: 400 | 404 | 409 = 400) {
    super(message);
    this.name = 'UploadError';
  }
}

interface UploadRow {
  id: string;
  user_id: string;
  device_id: string;
  device_name?: string;
  root: string;
  path: string;
  name: string;
  size: string | number;
  chunk_size: number;
  received_bytes: string | number;
  status: UploadStatus;
  final_name: string | null;
  error: string | null;
  created_at: Date;
  updated_at: Date;
  completed_at: Date | null;
}

function toSummary(row: UploadRow): UploadSummary {
  return {
    id: row.id,
    deviceId: row.device_id,
    deviceName: row.device_name || '',
    root: row.root,
    path: row.path,
    name: row.name,
    size: Number(row.size),
    chunkSize: row.chunk_size,
    receivedBytes: Number(row.received_bytes),
    status: row.status,
    finalName: row.final_name,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

const target = (row: UploadRow) => ({ uploadId: row.id, root: row.root, path: row.path });

@Injectable()
export class UploadsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly devices: DeviceService,
    private readonly storage: StorageDeviceService,
    private readonly relay: RelayRegistry
  ) {}

  async create(userId: string, deviceId: string, input: CreateUploadInput, headers: StorageHeaders): Promise<UploadSession> {
    const root = input?.root;
    const path = input?.path ?? '';
    validateLocation(root, path);
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 255) throw new UploadError('INVALID_NAME', 'Invalid file name');
    const size = input?.size;
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES) {
      throw new UploadError('BAD_REQUEST', 'Invalid file size');
    }

    await this.assertAccess(userId, deviceId, root as string, headers);
    const connection = this.relay.get(deviceId);
    const chunkSize = chunkSizeFor(size, connection.capabilities);

    const row = await this.db.queryOne<UploadRow>(
      `INSERT INTO uploads (user_id, device_id, root, path, name, size, chunk_size)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [userId, deviceId, root, path, name, size, chunkSize]
    );
    try {
      const state = await connection.request<UploadState>(
        { op: 'uploadStart', ...target(row!), name, size, chunkSize, replace: input.replace === true },
        AGENT_TIMEOUT_MS
      );
      return { upload: await this.summary(row!.id), chunkSize, received: state.received };
    } catch (error) {
      await this.db.query('DELETE FROM uploads WHERE id = $1', [row!.id]); // never started: no history entry
      throw error;
    }
  }

  async chunk(userId: string, uploadId: string, index: number, data: Buffer, headers: StorageHeaders): Promise<{ receivedBytes: number }> {
    const row = await this.owned(userId, uploadId);
    if (row.status !== 'active') {
      throw new UploadError(row.status === 'paused' ? 'UPLOAD_PAUSED' : 'UPLOAD_FINISHED', `This upload is ${row.status}`, 409);
    }
    if (!Number.isInteger(index) || index < 0) throw new UploadError('BAD_REQUEST', 'Invalid chunk');
    await this.assertAccess(userId, row.device_id, row.root, headers);

    const state = await this.relay
      .get(row.device_id)
      .requestWithData<UploadState>({ op: 'uploadChunk', ...target(row), index }, data, AGENT_TIMEOUT_MS);
    await this.db.query('UPDATE uploads SET received_bytes = $2, error = NULL, updated_at = NOW() WHERE id = $1', [row.id, state.receivedBytes]);
    return { receivedBytes: state.receivedBytes };
  }

  /** Continue a paused (or interrupted) upload: which chunks does the PC still need? */
  async resume(userId: string, uploadId: string, headers: StorageHeaders): Promise<UploadSession> {
    const row = await this.owned(userId, uploadId);
    if (row.status === 'completed' || row.status === 'cancelled') throw new UploadError('UPLOAD_FINISHED', `This upload is ${row.status}`, 409);
    await this.assertAccess(userId, row.device_id, row.root, headers);
    const state = await this.relay.get(row.device_id).request<UploadState>(
      { op: 'uploadStart', ...target(row), name: row.name, size: Number(row.size), chunkSize: row.chunk_size },
      AGENT_TIMEOUT_MS
    );
    await this.db.query(
      `UPDATE uploads SET status = 'active', received_bytes = $2, error = NULL, updated_at = NOW() WHERE id = $1`,
      [row.id, state.receivedBytes]
    );
    return { upload: await this.summary(row.id), chunkSize: row.chunk_size, received: state.received };
  }

  async pause(userId: string, uploadId: string, error?: string): Promise<UploadSummary> {
    const row = await this.owned(userId, uploadId);
    if (row.status === 'active' || row.status === 'paused') {
      await this.db.query(`UPDATE uploads SET status = 'paused', error = $2, updated_at = NOW() WHERE id = $1`, [
        row.id,
        typeof error === 'string' ? error.slice(0, 500) : null,
      ]);
    }
    return this.summary(row.id);
  }

  async complete(userId: string, uploadId: string, headers: StorageHeaders): Promise<UploadSummary> {
    const row = await this.owned(userId, uploadId);
    if (row.status === 'completed') return this.summary(row.id);
    if (row.status === 'cancelled') throw new UploadError('UPLOAD_FINISHED', 'This upload was cancelled', 409);
    await this.assertAccess(userId, row.device_id, row.root, headers);
    const result = await this.relay.get(row.device_id).request<{ name: string }>({ op: 'uploadComplete', ...target(row) }, AGENT_TIMEOUT_MS);
    await this.db.query(
      `UPDATE uploads SET status = 'completed', final_name = $2, received_bytes = size, error = NULL,
         completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [row.id, result.name]
    );
    return this.summary(row.id);
  }

  /** Stops the upload and removes what reached the PC (if it is online). */
  async cancel(userId: string, uploadId: string): Promise<UploadSummary> {
    const row = await this.owned(userId, uploadId);
    if (row.status === 'completed') throw new UploadError('UPLOAD_FINISHED', 'This upload already finished', 409);
    const connection = this.relay.find(row.device_id);
    if (connection) {
      await connection.request({ op: 'uploadCancel', ...target(row) }, AGENT_TIMEOUT_MS).catch(() => undefined);
    }
    await this.db.query(`UPDATE uploads SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [row.id]);
    return this.summary(row.id);
  }

  async list(userId: string): Promise<UploadSummary[]> {
    const rows = await this.db.query<UploadRow>(
      `SELECT u.*, d.device_name FROM uploads u JOIN devices d ON d.id = u.device_id
       WHERE u.user_id = $1 ORDER BY u.created_at DESC LIMIT ${HISTORY_LIMIT}`,
      [userId]
    );
    return rows.map(toSummary);
  }

  /** Removes finished uploads (completed / cancelled) from the history. */
  async clearFinished(userId: string): Promise<{ removed: number }> {
    const rows = await this.db.query<{ id: string }>(
      `DELETE FROM uploads WHERE user_id = $1 AND status IN ('completed', 'cancelled') RETURNING id`,
      [userId]
    );
    return { removed: rows.length };
  }

  private async assertAccess(userId: string, deviceId: string, root: string, headers: StorageHeaders): Promise<void> {
    await this.devices.assertCanAccess(userId, deviceId, headers.device);
    await this.storage.assertRootAccess(userId, deviceId, [root], headers.storage);
  }

  private async owned(userId: string, uploadId: string): Promise<UploadRow> {
    if (typeof uploadId !== 'string' || !/^[0-9a-f-]{36}$/i.test(uploadId)) throw new UploadError('UPLOAD_NOT_FOUND', 'Upload not found', 404);
    const row = await this.db.queryOne<UploadRow>('SELECT * FROM uploads WHERE id = $1', [uploadId]);
    if (!row || row.user_id !== userId) throw new UploadError('UPLOAD_NOT_FOUND', 'Upload not found', 404);
    return row;
  }

  private async summary(uploadId: string): Promise<UploadSummary> {
    const row = await this.db.queryOne<UploadRow>(
      'SELECT u.*, d.device_name FROM uploads u JOIN devices d ON d.id = u.device_id WHERE u.id = $1',
      [uploadId]
    );
    return toSummary(row!);
  }
}
