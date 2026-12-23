# PCS: Context for AI Agents

**Last verified:** 2026-12-23, against running code (`npm run e2e:smoke` passes). Also run manually on the developer's Windows 11 machine (no admin rights, no Docker): `npm run db` + backend + Expo web + agent; the web UI works locally and over the LAN.
**Read this first.** It overrides older docs in the repo root (`PHASE_*`, `SESSION_*`, `*_COMPLETE*`, `SECURITY_AUDIT_REPORT.md`, `PERFORMANCE_OPTIMIZATION_REPORT.md`, `DEPLOYMENT_GUIDE.md`), the body of `.claude/CLAUDE.md`, and `.claude/SPECS.md` where they disagree. Those were written from mocked tests and claimed "100% complete / production ready". That was false.

---

## 1. Product requirements

**Goal:** make storage attached to a user's own PC (Windows, macOS, Linux) reachable securely over the internet from a web or mobile app, without port forwarding or router changes.

| # | Requirement | Status |
|---|---|---|
| R1 | User accounts (sign up, log in, JWT sessions) | ✅ Done |
| R2 | Pair a PC to an account securely | ✅ Done (6-character device code) |
| R3 | Works behind NAT/firewalls, no inbound ports on the PC | ✅ Done (agent dials out over WebSocket) |
| R4 | Detect drives attached to the PC (any OS) and let the owner choose what to share from the app | ✅ Done (Manage shared folders screen; `SHARE_PATHS` still works as fixed shares) |
| R5 | Browse folders remotely | ✅ Done |
| R6 | Download / stream files, resumable (HTTP Range) | ✅ Done (backend); web download in app |
| R7 | Only the owner can access their device | ✅ Done |
| R8 | Optional device password | ✅ Done (unlock token, 1 h) |
| R9 | Revoke a device | ✅ Done (delete → agent disconnected and token rejected) |
| R10 | Open any file in the app; stream video/audio with seeking (like Google Drive) | ✅ Done (web verified in real Chrome; native code paths written and unit-tested, not yet run on a device) |
| R11 | Native (iOS/Android) file saving | ✅ Implemented: download to app cache, then share sheet (`expo-file-system` + `expo-sharing`); not yet run on a device |
| R12 | Write ops: new folder, rename, delete, copy, move, properties (multi-select) | ✅ Done (feature/multi-select-file-ops). Upload is not implemented yet. Delete is permanent (no recycle bin). `PCS_READ_ONLY=true` on the agent disables all changes |
| R13 | Per-file/folder passwords, share links | ❌ Not started (were in the original spec) |
| R14 | Real-time change sync | ❌ Not wired (legacy code exists, unused) |
| R15 | Scale to many backend instances | ❌ Single instance only (in-memory state) |
| R16 | Viewer: previous/next via side buttons, swipe and keys; zoom (pinch, double-tap, wheel, buttons) | ✅ Done (web verified in real Chrome; native gesture code unit-tested) |
| R19 | Register drives/folders from the UI (detected drives + folder picker), persisted on the PC | ✅ Done (feature/ui-share-registration) |
| R18 | File layouts: List / Icons / Thumbnails, chosen once for the whole app | ✅ Done (`state/preferences.ts`, persisted on the device) |
| R17 | Clean, consistent, easy UI across web/Android/iOS | ✅ Design system + redesigned screens (desktop and phone layouts reviewed via screenshots) |

**Security requirements (all enforced):** HTTPS/WSS in production; typed JWTs; the owner check on every device/file call; the agent confines paths to shared roots (symlink/junction-safe); the system drive is not shared unless `INCLUDE_SYSTEM_DRIVE=true`; user files are served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`; error messages from the agent never include local absolute paths; rate limits on auth and pairing endpoints.

---

## 2. Architecture

```
 App (Expo: web/iOS/Android)                 PC agent (client-service, Node)
        │  HTTPS  REST /api/v1/...                    │  outbound WSS
        ▼                                             ▼
 ┌───────────────────── Backend (NestJS, one port, default 3001) ─────────────────────┐
 │ AuthModule  DeviceModule (+RemoteFsController)  RelayModule (/api/v1/relay)       │
 │ DatabaseModule (pg Pool) ── Postgres: users, devices (+ unused legacy tables)      │
 └────────────────────────────────────────────────────────────────────────────────────┘
