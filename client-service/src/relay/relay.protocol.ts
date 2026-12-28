/**
 * Relay wire protocol (backend ⇄ PC agent over one WebSocket).
 * Keep in sync with backend/src/modules/relay/relay.protocol.ts.
 *
 * Text frames carry JSON control messages. Binary frames carry file bytes
 * and start with the 36-byte ASCII request id, followed by the payload:
 * agent → server for reads; server → agent for upload chunks (an
 * `uploadChunk` request is followed by one binary frame with its id).
 *
 * Server → agent:  req | cancel | pause | resume
 * Agent → server:  res | end | err | event
 *
 * A `read` request is answered with `res` (metadata), then binary chunks,
 * then `end` — or `err` if the read fails part-way.
 *
 * `event` frames are unsolicited: the agent sends a 'storage' snapshot (disks
 * attached + shares) on connect, when a disk is attached/removed, and after
 * the shares change (agents announcing the 'volumes' capability).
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
/** Capability (not an operation): the agent detects disks and sends storage events. */
export const VOLUMES_CAPABILITY = 'volumes';

export interface ByteRange {
  start?: number;
  end?: number; // inclusive
  suffix?: number; // last N bytes
}

export type RelayOperation =
  | { op: 'drives' }
  | { op: 'list'; root: string; path: string }
  // Files and folders whose name contains every word of `query`, anywhere below `path`
  | { op: 'search'; root: string; path: string; query: string; limit?: number }
  | { op: 'read'; root: string; path: string; range?: ByteRange }
  // JPEG preview of a photo (answered like `read`: res meta, binary chunks, end)
  | { op: 'preview'; root: string; path: string; size: number }
  // Shared-folder management (owner only, enforced by the backend)
  | { op: 'detect' }
  | { op: 'localList'; path: string }
  // volumeKey registers an attached disk (path ignored); rootId is the id the backend chose for it
  | { op: 'addShare'; path: string; name?: string; volumeKey?: string; rootId?: string }
  | { op: 'removeShare'; shareId: string } // not `id`: that is the request id in the envelope
  // File operations (owner only; the agent refuses them when PCS_READ_ONLY=true)
  | { op: 'mkdir'; root: string; path: string; name: string }
  | { op: 'rename'; root: string; path: string; newName: string }
  | { op: 'delete'; root: string; paths: string[] }
  | { op: 'copy'; root: string; paths: string[]; destRoot: string; destPath: string }
  | { op: 'move'; root: string; paths: string[]; destRoot: string; destPath: string }
  | { op: 'stat'; root: string; paths: string[] }
  // Uploads (chunked, resumable; see client-service/src/relay/uploads.ts)
  | { op: 'uploadStart'; uploadId: string; root: string; path: string; name: string; size: number; chunkSize: number; replace?: boolean }
  | { op: 'uploadChunk'; uploadId: string; root: string; path: string; index: number }
  | { op: 'uploadComplete'; uploadId: string; root: string; path: string }
  | { op: 'uploadCancel'; uploadId: string; root: string; path: string };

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
  | { t: 'err'; id: string; error: RelayError }
  | StorageEvent;

/** Disks attached to the computer and everything it shares, pushed by the agent. */
export interface StorageEvent {
  t: 'event';
  event: 'storage';
  volumes: VolumeInfo[];
  shares: DriveInfo[];
}

// Payloads

export interface DriveInfo {
  id: string; // opaque root id, used as `root` in list/read
  name: string;
  totalBytes: number;
  freeBytes: number;
  path?: string; // location on the PC (shown to the owner; last known location when detached)
  source?: 'env' | 'ui'; // agent settings (fixed) or registered from the app
  kind?: 'volume' | 'folder'; // a whole disk or a folder
  status?: 'available' | 'detached'; // detached: registered disk not connected right now
  removable?: boolean;
  volumeKey?: string; // registered disk identity
  containingVolumeKey?: string; // registered disk this folder lives on
  nestedVolumeKeys?: string[]; // registered disks mounted inside this folder
  // Folders: what the folder itself holds (totalBytes/freeBytes are its disk's)
  usedBytes?: number;
  usedComplete?: boolean; // false: a very large folder, at least usedBytes
  sizePending?: boolean; // still being measured
}

/** A disk attached to the computer right now. */
export interface VolumeInfo {
  key: string; // identity that survives letter/mount changes
  name: string;
  path: string;
  totalBytes: number;
  freeBytes: number;
  removable: boolean;
  isSystem: boolean;
  registrable: boolean; // false: no stable identity, or two disks claim the same one
  state: 'ok' | 'no-identity' | 'ambiguous';
  shareId?: string; // the share for this disk, if it is shared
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
  volumeKey?: string; // drives: disk identity
  removable?: boolean;
  registrable?: boolean;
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

/** One search hit; path is relative to the share root, with "/" separators. */
export interface SearchHit extends DirectoryEntry {
  path: string;
}

export interface SearchResult {
  results: SearchHit[];
  truncated: boolean; // stopped at the result limit, the folder limit, or the time limit
}

export interface ReadMeta {
  name: string;
  totalSize: number;
  start: number;
  end: number; // inclusive; end < start for an empty file
  modifiedAt: string;
}

/** Chunks of an upload the agent has (sorted indexes) and their total size. */
export interface UploadState {
  received: number[];
  receivedBytes: number;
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
