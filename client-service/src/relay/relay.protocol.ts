/**
 * Relay wire protocol (backend ⇄ PC agent over one WebSocket).
 * Keep in sync with backend/src/modules/relay/relay.protocol.ts.
 *
 * Text frames carry JSON control messages. Binary frames carry file bytes
 * and start with the 36-byte ASCII request id, followed by the payload.
 *
 * Server → agent:  req | cancel | pause | resume
 * Agent → server:  res | end | err
 *
 * A `read` request is answered with `res` (metadata), then binary chunks,
 * then `end` — or `err` if the read fails part-way.
 */

export const RELAY_PATH = '/api/v1/relay';
export const REQUEST_ID_BYTES = 36; // crypto.randomUUID() length

export interface ByteRange {
  start?: number;
  end?: number; // inclusive
  suffix?: number; // last N bytes
}

export type RelayOperation =
  | { op: 'drives' }
  | { op: 'list'; root: string; path: string }
  | { op: 'read'; root: string; path: string; range?: ByteRange };

export type ServerMessage =
  | ({ t: 'req'; id: string } & RelayOperation)
  | { t: 'cancel'; id: string }
  | { t: 'pause'; id: string }
  | { t: 'resume'; id: string };

export type RelayErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN_PATH'
  | 'NOT_A_DIRECTORY'
  | 'NOT_A_FILE'
  | 'UNKNOWN_ROOT'
  | 'RANGE_NOT_SATISFIABLE'
  | 'BAD_REQUEST'
  | 'INTERNAL';

export interface RelayError {
  code: RelayErrorCode;
  message: string;
}

export type AgentMessage =
  | { t: 'res'; id: string; ok: true; data: unknown }
  | { t: 'res'; id: string; ok: false; error: RelayError }
  | { t: 'end'; id: string }
  | { t: 'err'; id: string; error: RelayError };

// Payloads

export interface DriveInfo {
  id: string; // opaque root id, used as `root` in list/read
  name: string;
  totalBytes: number;
  freeBytes: number;
}

export interface DirectoryEntry {
  name: string;
  type: 'file' | 'dir';
  size: number;
  modifiedAt: string; // ISO-8601
}

export interface ListResult {
  path: string;
  entries: DirectoryEntry[];
  truncated: boolean;
}

export interface ReadMeta {
  name: string;
  totalSize: number;
  start: number;
  end: number; // inclusive; end < start for an empty file
  modifiedAt: string;
}