```

### Request flow for a file download
1. The app calls `GET /api/v1/devices/:id/files/content?root=&path=` with a Bearer access token (and `X-Device-Unlock` if the device is protected).
2. `RemoteFsController` → `DeviceService.assertCanAccess` (owner + unlock) → `RelayRegistry.get(id).openRead()`.
3. `AgentConnection` sends `{t:'req', op:'read', ...}` over the agent's WebSocket.
4. The agent (`RelayAgent` → `FsHandler` → `resolveInsideRoot`) replies `res` (metadata), then binary frames, then `end`.
5. The backend pipes the bytes to the HTTP response. Flow control: the backend sends `pause`/`resume` when the HTTP client is slow, and the agent also pauses on its own socket buffer. If the client disconnects, the backend sends `cancel`.

### Relay protocol
Source of truth: `backend/src/modules/relay/relay.protocol.ts`. An identical copy lives at `client-service/src/relay/relay.protocol.ts`, so **edit both**.
- Text frames: JSON. Server→agent: `req` (op `drives` | `list` | `read` | `detect` | `localList` | `addShare` | `removeShare` | `mkdir` | `rename` | `delete` | `copy` | `move` | `stat`), `cancel`, `pause`, `resume`. Operation fields must never be named `id` (that is the request id in the envelope; `removeShare` uses `shareId` for this reason). Agent→server: `res` (ok/data or error), `end`, `err`.
- Binary frames: the 36-byte ASCII request id (a UUID) followed by the payload.
- Error codes: `NOT_FOUND`, `FORBIDDEN_PATH`, `NOT_A_DIRECTORY`, `NOT_A_FILE`, `UNKNOWN_ROOT`, `RANGE_NOT_SATISFIABLE`, `BAD_REQUEST`, `ALREADY_EXISTS` (409), `INVALID_NAME` (400), `READ_ONLY` (403), `INTERNAL`. File operations use a 10-minute relay timeout (`AgentConnection.request(op, timeoutMs)`). The backend adds `DEVICE_OFFLINE` and `TIMEOUT`. HTTP mapping is in `devices/device-errors.ts`.
- Agent auth: header `Authorization: Bearer <device token>` on the upgrade request. The gateway also checks that `devices.deleted_at IS NULL`. Close code 4000 = replaced by a newer connection; 4001 = device removed (the agent stops and clears its token).
- Liveness: the server pings every 30 s. The agent reconnects with exponential backoff (1 s to 60 s, with jitter).

### File viewing and streaming
- Media elements (`<video>`, `<audio>`, `<img>`, PDF iframe), native players and downloads can't send `Authorization`, so the app first calls `POST files/link` and gets a **signed, file-scoped URL** (4 h). The browser or player then requests byte ranges from it; each Range becomes a relay `read`, so playback starts at once and seeking doesn't fetch the whole file. Leaving or seeking cancels the in-flight read on the agent.
- Shared streaming code: `backend/src/modules/devices/file-stream.ts` (headers, Range, cancel). `Content-Security-Policy: sandbox` is only sent for scriptable types (html/svg/xml/…), because sandboxing breaks Chrome's PDF viewer. `nosniff` and `Cache-Control: private, max-age=300` are always sent.
- No server-side transcoding: formats the platform's player can't decode (e.g. some AVI/WMV/HEVC files) show a fallback (open in another app / download). Agent-side ffmpeg → HLS would be the next step.

| Kind (`frontend/src/utils/fileKind.ts`) | Web | Android | iOS |
|---|---|---|---|
| video, audio | `expo-av` Video → HTML5 `<video>` | `expo-av` (ExoPlayer) | `expo-av` (AVPlayer) |
| image | RN `<Image>` | same | same |
| pdf | `<iframe>` (browser viewer), `PdfViewer.web.tsx` | fallback → share sheet (Android WebView can't render PDFs) | `react-native-webview` |
| docx | `docx-preview` in page, `DocxViewer.web.tsx` (links sanitized) | fallback → share sheet | fallback → share sheet |
| text/code (incl. html/svg as source) | fetch first 512 KB, `<Text>` | same | same |
| other | Open in new tab / Download | Open in another app (share sheet) / Download | same |

**Viewer navigation and zoom (FileViewerScreen):** the browser passes the folder's files (`folder`, `files[{name,size}]`, `index`), so the viewer moves between them with side arrow buttons, a horizontal swipe (react-native-gesture-handler Pan, single pointer, disabled while zoomed and for text/docx/pdf whose content scrolls or captures input), and ←/→ keys on web (+/−/0 zoom, Esc closes). Neighbouring files' links are preloaded and images prefetched. Zoom: `ZoomableImage` (pinch, double-tap, mouse wheel, pan when zoomed, 1–5×), TextViewer font scaling and DocxViewer CSS zoom (0.5–3×), all driven by the top-bar +/− buttons. The viewer hides the stack header and draws its own dark top bar using safe-area insets.

**File layouts:** `useFileLayout()` in `frontend/src/state/preferences.ts` is an app-wide preference (AsyncStorage key `pcs.fileLayout`; all mounted screens update together). FileBrowser renders a list (`FileListItem`/`FolderItem`) or a responsive grid of `FileTile`s (`numColumns` from window width; the FlatList `key` changes with the column count). In Thumbnails, image tiles load real images through one `files/links` batch request per folder (cached in `fileService`); videos show a play badge; other types show their type icon. There are no server-side thumbnails yet, so full images are downscaled by the client.

**Design system:** `frontend/src/theme.ts` (colours, spacing, radius, shadow; boxShadow on web, elevation/shadow* on native) plus `components/ui/` (`Button`, `TextField` with password reveal, `EmptyState`, `FileIcon` coloured type tiles, `Screen` max-width container). Icons come from `@expo/vector-icons` (Ionicons). App root: `GestureHandlerRootView` + `SafeAreaProvider`; `frontend/index.js` imports `react-native-gesture-handler` first, as required on native. Jest mocks Ionicons, safe-area and gesture handler (`jest.setup.js`, `jest.config.js` setupFiles).

Platform-specific files use React Native's `.web.tsx` convention (webpack resolves `.web.tsx` first; Metro and Jest use `.tsx`). The download overlay and progress live in `src/hooks/useFileTransfer.tsx`.

### Pairing flow (device-code style)
1. Agent → `POST /api/v1/devices/register-init` `{deviceName, deviceType, deviceUuid}` (no auth) → `{registrationCode, registrationToken, expiresIn: 3600}`.
2. User → `POST /api/v1/devices/register-confirm` `{registrationCode, deviceName?, devicePassword?}` (JWT) → inserts the `devices` row.
3. Agent polls `POST /api/v1/devices/register-status` `{registrationToken}` every 3 s → `{status:'pending'}`, then `{status:'confirmed', deviceId, deviceToken}` **once**. Expired or already collected → 410.
4. Pending pairings are held in memory (`PairingStore`). Codes come from `crypto.randomInt` over the vowel-free alphabet `BCDFGHJKMNPQRSTVWXYZ23456789`.

### Tokens (`backend/src/modules/auth/tokens.ts`)
HS256 with `JWT_SECRET` (required when `NODE_ENV=production`; `main.ts` fails fast without it). Each token has a `type` claim, and `verifyToken(token, expectedType)` rejects any other type.

| type | sub | lifetime | used for |
|---|---|---|---|
| access | userId | 24 h | API Bearer |
| refresh | userId | 7 d | `/auth/refresh` only |
| registration | pairingId | 1 h | agent polling |
| device | deviceId | 365 d | relay connection (revoked by deleting the device) |
| device-unlock | userId (+`deviceId` claim) | 1 h | `X-Device-Unlock` header |
| file-access | userId (+`deviceId`,`root`,`path`) | 4 h | signed stream links in URLs (media elements can't send headers) |

---

## 3. API reference (all under `/api`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/v1/auth/register` | – | 201 `{userId,email,username,token,refreshToken}`; limit 3/min |
| POST | `/v1/auth/login` | – | `{token,refreshToken,expiresIn}`; limit 5/min |
| POST | `/v1/auth/refresh` | refresh token in body | `{token,expiresIn}` |
| POST | `/v1/auth/logout` | access | client-side only (no server revocation) |
| GET | `/v1/auth/me` | access | user from DB |
| POST | `/v1/devices/register-init` | – | agent; limit 10/min |
| POST | `/v1/devices/register-status` | – | agent; limit 60/min |
| POST | `/v1/devices/register-confirm` | access | limit 10/min |
| GET | `/v1/devices` | access | `[{id,name,type,isActive,isPasswordProtected,lastSeenAt,createdAt}]`; `isActive` = agent connected now |
| GET/PUT/DELETE | `/v1/devices/:id` | access | UUID validated; 404 missing / 403 not owner |
| POST | `/v1/devices/:id/unlock` | access | `{password}` → `{unlockToken,expiresIn}`; 403 wrong; limit 10/min |
| GET | `/v1/devices/:id/drives` | access (+unlock) | `{drives:[{id,name,totalBytes,freeBytes,path,source}]}`; `source` is `env` (SHARE_PATHS) or `ui` |
| GET | `/v1/devices/:id/shared-folders` | access (+unlock) | `{shared: Drive[], detected: [{path,name,kind:'drive'|'folder',isSystem,shared,totalBytes,freeBytes}]}` |
| POST | `/v1/devices/:id/shared-folders` | access (+unlock) | `{path, name?}` → `{shared}`; 404 missing folder, 400 duplicate/file |
| DELETE | `/v1/devices/:id/shared-folders/:shareId` | access (+unlock) | → `{shared}`; 400 for SHARE_PATHS shares |
| POST | `/v1/devices/:id/files/mkdir` | access (+unlock) | `{root, path, name}` → `{name}`; 409 exists, 400 invalid name |
| POST | `/v1/devices/:id/files/rename` | access (+unlock) | `{root, path, newName}` → `{name}`; 409 clash; share root refused |
| POST | `/v1/devices/:id/files/delete` | access (+unlock) | `{root, paths[≤1000]}` → `{deleted}` (permanent, recursive) |
| POST | `/v1/devices/:id/files/copy` | access (+unlock) | `{root, paths, destRoot, destPath}` → `{names}`; clashes become `name (1).ext`; folder into itself → 400 |
| POST | `/v1/devices/:id/files/move` | access (+unlock) | same as copy; across disks = copy + delete |
| POST | `/v1/devices/:id/files/stat` | access (+unlock) | `{root, paths}` → `{files, folders, totalBytes, truncated, items[]}` (recursive, bounded to 200k entries / 20 s) |
| GET | `/v1/devices/:id/local-folders?path=` | access (+unlock) | folder picker: `{path, parent, folders:[{name,path}], truncated}`; `''` = drives + home |
| GET | `/v1/devices/:id/files?root=&path=` | access (+unlock) | `{path,entries:[{name,type,size,modifiedAt}],truncated}`; max 5000 entries, folders first |
| GET | `/v1/devices/:id/files/content?root=&path=&download=1` | access (+unlock) | bytes; `Range` → 206; 416 if unsatisfiable |
| POST | `/v1/devices/:id/files/links` | access (+unlock) | `{root, paths[≤500]}` → `{links:{path:url}, expiresIn}`; batch for thumbnails |
| POST | `/v1/devices/:id/files/link` | access (+unlock) | `{root,path}` → `{url:'/v1/files/stream/<token>/<name>', expiresIn:14400}` |
| GET | `/v1/files/stream/:token/:name[?download=1]` | token in URL | same streaming as `content`; Range/206; ownership re-checked per request; 401 `INVALID_LINK` |
| WS | `/v1/relay` | device token | agent only |

