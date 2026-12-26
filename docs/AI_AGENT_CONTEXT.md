# PCS: Context for AI Agents

**Last verified:** 2026-12-25 against running code (after the Expo SDK 58 upgrade): `npm run e2e:smoke` 18/18, real-browser UI check 29/29 (see §6), and all unit suites. Also used manually on the developer's Windows 11 machine.
**Read this first.** It overrides older docs in the repo root (`PHASE_*`, `SESSION_*`, `*_COMPLETE*`, `SECURITY_AUDIT_REPORT.md`, `PERFORMANCE_OPTIMIZATION_REPORT.md`, `DEPLOYMENT_GUIDE.md`, `HEALTH_CHECK.md`, `RUNNING_LOCALLY.md`, `START_HERE.txt`, …), the body of `.claude/CLAUDE.md`, and `.claude/SPECS.md` where they disagree. Those older files were written from mocked tests and claimed "100% complete / production ready", which was false.

---

## 0. Start here (session handoff)

### What this is
A personal cloud: a **PC agent** on Windows/macOS/Linux makes the drives and folders the owner chooses reachable through a **backend** relay (works behind NAT), from a **React Native app** (Expo SDK 58: web, plus iOS/Android from the same code — iPhone via Expo Go or a free Xcode build, see `docs/IOS_BUILD.md`).

