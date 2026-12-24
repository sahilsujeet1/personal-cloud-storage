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

/**
 * Sent by the agent on connect: comma-separated operations it supports, so the
 * backend can answer "agent out of date" instead of failing when an old agent
 * is asked for something new. Agents without it support only LEGACY_OPERATIONS.
 */
export const CAPABILITIES_HEADER = 'x-pcs-agent-capabilities';
export const LEGACY_OPERATIONS = ['drives', 'list', 'read'];

export interface ByteRange {
  start?: number;
  end?: number; // inclusive
  suffix?: number; // last N bytes
}

export type RelayOperation =
  | { op: 'drives' }
  | { op: 'list'; root: string; path: string }
  | { op: 'read'; root: string; path: string; range?: ByteRange }
  // Shared-folder management (owner only, enforced by the backend)
  | { op: 'detect' }
  | { op: 'localList'; path: string }
  | { op: 'addShare'; path: string; name?: string }
  | { op: 'removeShare'; shareId: string } // not `id`: that is the request id in the envelope
  // File operations (owner only; the agent refuses them when PCS_READ_ONLY=true)
  | { op: 'mkdir'; root: string; path: string; name: string }
  | { op: 'rename'; root: string; path: string; newName: string }
  | { op: 'delete'; root: string; paths: string[] }
  | { op: 'copy'; root: string; paths: string[]; destRoot: string; destPath: string }
  | { op: 'move'; root: string; paths: string[]; destRoot: string; destPath: string }
  | { op: 'stat'; root: string; paths: string[] };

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
  | 'ALREADY_EXISTS'
  | 'INVALID_NAME'
  | 'READ_ONLY'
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
  path?: string; // location on the PC (shown to the owner)
  source?: 'env' | 'ui'; // agent settings (fixed) or registered from the app
}

/** A drive or common folder found on the PC, offered for sharing. */
export interface DetectedLocation {
  path: string;
  name: string;
  kind: 'drive' | 'folder';
  isSystem: boolean;
  shared: boolean;
  totalBytes: number;
  freeBytes: number;
}

/** Sub-folders of a folder on the PC, for the app's folder picker. */
export interface LocalFolderListing {
  path: string; // '' = starting points (drives + home)
  parent: string | null; // null at the starting points; '' = back to starting points
  folders: { name: string; path: string }[];
  truncated: boolean;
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

/** Properties of selected items (folders measured recursively, bounded). */
export interface ItemProperties {
  name: string;
  type: 'file' | 'dir';
  size: number;
  modifiedAt: string;
  createdAt: string;
}

export interface PropertiesResult {
  files: number;
  folders: number;
  totalBytes: number;
  truncated: boolean; // stopped early on very large folders
  items: ItemProperties[];
}