`root` is an opaque drive id (base64url of the absolute path on the PC). `path` is relative to it and always uses `/`. Offline device → 503 `DEVICE_OFFLINE`; agent timeout (30 s) → 504.

---

## 4. Codebase map

npm workspaces: `backend`, `client-service`, `frontend`. Dependencies are hoisted to the root `node_modules` (see the gotchas in §7).

### backend/ (NestJS 10, TypeScript, Postgres via `pg`)
- `src/main.ts`: loads dotenv, asserts the JWT secret, global prefix `api`, CORS from `CORS_ORIGIN` (comma list), shutdown hooks.
- `src/app.module.ts`: DatabaseModule, AuthModule, RelayModule, DeviceModule. **StorageModule is intentionally not mounted.**
- `src/database/`: `DatabaseService.query()` → rows, `queryOne()` → row|null. A global module.
- `src/modules/auth/`: `auth.service.ts` (bcrypt cost 12, password policy), `auth.controller.ts`, `jwt-auth.guard.ts` (sets `req.user = {userId}`), `tokens.ts`.
- `src/modules/devices/`: `device-registration.service.ts` (pairing), `pairing.store.ts`, `device.service.ts` (CRUD, unlock, `assertCanAccess`), `device.controller.ts`, `remote-fs.controller.ts`, `device-errors.ts`, `http-range.ts`, `mime.ts`, `device.types.ts`.
- `src/modules/relay/`: `relay.protocol.ts`, `agent-connection.ts` (request multiplexing, streams, backpressure), `relay.registry.ts` (deviceId → connection), `relay.gateway.ts` (upgrade handling, auth, ping, `devices.is_active` / `last_seen_at` updates).
- `src/common/`: `@RateLimit` decorator plus an in-memory `RateLimitInterceptor` (key = controller.handler:ip).
- `migrations/*.sql` + `scripts/migrate.js` (records applied files in `schema_migrations`; each file runs in its own transaction). Used: `001_users`, `003_devices`. The rest (tunnel_configurations, drives, folders, files, sessions) are legacy and unused.
- Tests: `tests/unit/*`, `tests/integration/*` (Jest + ts-jest + supertest). `relay.spec.ts` runs a real HTTP server and real WebSocket with a fake agent and a mocked DB.