### Branches and workflow (follow this)
- `master`: the old September state, untouched. `dev`: the integration branch; everything verified is merged here.
- Every feature gets its own branch from `dev` (`feature/<name>`), is verified, then merged with `git merge --no-ff feature/<name> -F <message file>` (`git merge` can't read `-F -` from stdin on this machine). Commit messages: a conventional prefix (`feat(...)`, `fix:`, `docs:`) plus a detailed body (what, why, verification). End commits with the attribution line from the system reminder (`Co-Authored-By: ...`).
- No git remote is configured; nothing is pushed.
- Before committing, check that no `.env`, `.local/pgdata`, `frontend/dist`, `frontend/ios` or `frontend/android` files are staged.
- Update this file and `CURRENT_PROJECT_STATUS.md` with every feature.

### The developer's environment (important constraints)
- Windows 11, Git Bash, Node 26 (nvm also has 18). **No admin rights, no Docker engine.** Wi-Fi network profile is "Public" (inbound firewall changes need IT).
- Local database: `npm run db` (embedded Postgres in `.local/pgdata`, port 5432, user `pcs_user` / `pcs_password`, db `pcs_dev`).
- The developer runs `npm run db`, `npm run dev:backend`, `npm run dev:frontend` (Expo web on 19006), and optionally `npm run agent`. Since the storage-devices feature the backend runs its own agent for the computer it is on (§2 "Server storage"), so on the developer's PC `npm run agent` is only needed to test pairing; running both shows the same PC twice (once as "(this server)"). **`ts-node` doesn't reload server code**: after pulling changes, the backend and agent must be restarted. Two safeguards exist since 2026-12-24: the backend applies pending migrations on startup, and an out-of-date agent produces a clear "restart the agent" error (§2 capabilities).
- `backend/.env`: `DATABASE_URL`, `JWT_SECRET`, `PORT=3001`, `CORS_ORIGIN` (includes `http://localhost:19006` and the LAN origin). Optional `LAN_URLS` (comma-separated) replaces the detected local addresses phones try first. `client-service/.env`: `PCS_SERVER_URL`, optional `SHARE_PATHS`.
- Python is available for scripted edits; prefer writing edit scripts to files (e.g. `C:/tmp/pcs-edits/*.py`), because long inline heredocs with quotes or backslashes often break in Git Bash.

### How to verify a change (do all that apply)
1. Type-check: `npx tsc --noEmit -p backend` / `-p client-service` / `-p frontend` (run inside each package).
2. Unit/integration tests: `npx jest` in `backend` (relay tests: `tests/integration/relay.spec.ts`), `client-service`, `frontend`.
3. Full system: `npm run e2e:smoke` (embedded Postgres + backend + agent; ~2–3 min; uses ports 54331/3901).
4. Real browser: `node C:/tmp/pcs-browser-check/check.mjs` (outside the repo; puppeteer-core in that folder; builds the web app with `expo export --platform web` (Metro → `frontend/dist`), serves it through `spa-server.mjs`, drives headless Chrome; screenshots in `C:/tmp/pcs-browser-check/shots`; ~7 min; ports 54344/3913/19039; sample media/PDF in `C:/tmp/pcs-browser-check/fixtures`). Use it for any UI change and add steps for new flows.
5. Don't use the developer's running servers (3001/19006/5432) for tests.

### Status in one line
Done: relay, auth, pairing, browsing/streaming, viewer (zoom, prev/next), layouts, shared folders from the app, multi-select file operations, share links with access control, design system, **storage devices** (disks registered from the app with hot-plug detection, stable identity, per-storage passwords; the server's own disks with no setup), **uploads** (chunked, parallel, resumable; pause/resume/cancel; progress panel + history; files, folders and drag & drop on web; gallery photos/videos on phones). **Next:** see §8 (phone backup sync, running the phone apps on real devices, deployment).

---

## 1. Product requirements

**Goal:** make storage attached to a user's own PC (Windows, macOS, Linux) reachable securely over the internet from a web or mobile app, without port forwarding or router changes.

| # | Requirement | Status |
|---|---|---|
| R1 | User accounts (sign up, log in, JWT sessions) | ✅ |
| R2 | Pair a PC to an account securely | ✅ 6-character device code |
| R3 | Works behind NAT/firewalls, no inbound ports on the PC | ✅ agent dials out over WebSocket |
| R4 | Detect drives attached to the PC (any OS) and let the owner choose what to share from the app | ✅ Manage shared folders screen; `SHARE_PATHS` works as fixed shares |
| R5 | Browse folders remotely | ✅ |
| R6 | Download / stream files, resumable (HTTP Range) | ✅ |
| R7 | Only the owner can access their device | ✅ |
| R8 | Optional device (computer) password | ✅ unlock token, 1 h |
| R9 | Revoke a device | ✅ delete → agent disconnected, token rejected |
| R10 | Open any file in the app; stream video/audio with seeking | ✅ web verified in real Chrome; native paths unit-tested, not yet run on a phone |
| R11 | Native (iOS/Android) file saving | ✅ implemented (download + share sheet); not yet run on a phone |
| R12 | New folder, rename, delete, copy, move, properties (multi-select) | ✅ delete is permanent (no recycle bin); `PCS_READ_ONLY=true` disables changes |
| R13 | Share links: invited emails (sign-in) or anyone with the link; download on/off; expiry; revoke; "shared with me"; email invites via SMTP | ✅ |
| R14 | Real-time change sync | ❌ legacy code exists, unused |
| R15 | Scale to many backend instances | ❌ single instance (in-memory state) |
| R16 | Viewer previous/next (buttons, swipe, keys) and zoom (pinch, double-tap, wheel, buttons) | ✅ |
| R17 | Clean, consistent UI on web/Android/iOS | ✅ design system |
| R18 | File layouts List / Icons / Thumbnails, app-wide | ✅ |
| R19 | Register drives/folders from the UI (detected drives + folder picker), persisted on the PC | ✅ |
| R20 | **Storage devices** (internal/external disks) registered from the UI and linked to the account, hot-plug detection, register from Add Device, optional per-drive password; `SHARE_PATHS` paths also listed; the disks of the computer running the server are listed **without any computer setup** | ✅ (§2 "Storage devices") |
| R21 | **Uploads** like Google Drive: files and folders to the current path, fast (chunked, parallel), pause/resume/cancel, progress view + history, gallery photos/videos on phones | ✅ (§2 "Uploads"; phone pickers implemented, not yet run on a phone) |
| R22 | Phone backup sync like Google Photos | 🔜 later (after R21) |

**Security requirements (enforced):** HTTPS/WSS in production; typed JWTs; owner check on every device/file call; the agent confines paths to shared roots (symlink/junction-safe); nothing is shared until the owner chooses it (sharing the system drive asks for confirmation); user files are served with `nosniff` (and a CSP sandbox for scriptable types); agent errors never include local absolute paths; rate limits on auth, pairing, unlock and sharing endpoints; share links are unguessable (24 random bytes) and re-checked on every request.

---

## 2. Architecture

```
 App (Expo: web/iOS/Android)                       PC agent (client-service, Node)
        │  HTTPS  REST /api/v1/...                          │  outbound WSS /api/v1/relay
        ▼                                                   ▼
 ┌─────────────────────────── Backend (NestJS, one port, default 3001) ──────────────────────────┐
 │ AuthModule  DeviceModule (devices, pairing, RemoteFsController, FileStreamController)         │
 │ RelayModule (gateway, registry, AgentConnection)   SharingModule (shares, links, mail)        │
 │ DatabaseModule (pg Pool) ── Postgres: users, devices, file_shares(+items, recipients)         │
 └────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Request flow for a file download / stream
1. The app calls `POST /devices/:id/files/link` (or `/files/links` for batches) and gets a signed URL, or `GET /devices/:id/files/content` with a Bearer token.
2. `DeviceService.assertCanAccess` (owner + unlock) → `RelayRegistry.get(id).openRead()`.
3. `AgentConnection` sends `{t:'req', op:'read', ...}`; the agent replies `res` (metadata), binary frames, `end`.
4. The backend pipes bytes to the HTTP response with Range support. Flow control: `pause`/`resume` when the HTTP client is slow; the agent also pauses on its own socket buffer; a client disconnect sends `cancel`.

### Relay protocol
Source of truth: `backend/src/modules/relay/relay.protocol.ts`; an identical copy lives at `client-service/src/relay/relay.protocol.ts` (**edit both**; after the 3-line header they must be identical, check with `diff`).
- Text frames are JSON. Server→agent: `req` (ops `drives` `list` `read` `detect` `localList` `addShare` `removeShare` `mkdir` `rename` `delete` `copy` `move` `stat` `uploadStart` `uploadChunk` `uploadComplete` `uploadCancel`), `cancel`, `pause`, `resume`. Agent→server: `res`, `end`, `err`, and unsolicited `event` (`{t:'event', event:'storage', volumes, shares}`: sent on connect, when a disk is attached/removed, after share changes; debounced 500 ms). `addShare` takes optional `volumeKey` (register a disk by identity) and `rootId` (id chosen by the backend, `r_<random>`). **Operation fields must never be named `id`** (that is the envelope's request id; `removeShare` uses `shareId`).
- Binary frames: 36-byte ASCII request id + payload. Agent→server for reads; **server→agent for upload chunks** (an `uploadChunk` request is followed by one binary frame with its id; the agent holds the request up to 60 s for it).
- **Capabilities:** on connect the agent sends `x-pcs-agent-capabilities: <comma list of ops>` (`CAPABILITIES_HEADER`); it also lists `volumes` (`VOLUMES_CAPABILITY`: the agent detects disks and sends storage events). Agents without it are treated as `LEGACY_OPERATIONS` (`drives,list,read`). `AgentConnection.send()` rejects ops the agent doesn't support with `AGENT_OUTDATED` → HTTP 409 "restart the agent". **When adding an op:** add it to the protocol union (both copies), `SUPPORTED_OPERATIONS` in `relay-agent.ts`, the agent handler, and the fake agent's `ALL_OPERATIONS` in `relay.spec.ts`.
- Error codes: `NOT_FOUND`, `FORBIDDEN_PATH`, `NOT_A_DIRECTORY`, `NOT_A_FILE`, `UNKNOWN_ROOT`, `RANGE_NOT_SATISFIABLE`, `BAD_REQUEST`, `ALREADY_EXISTS` (409), `INVALID_NAME` (400), `READ_ONLY` (403), `INTERNAL`; backend adds `DEVICE_OFFLINE` (503), `TIMEOUT` (504), `AGENT_OUTDATED` (409). Mapping: `devices/device-errors.ts`. File operations use a 10-minute relay timeout (`request(op, timeoutMs)`), others 30 s.
- Agent auth: `Authorization: Bearer <device token>` on upgrade; the device must not be deleted. Close 4000 = replaced by a newer connection; 4001 = device removed (agent clears its token and exits).
- Liveness: server pings every 30 s; agent reconnects with backoff (1–60 s, jitter).

### File viewing
- Media elements and native players can't send `Authorization`, so they use **signed, file-scoped URLs** (4 h). Each seek becomes a Range request → relay `read`.
- `backend/src/modules/devices/file-stream.ts` holds the shared streaming code (headers, Range, cancel, CSP sandbox only for html/svg/xml so Chrome's PDF viewer works, `Cache-Control: private, max-age=300`).
- No transcoding: formats the player can't decode show a fallback (open in another app / download).

| Kind (`utils/fileKind.ts`) | Web | Android | iOS |
|---|---|---|---|
| video, audio | HTML5 `<video>`/`<audio>` (`MediaPlayer.web.tsx`) | `expo-video` (ExoPlayer) | `expo-video` (AVPlayer) |
| image | `ZoomableImage` (RN Image + gesture-handler) | same | same |
| pdf | `<iframe>` (`PdfViewer.web.tsx`) | fallback → share sheet | `react-native-webview` |
| docx | `docx-preview` (`DocxViewer.web.tsx`, links sanitized) | fallback | fallback |
| text/code | first 512 KB as text | same | same |
| other | Open in new tab / Download | Open in another app / Download | same |

Viewer (`FileViewerScreen`): receives `folder`, `files[{name,size}]`, `index` (or `share` + files with `shareIndex`/`sharePath`); prev/next via side buttons, swipe (disabled while zoomed and for text/docx/pdf), ←/→ keys; zoom 1–5× for images, 0.5–3× for text/docx; neighbours' links preloaded; own dark top bar (header hidden). In share mode the web URL stays `/s/<token>` so a refresh returns to the share.

### Sharing
- Tables (migration `009_create_file_shares.sql`): `file_shares` (token = 24 random bytes base64url, access `restricted|anyone`, allow_download, expires_at, revoked_at), `file_share_items` (root, path, name, item_type, position), `file_share_recipients` (lowercase email).
- `SharingService.resolve()` order: not found → revoked/expired (410) → restricted needs sign-in (401 `SIGN_IN_REQUIRED`) → invited email (403 `NOT_INVITED`); owner always allowed; the device must not be deleted.
- Stream links from a share carry `shareId` + `dl`; `FileStreamController` re-checks the share on every request (`assertShareActive`) and refuses `download=1` when downloads are off.
- `MailService` (nodemailer) sends invites only when `SMTP_HOST` is set and never fails the share. Env: `APP_URL` (link base in emails, default `http://localhost:19006`), `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`.

### Storage devices (disks and folders linked to the account)
**Model.** The agent decides what is exposed (`ShareResolver`); the backend table `storage_devices` (migration `010`) holds account linkage, the name chosen in the app, password, disk identity and last location. A row exists **only after an explicit action** (register a disk, rename, set a password, or "claim" a SHARE_PATHS/folder share via `POST /v1/storage {deviceId, rootId}`). Agent snapshots only refresh `last_path`/`total_bytes`/`last_attached_at` — they never create, delete or unprotect rows (a disk being unplugged must not strip its password).

**Disk detection (agent, `client-service/src/relay/volumes.ts`).** `VolumeMonitor` polls a cheap signature every 3 s (`PCS_VOLUME_POLL_MS`): Windows = drive letter → `fs.stat().dev` (**on Windows `dev` is the volume serial number**, so a different disk at the same letter changes it), macOS = `/Volumes` entries + dev, Linux = `/proc/self/mounts` + `/dev/disk/by-uuid`. On change (or every 60 s) it reads details: Windows `powershell Get-CimInstance Win32_LogicalDisk` (only DriveType 2/3; network/disc/RAM skipped; prints an object instead of an array for one disk; if PowerShell fails the serial from `stat` still identifies disks), macOS `diskutil info -plist` (VolumeUUID), Linux mounts parsing (block devices only; no loop/snap/boot/tmpfs/network; bind mounts deduped) + by-uuid/by-label links + `/sys/block/*/removable`. Identity keys: `win:<serial>`, `uuid:<UUID>`. **No identity → `registrable:false`** (never tie a registration to a drive letter: the next disk at that letter would be exposed). Two attached disks with the same key → `ambiguous`, refused. A failed listing keeps the last good list. Test-only: `PCS_TEST_VOLUMES_FILE` (honoured only when `NODE_ENV=test`).

**Volume shares (agent, `shares.ts`).** Stored as `{path, name, rootId, volumeKey}`; new disks get an opaque random id (`r_…`) so ids don't leak paths and survive letter/mount changes; a legacy folder share of a disk's top folder is upgraded in place (keeps its id). `list()` returns every configured share with `status: available|detached` (detached = registered disk not attached, or a different disk at its place: `stat(mount).dev` must match), plus `containingVolumeKey` (registered disk it lives on) and `nestedVolumeKeys` (registered disks mounted inside it). `resolve(id, path)` is the single path entry point for `FsHandler`/`FileOps`: **a registered disk is reachable only through its own share** (a share containing its mount point — `C:\` with a mounted folder, `/` on Linux/macOS — can't walk into it: `FORBIDDEN_PATH`). A SHARE_PATHS entry equal to a registered disk's mount is listed once. `addShare` of something already shared returns it (idempotent). Sharing a disk's top folder from the folder picker registers the disk.

**Backend (`devices/storage-device.service.ts`, `storage.controller.ts`, `storage.types.ts`).** Caches the latest snapshot per connection (via `RelayRegistry` events `storage`/`gone`; events from replaced connections ignored; agent input sanitized and capped at 64 items). `overview()` → `{storages, available, outdatedDevices, host}`. Register: device access check → volume must be registrable (system drive needs `confirmSystem`) → overlap check against protected storages → insert row (with bcrypt hash) → agent `addShare` → on failure the row is deleted. Passwords: min 4 chars; change/remove needs the current password; every change bumps `password_version`; 5 free attempts then 1, 2, 4… min lockout per storage (`failed_attempts`, `locked_until`) on top of the per-IP limit; setting a password returns the active share links on that storage so the app can offer to revoke them.

**Storage passwords are enforced by location, deny by default** (`assertRootAccess`): for each requested root, every protected row covering it needs a `storage-unlock` token (`X-Storage-Unlock: t1,t2`, ≤20 tokens/8 KB) with matching `sub`, `deviceId`, `storageId` and `pwv` (password version). Covering = the root itself, the disk it lives on, disks inside it, and protected storages whose folder overlaps it (OS-aware path comparison: `insidePath`). Unknown roots trigger one live `drives` refresh. Applied to: listing, content, link(s), every file operation (incl. `destRoot`), share creation, Manage shared folders add (overlap) / remove, folder picker (inside), register. Stream links for protected roots carry `sv: [[storageId, pwv]]`; `FileStreamController` re-checks them on every request, so a password change ends old links. Share links created while unlocked keep working for recipients until revoked (the app offers to revoke them). The device (computer) password is separate and still applies.

**Server storage (`devices/host-agent.service.ts`, migration `011` `devices.is_host`).** The disks of the computer running the backend need no setup: for one account the backend creates a device "`<hostname> (this server)`" and runs the regular agent (`client-service`, `dist/index.js` or ts-node `src/index.ts`) as a supervised child process, pre-paired with a signed device token (config `~/.pcs-agent/host-<deviceId>.json`, `PCS_SERVER_URL=http://127.0.0.1:$PORT`, `SHARE_PATHS=''` so the user's own agent `.env` doesn't leak in, `PCS_PARENT_PID` so the agent exits if the server dies — Windows doesn't kill children). Owner: `HOST_STORAGE_OWNER=<email>`, or outside production the **first account created**; nobody else ever sees it. `HOST_STORAGE=off` disables; deleting the device is respected (not recreated automatically) and the overview then returns `hostRemoved`, so Add device shows **Add this computer** (`POST /v1/storage/server`), which creates a **new** device — never undeletes the old one, whose storage passwords were removed with it while the host agent's config still lists its disks; crashes restart with backoff; disabled under Jest unless `HOST_STORAGE=on`. Test-only `HOST_STORAGE_TEST_VOLUMES=<file>` gives the host agent fake disks. Created lazily on `GET /v1/devices` / `GET /v1/storage` and at boot for an existing owner.

**App.** `state/storageOverview.ts` polls `GET /v1/storage` every 15 s while any screen uses it; My Devices also reloads the computers every 15 s while visible and as soon as the server computer comes online (so a first-time setup doesn't need a page refresh). My Devices: Computers (the server tagged "This server") + Storage cards (kind icon, "on <computer>", capacity, lock, Connected / Not connected / Computer offline; menu: Open, Rename, Password, Stop sharing) + "New disk detected" banner (registrable, non-system, not dismissed; dismissals persisted) → Add device with the disk preselected; an out-of-date-agent banner. Add device opens on **Storage on my computers** (live list; system drives behind a toggle and need confirmation; name + optional password; explains when no computer exists) with **New computer** (pairing) as the second tab. File browser: locked drives show a lock; `STORAGE_LOCKED` opens the storage password dialog then retries; detached disks show "Not connected"; storage cards open straight into their drive (`initialRootId`). Manage shared folders now offers folders only and links to Add device for disks.

### Uploads (chunked, resumable)
- **Flow:** `POST /v1/devices/:id/uploads {root, path, name, size}` → row in `uploads` (migration `012`) + agent `uploadStart` → `{upload, chunkSize (4 MiB), received[]}`. `PUT /v1/uploads/:id/chunks/:index` (raw body; phones send base64 text with `X-Chunk-Encoding: base64`; parsed by an `express.raw` middleware registered in `main.ts` for that route, limit 8 MB) → forwarded as `uploadChunk` + binary frame → `{receivedBytes}`. `POST …/complete` → agent checks every chunk and the size, renames to the final name (clash → "name (1).ext", never overwrites) → `finalName`. `POST …/pause` (chunks then get 409 `UPLOAD_PAUSED`), `POST …/resume` (agent reports `received[]`, only missing chunks are sent), `DELETE /v1/uploads/:id` (agent deletes the temp file). `GET /v1/uploads` = history (latest 200), `DELETE /v1/uploads` clears finished ones. Every request re-checks the computer and the storage passwords covering the destination (`assertRootAccess`).
- **Agent (`client-service/src/relay/uploads.ts`):** writes chunks at their offset into `.pcs-upload-<id>.part` beside the destination, plus a sidecar `.pcs-upload-<id>.json` (`received[]`, written atomically; per-upload serialization), so uploads survive agent restarts; listings hide `.pcs-upload-*`; validates the id (UUID), name (`validateName`), chunk sizes; honours `PCS_READ_ONLY` and the registered-disk boundary (`ShareResolver.resolve`). Abandoned parts are not cleaned up automatically yet.
- **App:** `state/uploads.ts` upload manager (app-wide): 2 files at a time, 3 chunks in flight per file, retries with backoff (not for 4xx), live byte progress (axios `onUploadProgress`), speed/ETA, pause/resume/cancel, `resumeWithFile()` for uploads interrupted by a reload (choose the same file again), `onCompleted` (the file browser refreshes the folder). Chunks: Blob slices on web; base64 via `expo-file-system.readAsStringAsync(position, length)` on phones (React Native can't send binary bodies reliably). `utils/pickUploads(.web).ts`: web file / folder (`webkitdirectory`) / media dialogs + drag & drop with recursive folder walking; phones: `expo-document-picker` (files) and `expo-image-picker` (gallery photos & videos, originals). Folder uploads recreate sub-folders with `createFolder` (an existing folder is reused). `components/UploadPanel.tsx` floating panel on every signed-in screen (collapse, history, close when idle); `screens/UploadsScreen.tsx` (in progress, interrupted with "Choose file to resume", history, clear); "Uploads" button in the My Devices header; Upload button + menu in the file browser toolbar; drop overlay on web; the browser warns before leaving the page during uploads. On phones uploads stop when the app is closed (background uploads come with the backup-sync work).

### Pairing flow
1. Agent → `POST /devices/register-init` (no auth) → code + registration token (1 h).
2. User → `POST /devices/register-confirm` (JWT) → creates the `devices` row (optional device password).
3. Agent polls `POST /devices/register-status` → `pending`, then `confirmed` + device token **once**.
4. Pending pairings live in memory (`PairingStore`); codes use `crypto.randomInt` over `BCDFGHJKMNPQRSTVWXYZ23456789`.

### Tokens (`backend/src/modules/auth/tokens.ts`)
HS256 with `JWT_SECRET` (required in production). Each token has a `type`; `verifyToken(token, type)` rejects others.

| type | sub | lifetime | used for |
|---|---|---|---|
| access | userId | 24 h | API Bearer |
| refresh | userId | 7 d | `/auth/refresh` only |
| registration | pairingId | 1 h | agent polling |
| device | deviceId | 365 d | relay connection (revoked by deleting the device) |
| device-unlock | userId (+`deviceId`) | 1 h | `X-Device-Unlock` |
| storage-unlock | userId (+`deviceId`,`storageId`,`pwv`) | 1 h | `X-Storage-Unlock` (comma separated) |
| file-access | userId (+`deviceId`,`root`,`path`; shares add `shareId`,`dl`; protected storages add `sv`) | 4 h | signed stream URLs |

---

## 3. API reference (all under `/api`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/v1/auth/register` | – | 201 `{userId,email,username,token,refreshToken}`; 3/min |
| POST | `/v1/auth/login` | – | `{token,refreshToken,expiresIn}`; 5/min |
| POST | `/v1/auth/refresh` | refresh token | `{token,expiresIn}` |
| POST | `/v1/auth/logout` | access | client-side only |
| GET | `/v1/auth/me` | access | user from DB |
| POST | `/v1/devices/register-init` | – | agent; 10/min |
| POST | `/v1/devices/register-status` | – | agent; 60/min |
| POST | `/v1/devices/register-confirm` | access | 10/min |
| GET | `/v1/devices` | access | `[{id,name,type,isActive,isPasswordProtected,isHost,lastSeenAt,createdAt}]`; creates the server's own computer for its owner |
| GET/PUT/DELETE | `/v1/devices/:id` | access | 404 missing / 403 not owner |
| POST | `/v1/devices/:id/unlock` | access | `{password}` → `{unlockToken,expiresIn}`; 10/min |
| GET | `/v1/devices/:id/drives` | access (+unlock) | `{drives:[{id,name,totalBytes,freeBytes,path,source,kind,status,removable,storageId,isPasswordProtected,locked,lockedBy}]}` |
| GET | `/v1/devices/:id/shared-folders` | access (+unlock) | `{shared, detected:[{path,name,kind,isSystem,shared,totalBytes,freeBytes}]}` |
| POST | `/v1/devices/:id/shared-folders` | access (+unlock) | `{path,name?}` → `{shared}` |
| DELETE | `/v1/devices/:id/shared-folders/:shareId` | access (+unlock) | 400 for SHARE_PATHS shares |
| GET | `/v1/devices/:id/local-folders?path=` | access (+unlock) | folder picker; `''` = drives + home |
| GET | `/v1/devices/:id/files?root=&path=` | access (+unlock) | listing; ≤5000 entries, folders first |
| GET | `/v1/devices/:id/files/content?root=&path=&download=1` | access (+unlock) | bytes; Range → 206 |
| POST | `/v1/devices/:id/files/link` | access (+unlock) | signed URL `/v1/files/stream/<token>/<name>` (4 h) |
| POST | `/v1/devices/:id/files/links` | access (+unlock) | `{root, paths[≤500]}` → `{links}` |
| POST | `/v1/devices/:id/files/{mkdir,rename,delete,copy,move,stat}` | access (+unlock) | see `remote-fs.controller.ts`; ≤1000 items; 10-min timeout |
| GET | `/v1/files/stream/:token/:name[?download=1]` | token | Range; ownership (and share) re-checked per request |
| POST | `/v1/shares` | access (+unlock) | create `{deviceId, items, access, emails, allowDownload, expiresInDays?}` → `{share, emailed}` |
| GET | `/v1/shares` / `/v1/shares/received` | access | mine / shared with my email |
| PATCH / DELETE | `/v1/shares/:id` | access | update access/people/download/expiry; revoke |
| GET | `/v1/shared/:token` | optional | public view; 401/403/404/410 codes above |
| GET | `/v1/shared/:token/items/:index/files?path=` | optional | list inside a shared folder |
| POST | `/v1/shared/:token/link` | optional | `{index, path}` → signed stream URL |
| GET | `/v1/storage` | access | `{storages, available, outdatedDevices, host}`; `X-Device-Unlock` may list several tokens |
| POST | `/v1/storage` | access (+unlock) | register `{deviceId, volumeKey, name?, password?, confirmSystem?}` or claim `{deviceId, rootId}`; 409 already registered; 400 `CONFIRM_SYSTEM_DRIVE`; 20/min |
| PATCH | `/v1/storage/:id` | access (+unlock) | `{name?, password?, currentPassword?}` → `{storage, affectedShares}` |
| DELETE | `/v1/storage/:id` | access (+unlock, +storage unlock if protected) | agent stops sharing; 400 `FIXED_SHARE` for SHARE_PATHS |
| POST | `/v1/storage/server` | access | owner only: add this server's computer back after removing it → `{deviceId, name}`; 403 others |
| POST | `/v1/storage/:id/unlock` | access | `{password}` → `{unlockToken, expiresIn, storageId}`; 403 `STORAGE_PASSWORD_INVALID`, 429 `STORAGE_UNLOCK_THROTTLED`; 10/min |
| POST | `/v1/devices/:id/uploads` | access (+unlock) | start `{root, path, name, size}` → `{upload, chunkSize, received}` |
| PUT | `/v1/uploads/:id/chunks/:index` | access (+unlock) | raw chunk (or base64 + `X-Chunk-Encoding: base64`) → `{receivedBytes}`; 409 `UPLOAD_PAUSED`/`UPLOAD_FINISHED` |
| POST | `/v1/uploads/:id/{resume,pause,complete}` | access (+unlock) | resume → `{upload, chunkSize, received}`; pause `{error?}`; complete → upload with `finalName` |
| DELETE | `/v1/uploads/:id` | access | cancel (agent deletes what it received) |
| GET / DELETE | `/v1/uploads` | access | history (latest 200) / clear finished |
| WS | `/v1/relay` | device token | agent only |

`root` is an opaque share id (legacy folders: base64url of the absolute path; registered disks: `r_<random>`); `path` is relative to it and uses `/`. Storage errors: `STORAGE_LOCKED` (403, with `storageId`, `storageName`), `STORAGE_PASSWORD_INVALID` (403), `STORAGE_UNLOCK_THROTTLED` (429, `retryAfter`), `STORAGE_NOT_FOUND`, `ALREADY_REGISTERED`/`STORAGE_SYNCING` (409), `WEAK_PASSWORD`/`FIXED_SHARE`/`CONFIRM_SYSTEM_DRIVE` (400).

---

## 4. Codebase map

npm workspaces `backend`, `client-service`, `frontend`; dependencies hoisted to the root `node_modules` (§7).

### backend/ (NestJS 10, TypeScript, pg)
- `src/main.ts`: dotenv, JWT secret check, **applies pending migrations on startup** (`scripts/migrate.js`; opt out `AUTO_MIGRATE=false`), prefix `api`, CORS from `CORS_ORIGIN`.
- `src/app.module.ts`: DatabaseModule, AuthModule, RelayModule, DeviceModule, SharingModule, UploadsModule (`src/modules/uploads/`: `uploads.service.ts`, `uploads.controller.ts`). **StorageModule (legacy) is not mounted.**
- `src/database/database.service.ts`: `query()` rows, `queryOne()` row|null.
- `src/modules/auth/`: `auth.service.ts`, `auth.controller.ts`, `jwt-auth.guard.ts`, `optional-jwt.guard.ts` (share links), `tokens.ts`.
- `src/modules/devices/`: `device-registration.service.ts`, `pairing.store.ts`, `device.service.ts` (CRUD, unlock, `assertCanAccess`, `assertOwnsDevice`), `device.controller.ts`, `remote-fs.controller.ts` (drives, listing, content, links, shared folders, local folders, file operations; exports `signedStreamUrl`, `validateLocation`, `validateFile`), `file-stream.ts`, `file-stream.controller.ts`, `device-errors.ts`, `http-range.ts`, `mime.ts`, `storage-device.service.ts` + `storage.controller.ts` + `storage.types.ts` (storage devices, passwords, access checks), `host-agent.service.ts` (the server's own disks).
- `src/modules/relay/`: `relay.protocol.ts`, `agent-connection.ts` (multiplexing, streams, backpressure, capabilities), `relay.registry.ts`, `relay.gateway.ts`.
- `src/modules/sharing/`: `sharing.service.ts`, `sharing.controller.ts` (`SharesController`, `SharedController`), `mail.service.ts`, `share-access.ts` (`assertShareActive`, `cleanSubPath`), `sharing.types.ts`.
- `migrations/`: used `001_users`, `003_devices`, `009_file_shares`, `010_storage_devices`, `011_add_host_device`, `012_create_uploads`; `004–008` are legacy/unused but applied. `scripts/migrate.js` records applied files in `schema_migrations`.
- Tests: `tests/unit/*`, `tests/integration/*`. `relay.spec.ts` = real HTTP + WebSocket with a fake agent and mocked DB.

### client-service/ (the PC agent)
- `src/index.ts`: starts the `VolumeMonitor`, lists shares, pairs on first run, starts `RelayAgent` with `FsHandler` + `FileOps`, sends storage events on disk changes; `PCS_READ_ONLY`, `PCS_VOLUME_POLL_MS`, `PCS_PARENT_PID`.
- `src/agent-config.ts`: `~/.pcs-agent/config.json` `{deviceUuid, serverUrl, deviceId, deviceToken, shares[]}`.
- `src/pairing.ts`, `src/relay/relay-agent.ts` (WebSocket client; `SUPPORTED_OPERATIONS`; capabilities header), `src/relay/fs-handler.ts` (drives, list, read, share management), `src/relay/file-ops.ts` (mkdir/rename/remove/copy/move/stat with `validateName`, no overwrites, no folder-into-itself, read-only mode), `src/relay/safe-path.ts` (`resolveInsideRoot`), `src/relay/shares.ts` (`ShareResolver`: env + app-registered folders and disks, `resolve()` with the disk boundary rule, `volumes()`, `detect()`, `listLocalFolders()`), `src/relay/volumes.ts` (`listVolumes`, `VolumeMonitor`, per-OS parsers), `src/relay/uploads.ts` (chunked upload store).
- All file operations use Node's `fs` APIs (no shell commands), so they work the same on Windows/macOS/Linux.
- Tests: `__tests__/*.spec.ts` only (`tests/` isn't run).

### frontend/ (Expo SDK 58, RN 0.88, React 19.3, React Navigation 7 stack, Metro for web)
- `src/App.tsx`: auth gate (`authService.onSessionChange`), `linking` (`/s/:token`; `getPathFromState` keeps other screens at `/`, viewer in share mode stays at `/s/<token>`), return-to-share after sign-in (effect after the signed-in navigator mounts), `GestureHandlerRootView` + `SafeAreaProvider`. Signed out: Login, SharedView, FileViewer. Signed in: DeviceList, FileBrowser, FileViewer, AddDevice, ManageShares, SharedLinks, SharedView.
- `src/services/`: `api.ts` (base URL: on phones the server address saved on the sign-in screen (`pcs.serverUrl`, `loadServerUrl`/`setServerUrl`/`checkServer` = 401 on `/v1/auth/me`), else `EXPO_PUBLIC_API_URL`, page host:3001 or Expo host; use `getApiUrl()`, never a captured constant; Bearer interceptor; **a 401 logs out only if the request carried a token**), `auth.service.ts`, `device.service.ts` (device + storage unlock tokens in memory; `unlockHeaders()` sends both), `file.service.ts` (listing, signed links, batch links, operations, download/open by URL), `storage.service.ts` (overview, register/claim, rename, password, remove, unlock), `upload.service.ts` (start, chunks, resume, pause, complete, cancel, history), `sharing.service.ts` (`shareLink()` uses `window.location.origin` on web).
- `src/screens/`: `LoginScreen`, `DeviceListScreen` (Shared + Sign out in header), `AddDeviceScreen`, `FileBrowserScreen` (drives, breadcrumbs, layouts, selection + operations, Share, New folder, status banner), `FileViewerScreen`, `ManageSharesScreen`, `SharedLinksScreen`, `UploadsScreen`, `SharedViewScreen` (reloads on session change: it stays mounted across sign-in because it exists in both stacks).
- `src/components/`: `ui/` (Button, TextField, EmptyState, FileIcon, Screen, Checkbox), `DeviceCard`, `FileListItem`, `FolderItem`, `FileTile`, `LayoutSwitcher`, `BreadcrumbNav`, `SelectionBar`, `TextPromptModal`, `DestinationPickerModal`, `PropertiesModal`, `ShareModal`, `FolderPickerModal`, `PasswordModal` (device or storage), `ServerSettings` (phones: server address on the sign-in screen), `StorageCard`, `StoragePasswordModal`, `UploadPanel`, `DownloadProgress`, `viewers/` (MediaPlayer, ZoomableImage, TextViewer, PdfViewer(.web), DocxViewer(.web), FallbackViewer).
- `src/state/`: `preferences.ts` (layout), `pendingShare.ts`, `storageOverview.ts` (polled overview + dismissed new-disk notices), `uploads.ts` (upload manager). `src/hooks/useFileTransfer.tsx` (download/open + progress). `src/utils/`: `fileKind`, `format`, `confirm` (cross-platform confirm/notify), `clipboard`.
- `src/components/HeaderActions.tsx`: header actions on every signed-in screen (set as `headerRight` in the signed-in `Stack.Group` `screenOptions` in `App.tsx`): My devices (away from home), Uploads, Shared, Sign out — inline from 640 px, a dropdown menu below.
- `src/theme.ts`: tokens + `MODAL_ANIMATION` (`none` on web, `fade` on phones; see §7).
- Tests: `__tests__/screens/*.spec.tsx`, `__tests__/utils/*` (jest-expo + Testing Library; native modules mocked in `jest.setup.js`).

### Root
- `scripts/local-db.mjs` (`npm run db`), `scripts/e2e-smoke.mjs` (`npm run e2e:smoke`, 17 checks; relies on the backend's auto-migration; fake disks for both agents through test volume files), `CURRENT_PROJECT_STATUS.md`.
- Root scripts: `db`, `dev:backend`, `dev:frontend`, `agent`, `migrate`, `e2e:smoke`.

---

## 5. History

### 2026-12-23 audit fixes (`80efd8b`, branch `feature/websocket-relay`)
Services had no DB (`db: any = {}`); the JWT guard always allowed; refresh tokens worked as access tokens; routes were double-prefixed; there was no tunnel (the backend read its own disk); registration depended on a missing Redis; weak pairing codes; broken migrations; a rate limiter shared across endpoints; a broken agent entry; a frontend that couldn't log in; frontend tests that never ran. All fixed.

### Commits on `dev`

| Commit / merge | Summary |
|---|---|
| `80efd8b` | Relay, real DB and auth, pairing, browsing/Range downloads, migration fixes, docs |
| `5b90078` | Runs on Windows without Docker/admin (`npm run db`); blank web page fixed (single React); LAN access |
| `0529896` | Open any file: signed stream links, streaming, per-platform viewers, native download; EXPO_PUBLIC_* on web |
| `e28be6b`, `fe10433` | UI redesign + design system; viewer prev/next and zoom |
| merge `9a461a3` | feature/websocket-relay → dev |
| `5e03288` (merge `dc9ac0a`) | File layouts List / Icons / Thumbnails; batch links |
| `777f9b2` + `76fa371` (merge `cd526f8`) | Shared folders from the app; agent persists shares; folder picker |
| `d8ea678` (merge `b037c52`) | Multi-select file operations |
| `a8c4ac4` (merge `332fb5d`) | Share links with access control + email, Shared screen, link page; **plus the stale-component fixes below** |
| `d9e6185` (merge `9656371`) | Storage devices: disk detection with stable identity, register from Add device, per-storage passwords enforced by location, the server's own disks without setup |
| branch `chore/expo-upgrade-ios` | Expo SDK 49 → 58 (RN 0.88, React 19.3, React Navigation 7, Metro web, expo-av → expo-video/expo-audio, Gesture Handler 3, Jest 30, TS 6), server address on the phone sign-in screen, iOS config (ATS for LAN http, local-network prompt), `docs/IOS_BUILD.md` |
| `e07d5bf` (merge `2b29d8b`) | Chunked, resumable uploads: agent chunk store, server→agent binary frames, uploads table/history, upload manager, progress panel, Uploads screen, pickers (web files/folders/drag & drop; phone documents/gallery) |

### Fixes from the developer's report (2026-12-24, in feature/file-sharing)
The developer reported that file operations and sharing "all failed". Root causes: their database was started before migration `009` existed (`npm run db` only migrated on start), and their agent process predated the file-operation code (`ts-node` doesn't reload). Not an OS problem: the agent uses Node `fs` APIs only. Fixes:
- The backend applies pending migrations on startup.
- Agent capability negotiation (`x-pcs-agent-capabilities`) → clear `AGENT_OUTDATED` (409) instead of a generic failure.

Bugs found while verifying sharing in a real browser:
- An endless sign-out/reload loop: an anonymous 401 from a share link triggered "session expired". The API client now logs out only if the request carried a token.
- The link page didn't re-check access after sign-in: it stays mounted across the auth switch. It now reloads on session change (once per change).
- Return-to-link navigated inside the old navigator → it now navigates in an effect after the signed-in navigator mounts.
- Dialog focus on web: react-native-web hands focus to a modal only after its fade-in, so typing right after opening was lost. Dialogs use `MODAL_ANIMATION` (`none` on web).
- The viewer in share mode keeps the `/s/<token>` URL so a refresh returns to the share.

### Legacy (unused, kept pending the owner's decision)
`backend/src/modules/storage/*` (its `file-access.service.ts` has a pre-session edit, committed as-is; its test can't run), `backend/src/modules/sync/*`, `client-service/src/services/{tunnel-client,file-system-monitor,event-queue,device-discovery.service}.ts` (device-discovery is excluded from the build), `frontend/src/services/websocket.service.ts`.

---

## 6. Test status (2026-12-25)

| Check | Result |
|---|---|
| `cd backend && npx jest` | 190 pass; `file-access.spec` (legacy) can't run; `sync.spec` has one timing-flaky test under load |
| `cd client-service && npx jest` | 229 pass; 5 fail in legacy `tunnel-client.spec` (unused code; one more since `ws` 8.21 → 8.23 in the regenerated lockfile) |
| `cd frontend && npx jest` | 154/154 when the machine is idle (whole-screen tests take ~3 s each under React 19; `testTimeout` 15 s; under heavy load Arrange/FileBrowser can time out) |
| `tsc --noEmit` (3 packages) | clean |
| `npm run e2e:smoke` | 18/18 (step 16: photo previews incl. HEIC + recursive search): auto-migration on an empty DB, pairing, browse, Range download, shared folders + agent restart persistence, file operations on real files, sharing rules, **storage devices** (fake disk offered → registered with a password → locked on every path incl. 6 bypass attempts → password change ends old tokens/links → detached → re-attached at a new place with the same id → removed), **server storage** (owner sees the server's disks without pairing; other accounts don't), **uploads** (9 MiB in 3 chunks out of order, pause blocks stragglers, resume reports missing chunks, base64 chunk, byte-identical, no overwrite, cancel removes temp files, history isolation; upload into a locked disk refused), traversal/ownership, revocation |
| Browser check (`C:/tmp/pcs-browser-check/check.mjs`) | 33 checks (incl. server computer Online without refresh; removed server added back from Add device; header actions on other screens; phone header dropdown): sign-in, Manage shared folders + picker, layouts (real thumbnails, persistence), multi-select (properties, new folder, delete), anyone-link signed out, invite-only link → sign-in → return, Shared screen revoke, zoom, swipe/keys/buttons, phone layout + both Add device tabs, video/audio seek, PDF/docx/text, download (falls back to checking the download URL when headless Chrome doesn't save the file), **upload through the real file dialog (9 MB chunked + small file) → progress panel → byte-identical on the PC → folder refreshes → Uploads history**, **new disk banner → register with name + password → storage card → wrong/right password → files** |

---

## 7. Gotchas

- **EXPO_PUBLIC_* on web:** Metro inlines `process.env.EXPO_PUBLIC_*` at build time (no webpack config any more).
- **Native builds:** phones ask for the server address on the sign-in screen (or use `EXPO_PUBLIC_API_URL`). iOS `infoPlist` allows plain http (`NSAllowsArbitraryLoads`) and has `NSLocalNetworkUsageDescription`; Android cleartext comes from the `expo-build-properties` plugin (`android.usesCleartextTraffic` is not a valid app.json key in SDK 58 — `npx expo-doctor` flags it). Native module versions follow `npx expo install --check`. `frontend/ios`/`android` are generated (`expo prebuild`) and git-ignored. EAS is configured (`frontend/eas.json`, `extra.eas.projectId`). Classic file APIs are imported from `expo-file-system/legacy`.
- **Single React copy:** root `package.json` `overrides` pin react 19.3.0, react-dom 19.3.0, react-native 0.88.2. After frontend dependency changes run `npm install` and check that only one `node_modules/react/package.json` exists.
- **Gesture Handler 3 in tests:** `GestureDetector` must sit under `GestureHandlerRootView`; `jest.setup.js` makes it a pass-through so screens can render alone.
- **React Navigation 7:** `navigate()` no longer goes back to an existing screen (use `popTo`); `headerBackTitleVisible` became `headerBackButtonDisplayMode`.
- **npm 11 blocks install scripts** (prebuilt binaries for bcrypt/sqlite3 already exist).
- **Windows paths:** tests use `fs.realpathSync.native` (8.3 names like `SAHILK~1`); the agent compares paths case-insensitively on win32/darwin.
- **Embedded Postgres** needs `initdbFlags: ['--encoding=UTF8', '--locale=C']`.
- **Nest testing:** `.overrideInterceptor(RateLimitInterceptor)`; import `DatabaseModule` before overriding `DatabaseService`; call `app.setGlobalPrefix('api')`.
- **Rate limits in tests:** register is 3/min per IP; reuse accounts.
- **Relay op fields named `id`** collide with the envelope id. Use another name.
- **React Navigation:** a screen that exists in both the signed-out and signed-in stacks stays mounted across sign-in; navigate after the new navigator mounts (effect), not in the auth callback.
- **iOS system pickers after a Modal:** open the Files/photo picker only after the menu Modal has closed (`utils/afterModal.ts` `closeModalThen` + Modal `onDismiss`); presented while the Modal is closing, the picker is torn down with it and expo-document-picker then rejects every later call ("Different document picking in progress").
- **react-native-web modals:** focus moves only after the open animation; use `MODAL_ANIMATION`.
- **Headless Chrome downloads** often aren't written to disk; the browser check then verifies the requested download URL instead.
- **Browser check selectors:** React Navigation keeps lower screens mounted, and puppeteer text selectors match substrings ("Viewer PC" also matches "on Viewer PC" in a storage card), so a text locator may pick a hidden element and time out. Click by `data-testid` (`device-button-<id>`, `drive-button-…`). `locator.fill()` **appends** to pre-filled react-native-web inputs: click, Ctrl+A, Backspace, then type.
- **Windows volume identity:** `fs.stat('E:\\').dev` is the volume serial (same as `VolumeSerialNumber`); PowerShell `ConvertTo-Json` prints a bare object for one disk.
- **Test path names:** temp folders on Windows can be 8.3 short names (`SAHILK~1`); test volumes and the e2e work dir use real paths so location checks line up.
- **Upload chunks need a raw body parser:** Nest only parses JSON/urlencoded; `main.ts` mounts `express.raw` on `/api/v1/uploads/:id/chunks/:index`. CORS allows `X-Chunk-Encoding`.
- **React Native can't send binary request bodies reliably:** phones send chunks as base64 text (`X-Chunk-Encoding: base64`); the browser sends Blob slices.
- **File browser status banners:** tone `info` never fades (it means "working"); use `success`/`error` for messages that should disappear.
- **Puppeteer file dialogs:** `const [chooser] = await Promise.all([page.waitForFileChooser(), click])` then `chooser.accept([paths])` works with the dynamically created `<input type=file>`.
- **Python edit scripts:** inside Python string literals, Windows paths like `'C:\\Users'` break (`\U` escape); use raw strings or the Edit tool for backslash-heavy edits.
- **Single-instance state:** `PairingStore`, `RelayRegistry` are in memory.
- **Conventions:** TDD where practical, file header doc comments, domain errors mapped to HTTP in one place, strict TypeScript (`noUnusedLocals`), cross-platform UI (no web-only code outside `.web.tsx` or `Platform.OS === 'web'` guards).

---

## 8. Next work

### Done
- feature/storage-devices (R20): §2 "Storage devices". Follow-ups: relink a reformatted disk (new serial) to its registration; read-only media flag; `fs.watch('/Volumes')` on macOS; a per-storage share-link review screen.
- feature/uploads (R21): §2 "Uploads". Follow-ups: clean up abandoned `.pcs-upload-*` parts (e.g. older than 7 days) on the agent; "keep both / replace / skip" choice on name clashes; Drive-like "Folder (1)" for folder uploads that clash; upload into a folder from the selection bar; background uploads on phones.
- feature/logo-and-tab-titles: app logo `frontend/assets/logo.svg` (blue rounded square, white cloud with a drive); `favicon.png` (48), `icon.png` (1024), `adaptive-icon.png` (mark in the 66% safe zone, transparent) and `splash.png` are rendered from it with sharp (regenerate them from the SVG if it changes). Browser tab titles via `NavigationContainer documentTitle` in `App.tsx`: "PCS - <page>", where screens may set a custom `tabTitle` option (file browser: open folder → drive → computer; viewer: file name); DeviceList → "My Devices".
- fix/nav-back-sticky-header: **web layout** — React Navigation's stack in `headerMode: 'screen'` (default) enables "page overflow" on web: each card gets `min-height: 100%` and the document scrolls, so the top bar scrolled away and tall content (portrait videos) pushed controls off screen. `App.tsx` now uses `headerMode: 'float'` on web and injects CSS (`#pcs-viewport-fit`: html/body/#root height 100%, body overflow hidden) so every screen is exactly the window height and lists scroll inside. **Back** in the file browser: superseded by fix/folder-back-gesture (each folder is its own stack screen). Sort button sits after Select. Upload panel spans the width with margins below 480 px.
- feature/sort-group-filter: Explorer-style arranging in the file browser. Pure logic in `frontend/src/utils/arrange.ts` (`arrange(entries, sort, group, filters)` → sections + visible order; folders always first; natural name order; groups: type categories / Explorer date groups (Today … A long time ago) / Explorer size groups (Empty, Tiny ≤16 KB, Small ≤1 MB, Medium ≤128 MB, Large ≤1 GB, Huge ≤4 GB, Gigantic); filters: categories (multi), date range, size bucket). `components/ArrangeMenu.tsx` (toolbar "Sort"/"Filtered" button). Sort and group are persisted app-wide (`useSortOrder`, `useGroupBy` in `state/preferences.ts`, keys `pcs.sortOrder`, `pcs.groupBy`); filters reset when another folder opens; a filter bar shows active filters; grouped views use `SectionList` (grids as rows of tiles); the viewer and Select all use the visible order. Search scope default is "This folder".
- feature/folder-sizes: a folder's `statfs` is its disk's capacity, so shared folders now report their own size. Agent `relay/folder-sizes.ts` (`FolderSizes`): background, one folder at a time, 2 min / 2M entries per folder (`usedComplete:false` = "at least"), skips symlinks and other disks' mount points (`ShareResolver.isMountPoint`), cached 15 min, emits `updated` → storage event. `DriveInfo.usedBytes/usedComplete/sizePending` (folders), passed through `sanitizeShares`, `StorageItem`, drives endpoint. App `utils/storageSize.ts` `sizeSummary()`: disks → "X free of Y" + bar; folders → "Size · Z free on disk" / "Calculating size…" / "At least …".
- feature/search-scope: dropdown at the left of the search bar — "This folder only" (default; filters the listed entries in the app, no request, 1+ characters), "This folder and subfolders" (`search` with the open path), "Entire drive" (`search` with path ''). The results summary has its own padding (was clipped by the rounded card).
- fix/ios-uploads: iOS Safari hands the page a temporary copy of picked photos/videos (after "preparing"/transcoding them) that can become unreadable or read short later. Browser chunks are now read into an ArrayBuffer and size-checked before sending (re-read up to 3 times); a file that stays unreadable fails with `needsFile` and the panel offers **Choose file** (`uploadManager.replaceFile`, same size required) to continue where it stopped. `pickUploads(kind, onPreparing)` reports when the dialog closed but files haven't arrived (the browser shows "Preparing the selected files…"); the Upload menu on iPhone/iPad suggests Choose Files → Browse for originals (`isIOSBrowser`).
- perf/media-streaming: web player is `MediaPlayer.web.tsx` — a plain `<video>`/`<audio>` (preload auto, playsInline, autoplay) with a buffering spinner, a "slow upload" hint after 10 s, and a clear message for formats the browser can't decode (iPhone HEVC outside Safari); phones use expo-video. Agent reads stream in 1 MB pieces (was 256 KB). Over a tunnel the computer's upload bandwidth is the limit; the biggest win was previews (no originals competing with the player).
- feature/file-search: recursive search below the open folder. Agent `FsHandler.search` (relay op `search`, capability): names containing every word (case-insensitive), breadth-first, max 200 results (500 cap), 50k folders, 10 s; no symlinks, no other registered disks (`ShareResolver.foreignDiskMounts`), hides `.pcs-upload-*`. `GET /v1/devices/:id/files/search?root&path&q` (same device + storage-password checks as listing). App: search bar in the sticky header (breadcrumb + toolbar + search are `position: sticky` on web), 350 ms debounce, ≥2 characters, older request aborted, results show their folder; a folder result opens in place, a file opens in the viewer; a new folder clears the search. Note: search results must be checked before the "folder is empty" branch of `renderBody`.
- feature/image-previews: the agent makes JPEG previews (`client-service/src/relay/previews.ts`; `sharp` 0.33 prebuilt + `heic-convert` for HEIC/HEIF; sizes 320/1600 only; cached in `~/.pcs-agent/previews`, max 5000 files; 2 at a time). Relay op `preview` (answered like `read`); any signed stream link accepts `?preview=320|1600` (`withPreview()` in the app) — falls back to the original for old agents/undecodable images. Tiles use 320 px, the viewer 1600 px and the original only once zoomed (HEIC always the preview, so it shows in every browser and on Android); neighbour photos' previews are preloaded after 1.2 s (no originals, no videos). Stream responses send `CDN-Cache-Control: no-store` (Cloudflare caches .mp4/.jpg by extension). Viewer prev/next buttons are `position: fixed` on web (centred on the window). Test fixture: `client-service/__tests__/fixtures/sample.heic` (libheif example).
- fix/upload-stalls: hung chunk requests (phones locking/backgrounding, flaky Wi-Fi) left uploads stuck until pause/resume. The upload manager now has a stall watchdog (no progress 30 s / no reply 90 s → resend), 10 retries with backoff capped at 15 s, resends idle chunks on `online`/page visible, keeps the screen awake (Wake Lock) while uploading; chunks go to `PUT /v1/uploads/:id/chunks` with `X-Chunk-Index` (one URL per upload → one CORS preflight; `/chunks/:index` still works). Timings in `uploadTiming`.
- fix/folder-back-gesture: on phones the iOS edge swipe and Android back gesture went to My Devices: the `beforeRemove` interception only ran after the stack had already animated the screen away. Now **every location is its own stack screen**: opening a drive/folder/search-result folder does `navigation.push('FileBrowser', { deviceId, deviceName, isPasswordProtected, initialDrive, initialPath })`; the pushed screen lists that folder directly (no drive-list request) and doesn't ask for the computer password again (`deviceService.isUnlocked`). Back/swipe/browser back are plain pops; breadcrumbs `pop(n)` to the screen already showing that folder, else push it (`openLocation`, `shownLocation`). Tests render the browser through `frontend/test-utils/browserStack.tsx` (`renderBrowser`: push/pop remount the screen under a stable host). Browser check: test-id locators pick the first **visible** match (`visibleOnly`), because React Navigation keeps earlier screens (hidden) in the page.
- feature/lan-first: phones talk to the server **directly on the same Wi-Fi** and fall back to the chosen address (e.g. a Cloudflare tunnel). Backend `modules/server`: `GET /v1/server/info` (public) `{ serverId }` = sha256 of the JWT secret (same at every address, doesn't reveal it); `GET /v1/server/addresses` (signed in) `{ serverId, lanUrls }` from `os.networkInterfaces()` (private IPv4, physical adapters before vEthernet/WSL/Docker/VPN; `LAN_URLS` env overrides). App `services/serverRoute.ts`: after sign-in learns the addresses (stored per home address in `pcs.lan`), probes them in parallel (1.5 s) and uses the first that answers with the same id; re-checks on foreground (AppState), network change (`@react-native-community/netinfo`) and every 60 s while on the home address; a request with no response on the direct address switches back and is retried once at the home address (`setNetworkErrorHandler` hook in `api.ts`). `api.ts` now separates `getHomeUrl()` (chosen) from `getApiUrl()` (in use). Not on web (https pages can't call http LAN addresses; the LAN web app is direct already). My Devices shows the route on phones (`ConnectionStatus`: "Fast connection on this Wi-Fi" / "Connected through …"). Windows Firewall must allow inbound TCP 3001 on the PC for direct connections.
- feature/original-photo-uploads: phone gallery uploads (`utils/pickUploads.ts`, kind `media`) ask expo-image-picker for `mediaTypes: ['images','videos','livePhotos']`, `preferredAssetRepresentationMode: Current` (the stored HEIC/HEVC, not a JPEG/H.264 compatibility copy) and `shouldDownloadFromNetwork` (iCloud-optimised originals). A Live Photo comes back as the unaltered photo plus `pairedVideoAsset`; both are uploaded, the video named like the photo (`IMG_1234.HEIC` + `IMG_1234.mov`) so they can be paired again. A converted copy keeps the library's base name with the real extension. Not covered (the picker doesn't expose them): unedited originals of edited photos, `.AAE` edit data, RAW+JPEG pairs — expo-media-library's `Asset.getUri({version: ORIGINAL})` / `getLivePhotoVideoUri()` would add those at the cost of full photo-library permission.
- chore/eas-build-profiles: `frontend/eas.json` profiles — `development` (dev client, debug APK / iOS Debug; needs Metro: `npm run start:dev-client`; its launcher looks like Expo Go, which confused the developer), `development-simulator`, `development-emulator` (Android emulator, adds x86_64), `preview` (standalone release: Android APK, iOS ad hoc), `production` (store: AAB / App Store, autoIncrement, remote versions). Each sets an EAS `environment` (for `EXPO_PUBLIC_API_URL` if wanted). Scripts `build:android:apk|dev|prod`, `build:ios:preview|dev|prod`. Guide: `docs/MOBILE_BUILDS.md`. iOS device builds through EAS need a paid Apple Developer account.
- feature/web-server-address: the web app also has the server card on the sign-in screen (saved in localStorage via AsyncStorage; default = `EXPO_PUBLIC_API_URL` or page host:3001), the route manager, and the connection line on My Devices. Browsers block http requests from https pages, so `blockedByPage()` filters http local addresses on https pages (and the card refuses an http address there with an explanation); `directBlockedByPage()` makes the line explain why an https page stays on the internet address. Opened over http (localhost / LAN) the web app switches to the direct address like the phones. `ConnectionStatus`: a chosen address that is itself local counts as fast ("Direct connection to this computer" for localhost). CORS: the page origin must be in the backend's `CORS_ORIGIN` for any address it calls.
- fix/agent-reconnect-pairing: the agent no longer exits when the server is unreachable. Pairing (`client-service/src/pairing.ts`) retries register-init/register-status on network errors, 5xx and 429 with exponential backoff (`src/backoff.ts`: 1 s doubling to 60 s, +0–30% jitter) and asks for a **new code when the old one expires** (local expiry or 410); only other 4xx answers end pairing. Pairing codes now expire after **5 minutes** (`REGISTRATION_EXPIRY_SECONDS = 300`, also the registration token). The relay already reconnected with the same backoff; it now emits `reconnecting(delayMs)` and the console shows one line per try ("Can't reach the PCS server (ECONNREFUSED). Trying again in 4 s…"). `index.ts` logs unhandled rejections instead of crashing. Still exits (by design) when the device was removed (`unauthorized`, exit 2) or the device UUID is already registered (409).
- feature/scroll-jump-button: `components/ScrollJump.tsx` `useScrollJump()` — spread `listProps` (ref, onScroll, onContentSizeChange, onLayout) on a FlatList/SectionList/ScrollView and render `buttons` beside it. Phones only (native, or web < 768 px wide) and only when the list scrolls: translucent "to the top" in the list's top-right corner once scrolled down, "to the bottom" in the bottom-right corner until the end; "to the bottom" hides while a bottom panel shows (`state/overlays.ts`: `useBottomOverlay(showing)` set by `UploadPanel`, `useBottomOverlayShowing()`). Scrolling to the end follows the end while virtualized rows render (list `scrollToEnd`, then the measured end, up to 8 × 150 ms) — on web `scrollToEnd` alone stops short. The hook also **restores the scroll position** when the screen regains focus (saved on blur via `useFocusEffect`) — web hides stacked screens and they lose `scrollTop`. Used in the file browser (all lists), My Devices, Shared links, the shared-link page, Uploads. Browser check step 10 (390 px, folder `Many` with 80 files).
- chore/android-apk-size: the preview APK was ~220 MB (universal: 4 ABIs, uncompressed native libs). `frontend/app.config.js` wraps app.json and sets `expo-build-properties` android options from eas.json `env`: `PCS_ANDROID_ARCHS` (`buildArchs`; arm64-v8a for development/preview/production, + x86_64 for the new `development-emulator` profile), `PCS_COMPRESS_NATIVE_LIBS=1` (`useLegacyPackaging`; development + preview APKs, not the Play AAB), and always `enableMinifyInReleaseBuilds` + `enableShrinkResourcesInReleaseBuilds` (R8; release builds only) plus `usesCleartextTraffic`. Edit Android build options in app.config.js, not app.json (app.config.js overrides that plugin's android block). New build size not measured yet (needs an EAS build).
- fix/heic-viewer-fallback: HEIC photos sometimes showed "cannot be displayed" after sliding away and back. Causes: (1) a preview that took over 30 s (relay timeout; HEIC conversion queued behind thumbnails, 2 at a time) made the backend send the **original HEIC**, which only Safari can show; (2) the first render of the next file used the previous file's link / original-image flag, so a stale image error marked the new photo as unsupported. Fixes: agent `previews.ts` — viewer-size (1600) jobs jump the queue, concurrent requests for one preview share one render (`renderOnce`); backend — preview requests wait 120 s (`PREVIEW_TIMEOUT_MS`), and for HEIC/HEIF a failed preview answers 503 `PREVIEW_UNAVAILABLE` (Retry-After 2) instead of the original (offline/not-found/locked still map normally); other photos still fall back to the original; viewer — link, error and original-flag are stored with the file path they belong to; a HEIC image error retries the preview 4 times (2/4/6/8 s, `&retry=n`, "Preparing photo…") before the download fallback.
- fix/android-safe-area: content ran under the Android navigation buttons (edge-to-edge since Android 15 / RN 0.88). `App.tsx` `SafeStack` pads every card with the bottom/left/right safe-area insets (`cardStyle`; the header handles the top); the viewer (`VIEWER_OPTIONS`: black card, no padding) and the sign-in screen pad themselves; `UploadPanel` adds the bottom inset. New full-screen screens without a header must handle their own insets.
- perf/thumbnails-yield-to-viewer: thumbnails no longer compete with the file being viewed. `FileTile` `paused` (FileBrowser passes `!useIsFocused()`): an unfinished thumbnail is unmounted while the viewer is open (native Image cancels its download) and loads again on return; loaded ones stay. Cancellation end to end: `streamFile` aborts when the HTTP response closes (`res.on('close')`) → `AgentConnection.openPreview/openRead(..., signal)` rejects `CANCELLED` and posts `cancel` → the agent aborts a preview still waiting in `Previews.limit` (skipped, turn passed on; a shared render is redone for remaining requesters via `renderShared`). The viewer doesn't pre-load neighbouring photos while a video/audio file plays. Thumbnail size stays 320 px (HEIC conversion cost is dominated by decoding the full photo, not the output size).
- feature/upload-conflicts: Windows-style name-clash choice for uploads. Before adding uploads, `FileBrowserScreen.startUploads` compares names (case-insensitive) with the open folder's entries and, for folder uploads, with each existing sub-folder's listing (folders it just created are skipped); clashes open `components/UploadConflictModal.tsx`: Replace / Skip / Keep both for all, or "Let me decide for each file" with "Do this for the remaining N conflicts"; Cancel cancels the whole upload. Replace = `PickedFile.replace` → `uploadService.start(..., replace)` → `POST /v1/devices/:id/uploads { replace: true }` → relay `uploadStart.replace` → agent stores it in the upload sidecar (survives resume) and `complete` renames the part over the existing **file** (never a folder → "name (1)"). Keep both = previous behaviour ("name (1)"). Older agents ignore the flag (keep both). e2e step 15 and browser step 27 cover it.
- feature/session-security: **sign-in sessions** (migration `013_create_auth_sessions.sql`). Login/register take `client: 'web'|'app'` (default web). `AuthService.startSession`: web → 1-hour access token, no refresh token (`WEB_SESSION_SECONDS`); app → 24 h access + 7-day refresh; all tokens carry `sid`. `auth/sessions.ts` `isSessionActive(sid)` (DB lookup registered in `AuthService.onModuleInit`, 30 s cache, `forgetSession` on revoke) is checked by `JwtAuthGuard` (401 `SESSION_ENDED`), `OptionalJwtGuard`, `/v1/auth/refresh`, and stream links (`signedStreamUrl` adds `sid` for the user's own links via `sessionClaim`; share links have none). `POST /v1/auth/logout` revokes the session. Tokens without `sid` (issued before this change) are still accepted until they expire. App: `auth.service.ts` sends the client type, stores the refresh token only when given, `signOut()` calls logout on the server, `watchExpiry()`/`checkExpiry()` sign the web out at the deadline and when the app/tab comes back (AppState), `takeSignOutReason()` → sign-in notice; `api.ts` `setTokenRefresher` renews an expired (`TOKEN_EXPIRED`) access token once (shared promise) and repeats the request; startup renews or signs out an expired stored session. Reviewed: every other route is guarded or deliberately public (pairing, share links, server info, signed stream links); the relay verifies device tokens and that the device exists; the agent now warns when its server address is plain http to a non-local host. e2e step 3 covers web/app sessions, refresh and revocation.
- fix/device-remove-reregister: a removed computer couldn't be paired again (duplicate key): devices are soft-deleted but `device_uuid` was UNIQUE over all rows. Migration `014_device_uuid_unique_active.sql` drops that constraint (found by definition) and adds a unique index on active rows only (`WHERE deleted_at IS NULL`). The device card's remove button shows a trash icon (it removes after a confirmation). e2e step 18 pairs the removed computer again with the same device id.
- feature/drag-select: press, hold (300 ms) and drag over files to select a range in the order shown (Google Photos style); dragging back gives items up; starting on a selected item removes the range; auto-scroll near the top/bottom edge; starts selection mode. `utils/dragSelect.ts` (pure: `itemAt`, `dragSelection`, `edgeScrollSpeed`), `components/DragSelect.tsx` `useDragSelect` (RNGH `Gesture.Pan().activateAfterLongPress().runOnJS(true)`; rows report their content position through `CellRendererComponent={drag.Cell}`; grids map x to a column with `{ columns, columnWidth: tileWidth, left: spacing.lg }`; `justDragged()` stops the press/long-press that ends a drag from toggling). Used on the file list, grouped list, icon/thumbnail grids and grouped grids (wrapped in `GestureDetector`); `useScrollJump` exposes `scroller` (offset/viewport, scrollTo). Browser check step 11 drags with the mouse.
- Git: all commits (history rewritten on 2026-12-25, every branch) use Sahil Kumar <sahilsujeet1@gmail.com>, set in the repo's git config. **Commit hashes in this document from before 2026-12-25 15:00 are the old ones**; the pre-rewrite history is backed up in `C:/tmp/pcs-history-before-author-rewrite.bundle`.
- feature/lan-https-health: **health check** `GET /api/v1/health` (public) `{ status: 'ok', serverId, time }`; "Connect to server" (`api.checkServer`) and the Wi-Fi probe use it (falls back to the old 401-on-`/auth/me` check for older servers). **Local https for the https web app**: `main.ts` also serves the API over https on the LAN (`LAN_HTTPS_PORT`, default 3443; `LAN_HTTPS=off` disables) with a self-signed certificate from `modules/server/lan-certificate.ts` (node-forge; SANs = localhost + LAN IPs; kept in `~/.pcs-server/lan-https` or `LAN_CERT_DIR`; regenerated when an address is new). `/v1/server/addresses` lists http then https LAN URLs (https only when the listener runs: `setLanHttpsPort`). Preflights get `Access-Control-Allow-Private-Network` / `-Local-Network` (Chrome PNA/LNA). App on an https page probes only https LAN URLs; until the browser trusts the certificate, `serverRoute.certificateLink()` makes My Devices show a link to open `https://<LAN-IP>:3443/api/v1/health` once and accept it (re-probed when the tab comes back). Needs: Windows Firewall inbound TCP 3443 (and 3001 for phones), and the web app's origin in `CORS_ORIGIN`. e2e uses port 3902, browser check 3914.
- fix/agent-lan-https: an agent pointed at the server's local https address failed with `DEPTH_ZERO_SELF_SIGNED_CERT` and retried forever. `client-service/src/server-tls.ts` `serverTls()`: for an https server URL, trust `PCS_SERVER_CA` (PEM path), or - for local/private hosts - the server's own `~/.pcs-server/lan-https/lan-cert.pem` when on the same computer; verification stays on (address must be in the certificate). Pairing uses `postWithCa` (fetch can't take a CA), the relay WebSocket gets `ca`. Certificate errors print a one-time explanation (use `http://<LAN-IP>:3001`, or set `PCS_SERVER_CA`). Backend: the https listener forwards WebSocket `upgrade` events to the main server, so agents can keep the relay over 3443 too. The e2e agent now runs over `https://127.0.0.1:3902` with `PCS_SERVER_CA`.
- fix/https-certificate-guidance: browsers reject the local https address (`net::ERR_CERT_AUTHORITY_INVALID`) until its self-signed certificate is accepted. On the web, a failed "Connect" to an https address shows how: open `<url>/v1/health` once (Advanced → Proceed), or download the certificate from `GET /api/v1/server/certificate` (public; the PEM the https listener uses, `setLanHttpsPort(port, cert)`; 404 when off) and install it as trusted. From an http page (e.g. localhost:19006) the plain `http://<LAN-IP>:3001` works without any certificate.
- feature/shift-click-select: Windows-style keyboard selection in the file browser (web): click remembers an anchor; Shift+click selects anchor→item (replacing the selection), Ctrl+Shift+click adds the range, Ctrl/Cmd+click toggles one item (starts selection mode). `utils/modifierKeys.ts` tracks Shift/Ctrl from window keyboard/mouse events (item press handlers don't get them); ranges via `dragSelection`. Browser check step 12.
- perf/preview-workers-pregenerate: previews are made in **worker threads** on the agent (`relay/preview-pool.ts` + `preview-worker.ts` + `preview-render.ts`; 2 workers; falls back to the main thread if workers can't start; `Previews.close()` stops them - tests must close instances that render for real, or Jest won't exit). HEIC decoding (heic-convert, JavaScript) no longer blocks the agent's event loop, so video/file streams keep flowing during conversions. **Background thumbnails**: after a `list`, the agent queues the folder's images (320 px; plus 1600 px for HEIC) and makes them one at a time only while no preview is running/waiting and nothing is streaming (`setBusyCheck(() => reads.size > 0)`); a newly listed folder replaces the queue; results go to the preview cache, so tile requests are cache hits. **Switches** (agent env): `PCS_THUMBNAILS=off` (capability flag `no-thumbnails`: links response `thumbnails: false` → the app shows icons; `?preview=320` → 404 `THUMBNAILS_OFF` instead of the original), `PCS_PREVIEWS=off` (flag `no-previews`: originals are sent; HEIC then only shows in Safari), `PCS_PREVIEW_PREGENERATE=off`.
- Process note: merges are now gated on the test output (a `grep` on the summary once let a failing run through: fix/shift-select-hook-order).
- feature/server-change-on-error: when the server can't be reached, My Devices' error page and the file browser's (only for "no answer from the server", not "computer offline": `serverUnreachable` = no response and no error code) show the sign-in screen's `ServerSettings` card; changing the address reloads. Sign out no longer waits for the server: it forgets the session at once and revokes it in the background (5 s, token sent explicitly).
- fix/header-menu-server-computer: header actions on every screen (dropdown on phones); removed server computer can be added back from Add device; My Devices refreshes online status by itself.

### 8.1 Phone backup sync (R22) — later, as the user said
Google Photos–style: on Android/iOS, back up new photos/videos from the gallery to a chosen folder on a computer automatically. Build on uploads: `expo-media-library` to enumerate assets and changes since the last sync (store last sync time + uploaded asset ids on the device), a backup settings screen (destination, Wi-Fi only, while charging, include videos), `expo-background-fetch`/`expo-task-manager` for periodic runs (needs a dev client / EAS build), dedupe by asset id + size, upload into `Year/Month` folders, a backup status card. Run on real devices first (EAS).

### 8.2 Later
1. Deploy over TLS (reverse proxy for HTTPS/WSS); `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGIN`, `APP_URL`, SMTP, `HOST_STORAGE_OWNER`.
2. Run the Android/iOS apps on real devices — the developer runs the app in Expo Go on an iPhone 16 Plus (2026-12-25); a free Xcode build is documented in `docs/IOS_BUILD.md`.
3. Thumbnails/transcoding on the agent; recycle bin for deletes.
4. Agent as an OS service with an installer.
5. Redis for pairing/relay to scale out; server-side session revocation.
6. Remove the legacy modules (§5).