### client-service/ (the PC agent, Node ≥ 20)
- `src/index.ts`: entry point. Lists shares, pairs on first run (prints the code), then starts `RelayAgent`. On 401 or 4001 it clears its config and exits with code 2.
- `src/agent-config.ts`: `~/.pcs-agent/config.json` (mode 600): `{deviceUuid, serverUrl, deviceId, deviceToken}`.
- `src/pairing.ts`: register-init and polling, using global `fetch`.
- `src/relay/relay-agent.ts`: WebSocket client, reconnection, request handling, flow control.
- `src/relay/fs-handler.ts`: `drives()`, `list()`, `read(range)`.
- `src/relay/file-ops.ts`: `FileOps` (mkdir, rename, remove, copy, move, stat). Every path goes through `resolveInsideRoot`; a share's own root can't be renamed or deleted; `validateName()` rejects separators, Windows-forbidden characters and reserved names, and trailing dots/spaces; no overwrites (`uniqueTarget` adds " (1)"); refuses copying/moving a folder into itself; case-only renames are allowed; `readOnly` option (env `PCS_READ_ONLY=true`).
- `src/relay/safe-path.ts`: `resolveInsideRoot`, which rejects `..`, drive letters, and NUL, and re-checks after `realpath`.
- `src/relay/shares.ts`: `ShareResolver`. Shares = `SHARE_PATHS` (source `env`, fixed) + folders registered from the app (source `ui`, saved in `~/.pcs-agent/config.json` under `shares`). **Nothing is shared automatically.** `detect()` offers drives (Windows A:–Z:, macOS `/` + `/Volumes/*`, Linux `/` + `/media`, `/run/media`, `/mnt`; the system drive is flagged) and common home folders (Desktop, Documents, Downloads, Music, Pictures, Videos, Movies). `listLocalFolders()` powers the app's folder picker (folder names only). `add()` validates absolute, existing directories and rejects duplicates; `remove()` refuses `env` shares. Capacity comes from `fs.statfs`.
- Env: `PCS_SERVER_URL` (default `http://localhost:3001`), `SHARE_PATHS` (optional fixed shares), `PCS_AGENT_CONFIG`. `INCLUDE_SYSTEM_DRIVE` was removed: the system drive is offered in the app with a warning instead.
- Tests: `__tests__/*.spec.ts` (`testMatch` only covers `__tests__`; `tests/` is NOT run).

### frontend/ (Expo SDK 49, React Native 0.72, react-navigation stack)
- `src/App.tsx`: auth gate driven by `authService.onSessionChange`. Screens: Login | DeviceList, FileBrowser, AddDevice.
- `src/services/api.ts`: axios instance. Base URL from `EXPO_PUBLIC_API_URL`; otherwise, in a browser, `<page protocol>//<page hostname>:3001/api` (so LAN devices reach the PC's backend), falling back to `http://localhost:3001/api`. Bearer interceptor; a 401 on a non-auth call logs out. Exports `errorMessage()` and `errorCode()`.
- `src/services/auth.service.ts`, `device.service.ts` (keeps unlock tokens in memory), `file.service.ts` (`getDrives`, `list`, `downloadFile` with progress and AbortSignal; on web it saves through an `<a download>`).
- Multi-select (FileBrowserScreen): long-press or **Select** starts selection; taps toggle; checkboxes in all layouts (`ui/Checkbox`); web Esc clears and Ctrl/Cmd+A selects all. `SelectionBar` actions: Download (files), Copy to, Move to (`DestinationPickerModal`, same computer), Rename (one item, `TextPromptModal` pre-selects the name without its extension), Properties (`PropertiesModal`), Delete (confirm). Toolbar also has **New folder**. Results show in a status banner (`status-banner`).
- `src/screens/ManageSharesScreen.tsx` + `components/FolderPickerModal.tsx`: choose what a computer shares (shared now / on this computer / choose another folder). Opened from the drives view's **Manage** button or the empty state. `utils/confirm.ts` has cross-platform confirm/notify helpers.
- `src/screens/`: `LoginScreen` (sign in / sign up toggle), `DeviceListScreen` (long-press to remove, Sign out in the header), `AddDeviceScreen` (pairing code), `FileBrowserScreen` (drive → path segments, breadcrumb ids are depth indexes, lock screen, offline banner; tap a file → `FileViewer`, ↓ → download), `FileViewerScreen` (picks a viewer by `fileKind`; falls back on player/preview errors).
- `src/components/viewers/`: `MediaPlayer`, `ImageViewer`, `TextViewer`, `PdfViewer(.web)`, `DocxViewer(.web)`, `FallbackViewer`.
- `src/services/file.service.ts`: also `getStreamUrl()` (cached signed links), `download()`, `openExternally()`. Web uses an anchor or new tab; native uses `createDownloadResumable` + `Sharing.shareAsync`.
- `src/components/`: `DeviceCard`, `FolderItem`, `FileListItem` (take relay `Entry` objects), `BreadcrumbNav`, `PasswordModal`, `DownloadProgress`.
- Tests: `__tests__/screens/*.spec.tsx` (jest-expo + @testing-library/react-native).

### Root
- `scripts/local-db.mjs` (`npm run db`): persistent local Postgres via embedded-postgres (no install or admin rights; data in `.local/pgdata`, gitignored). Applies migrations on start. Port via `PCS_DB_PORT`. The developer's Windows machine has no Docker engine and no admin rights, so this is the supported local database.
- `scripts/e2e-smoke.mjs`: the full-system test (embedded Postgres with UTF-8 initdb, migrations, backend and agent via ts-node, 10 checks).
- `CURRENT_PROJECT_STATUS.md`: a human-readable status summary.
- Root scripts: `db`, `dev:backend`, `dev:frontend` (Expo web), `agent`, `migrate`, `e2e:smoke`.

---

## 5. Change log: 2026-12-23 session (branch `feature/websocket-relay`)

**Audit findings that were fixed**
1. Services used `private db: any = {}` → `DatabaseService` injected.
2. `JwtGuard` always returned `true` (in both auth and device controllers) → `JwtAuthGuard`.
3. Refresh tokens were accepted as access tokens → typed tokens.
4. Routes were double-prefixed (`/api/api/v1`) → controllers use `v1/...`.
5. No tunnel; the backend served files from its own disk → relay (RelayModule, RemoteFsController, agent `src/relay/*`).
6. Registration needed a nonexistent Redis store, so confirmation always failed → `PairingStore` plus the device-code flow. The unauthenticated heartbeat endpoint was removed; the relay connection is the heartbeat.
7. `Math.random()` pairing codes → `crypto.randomInt`.
8. Migrations: 002 (sessions) referenced `devices` before it existed → renamed to 008. Its partial index on `CURRENT_TIMESTAMP` was invalid → removed. `DROP TABLE` lines removed from 001 and 008.
9. The rate limiter shared one budget per IP across all endpoints, and its timer kept processes alive → per-endpoint key, `unref()`.
10. `tsconfig` `ignoreDeprecations: "6.0"` broke TypeScript 5.9 → removed (backend, client-service).
11. The agent entry watched `/` recursively and never connected → rewritten.
12. Frontend: login navigated to a route that doesn't exist while signed out; the base URL used port 3000; there was no sign-up; it called endpoints that don't exist; the status badge text was invisible → fixed.
13. Frontend tests had never run → added `babel.config.js`, the jest-expo preset, `react-test-renderer@18.2.0`, and moduleNameMapper pins for react/react-native.
14. `main.ts` didn't load `.env` → `import 'dotenv/config'`.

**Dependencies added:** backend `ws`; dev `@types/pg`, `@types/ws`, `embedded-postgres`. Frontend dev: `jest-expo@~49`, `react-test-renderer@18.2.0`.

**Deliberately left alone (legacy, unused):** `backend/src/modules/storage/*` (its `file-access.service.ts` also has an **uncommitted pre-session edit that was not committed**, so its test fails), `backend/src/modules/sync/*`, `client-service/src/services/{tunnel-client,file-system-monitor,event-queue,device-discovery.service}.ts` (device-discovery is excluded from the agent's tsconfig because it never compiled), and `frontend/src/services/websocket.service.ts`. Removing them is pending the owner's decision.

---

### Later commits on the same branch

| Commit | Summary |
|---|---|
| `5b90078` | Runs locally on Windows 11 without Docker or admin rights (`npm run db`); fixed the blank web page (duplicate React; npm `overrides` + dedupe); LAN access (API host derived from the page host) |
| `0529896` | Open any file in the app: signed stream links (`POST files/link`, `GET files/stream/:token/:name`), Range streaming for video/audio, per-platform viewers, native download + share sheet; fixed EXPO_PUBLIC_* being ignored on web |
| `5e03288` (merge `dc9ac0a`) | File layouts: List / Icons / Thumbnails, app-wide; batch link endpoint for thumbnails |
| `777f9b2` + `76fa371` (merge `cd526f8`) | Register drives/folders from the app; agent persists shares; folder picker |
| feature/multi-select-file-ops (merge into dev) | Multi-select; copy, move, rename, delete, new folder, properties |
| `e28be6b` | UI/UX redesign with a design system and Ionicons; viewer previous/next (buttons, swipe, keys) and zoom (pinch, double-tap, wheel, +/−); Android back goes up a folder; device removal via a visible ⋮ menu |

## 6. Test status and how to run

| Command | Result (2026-12-23) |
|---|---|
| `cd backend && npx jest` | 147 pass. `file-access.spec` fails (legacy, see §5). One `sync.spec` debounce test is flaky under parallel load (34/34 when run alone with `--forceExit`) |
| `cd client-service && npx jest` | 187 pass. 4 fail in `tunnel-client.spec` (legacy) |
| `cd frontend && npx jest` | 69/69 pass |
| `npx tsc --noEmit -p backend` / `client-service` / `frontend` | clean |
| `npm run e2e:smoke` | all 13 checks pass (about 2 min): sharing a folder from the app, persistence across an agent restart, and file operations on real files |
| Real-browser UI check (headless Chrome + puppeteer-core, kept outside the repo in `C:/tmp/pcs-browser-check/check.mjs`) | 15 checks: sign-in through the UI; zoom (button, wheel, reset); swipe, ←/→ key and arrow-button navigation; video/audio play and seek via Range; PDF, .docx, text; download; no page errors. The download step is occasionally flaky in headless Chrome (the request is sent correctly) |

Local run: see "Running it locally" in `CURRENT_PROJECT_STATUS.md` (Postgres → `npm run migrate` → `npm run dev:backend` → `SHARE_PATHS=... npm run agent` → `npm run dev:frontend`).

---

## 7. Gotchas for agents

- **EXPO_PUBLIC_* on web:** Expo 49's webpack config exposes no `EXPO_*` env vars (only `CI`). `frontend/webpack.config.js` injects `EXPO_PUBLIC_*`; without it `EXPO_PUBLIC_API_URL` is silently ignored on web. Metro (native) supports these natively.
- **Native builds (Android/iOS):** set `EXPO_PUBLIC_API_URL` to an **HTTPS** backend for release builds; Android blocks cleartext HTTP and iOS ATS blocks it by default. In dev (Expo Go / dev client), `api.ts` derives the backend from `Constants.expoConfig.hostUri` (the dev machine's IP) on port 3001. Native modules added: `expo-av`, `react-native-webview` (pinned 13.2.2), `expo-file-system`, `expo-sharing`, `expo-constants`, `expo-web-browser`, all at SDK 49 versions; keep them matched to `expo/bundledNativeModules.json`. Jest mocks for them are in `frontend/jest.setup.js`.
- **Single React copy:** root `package.json` `overrides` pin react 18.2.0, react-dom 18.2.0 and react-native 0.72.10 (the Expo 49 versions). Without them npm auto-installs newer copies as peers and the web app goes blank ("Invalid hook call"). After changing frontend dependencies, run `npm install` and then `npm dedupe`, and check that `find node_modules -path '*node_modules/react/package.json'` finds only one. `frontend/webpack.config.js` and `frontend/jest.config.js` also pin imports to the resolved copy as a safety net.
- **npm 11 blocks install scripts.** bcrypt and sqlite3 prebuilt binaries are already present. New native deps may need `npm install-scripts approve`.
- **Windows paths:** use `fs.realpathSync.native` in tests (8.3 short names such as `SAHILK~1`). The agent compares paths case-insensitively on win32 and darwin.
- **Embedded Postgres on Windows** defaults to WIN1252. Always pass `initdbFlags: ['--encoding=UTF8', '--locale=C']`.
- **Nest testing:** override `@UseInterceptors(RateLimitInterceptor)` with `.overrideInterceptor(...)`, not `.overrideProvider`. Test modules that use DeviceModule must import `DatabaseModule` before overriding `DatabaseService`. Integration tests must call `app.setGlobalPrefix('api')`.
- **LAN access:** the backend and Expo web listen on 0.0.0.0. `CORS_ORIGIN` must list each origin used (e.g. `http://192.168.x.y:19006`). The developer's Wi-Fi profile is "Public" and they lack admin rights, so firewall changes need IT.
- **External services:** none besides Postgres. Redis/Sish appear only in comments and legacy files.
- **Single-instance state:** `PairingStore` and `RelayRegistry` are in memory. Don't run several backend replicas without Redis and sticky routing.
- **Keep the protocol files in sync** between backend and client-service.
- **Project conventions:** TDD (write tests first, GIVEN/WHEN/THEN comments in older specs), file header doc comments, custom domain error classes mapped to HTTP in one place, strict TypeScript (`noUnusedLocals` etc.).

---

## 8. Next work (priority order)

1. Deploy the backend over TLS (reverse proxy for HTTPS and WSS upgrades); set `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGIN`, `DATABASE_SSL`.
2. Run and verify the Android/iOS apps on real devices (EAS build or dev client); the native viewer and download paths are unit-tested only.
3. Optional server-side transcoding (agent ffmpeg → HLS) for codecs browsers/phones can't play; thumbnails for images and videos.
4. Package the agent as an OS service with an installer (Windows service / launchd / systemd).
5. Redis-backed pairing store and relay routing for horizontal scaling.
6. Server-side session revocation (the `sessions` table exists but is unused).
7. Remove the legacy modules (§5) and their tests.
8. Optional: write operations, share links, per-folder passwords.
