# PCS: Context for AI Agents

**Last verified:** 2026-12-24 against running code: `npm run e2e:smoke` 14/14, real-browser UI check (see §6), and all unit suites. Also used manually on the developer's Windows 11 machine.
**Read this first.** It overrides older docs in the repo root (`PHASE_*`, `SESSION_*`, `*_COMPLETE*`, `SECURITY_AUDIT_REPORT.md`, `PERFORMANCE_OPTIMIZATION_REPORT.md`, `DEPLOYMENT_GUIDE.md`, `HEALTH_CHECK.md`, `RUNNING_LOCALLY.md`, `START_HERE.txt`, …), the body of `.claude/CLAUDE.md`, and `.claude/SPECS.md` where they disagree. Those older files were written from mocked tests and claimed "100% complete / production ready", which was false.

---

## 0. Start here (session handoff)

### What this is
A personal cloud: a **PC agent** on Windows/macOS/Linux makes the drives and folders the owner chooses reachable through a **backend** relay (works behind NAT), from a **React Native app** (web today; Android/iOS from the same code later).

### Branches and workflow (follow this)
- `master`: the old September state, untouched. `dev`: the integration branch; everything verified is merged here.
- Every feature gets its own branch from `dev` (`feature/<name>`), is verified, then merged with `git merge --no-ff feature/<name> -F <message file>` (`git merge` can't read `-F -` from stdin on this machine). Commit messages: a conventional prefix (`feat(...)`, `fix:`, `docs:`) plus a detailed body (what, why, verification). End commits with the attribution line from the system reminder (`Co-Authored-By: ...`).
- No git remote is configured; nothing is pushed.
- Before committing, check that no `.env`, `.local/pgdata` or `web-build` files are staged.
- Update this file and `CURRENT_PROJECT_STATUS.md` with every feature.

### The developer's environment (important constraints)
- Windows 11, Git Bash, Node 26 (nvm also has 18). **No admin rights, no Docker engine.** Wi-Fi network profile is "Public" (inbound firewall changes need IT).
- Local database: `npm run db` (embedded Postgres in `.local/pgdata`, port 5432, user `pcs_user` / `pcs_password`, db `pcs_dev`).
- The developer runs four terminals: `npm run db`, `npm run dev:backend`, `npm run dev:frontend` (Expo web on 19006), `npm run agent`. **`ts-node` and webpack don't reload server code**: after pulling changes, the backend and agent must be restarted. Two safeguards exist since 2026-12-24: the backend applies pending migrations on startup, and an out-of-date agent produces a clear "restart the agent" error (§2 capabilities).
- `backend/.env`: `DATABASE_URL`, `JWT_SECRET`, `PORT=3001`, `CORS_ORIGIN` (includes `http://localhost:19006` and the LAN origin). `client-service/.env`: `PCS_SERVER_URL`, optional `SHARE_PATHS`.
- Python is available for scripted edits; prefer writing edit scripts to files (e.g. `C:/tmp/pcs-edits/*.py`), because long inline heredocs with quotes or backslashes often break in Git Bash.

### How to verify a change (do all that apply)
1. Type-check: `npx tsc --noEmit -p backend` / `-p client-service` / `-p frontend` (run inside each package).
2. Unit/integration tests: `npx jest` in `backend` (relay tests: `tests/integration/relay.spec.ts`), `client-service`, `frontend`.
3. Full system: `npm run e2e:smoke` (embedded Postgres + backend + agent; ~2–3 min; uses ports 54331/3901).
4. Real browser: `node C:/tmp/pcs-browser-check/check.mjs` (outside the repo; puppeteer-core in that folder; builds the web app with `expo export:web`, serves it through `spa-server.mjs`, drives headless Chrome; screenshots in `C:/tmp/pcs-browser-check/shots`; ~7 min; ports 54344/3913/19039). Use it for any UI change and add steps for new flows.
5. Don't use the developer's running servers (3001/19006/5432) for tests.

### Status in one line
Done: relay, auth, pairing, browsing/streaming, viewer (zoom, prev/next), layouts, shared folders from the app, multi-select file operations, share links with access control, design system. **Next: (1) storage devices registered from the UI with hot-plug detection and per-drive passwords; (2) Google Drive–style uploads (chunked, parallel, pause/resume/cancel, progress + history, gallery upload on phones).** Design notes for both are in §8.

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
| R20 | **Storage devices** (internal/external disks) registered from the UI and linked to the account, hot-plug detection, register from Add Device, optional per-drive password; `SHARE_PATHS` paths also listed | ⏳ next (§8.1) |
| R21 | **Uploads** like Google Drive: files and folders to the current path, fast (chunked, parallel), pause/resume/cancel, progress view + history, gallery photos/videos on phones | ⏳ next (§8.2) |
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
- Text frames are JSON. Server→agent: `req` (ops `drives` `list` `read` `detect` `localList` `addShare` `removeShare` `mkdir` `rename` `delete` `copy` `move` `stat`), `cancel`, `pause`, `resume`. Agent→server: `res`, `end`, `err`. **Operation fields must never be named `id`** (that is the envelope's request id; `removeShare` uses `shareId`).
- Binary frames (agent→server only so far): 36-byte ASCII request id + payload.
- **Capabilities:** on connect the agent sends `x-pcs-agent-capabilities: <comma list of ops>` (`CAPABILITIES_HEADER`). Agents without it are treated as `LEGACY_OPERATIONS` (`drives,list,read`). `AgentConnection.send()` rejects ops the agent doesn't support with `AGENT_OUTDATED` → HTTP 409 "restart the agent". **When adding an op:** add it to the protocol union (both copies), `SUPPORTED_OPERATIONS` in `relay-agent.ts`, the agent handler, and the fake agent's `ALL_OPERATIONS` in `relay.spec.ts`.
- Error codes: `NOT_FOUND`, `FORBIDDEN_PATH`, `NOT_A_DIRECTORY`, `NOT_A_FILE`, `UNKNOWN_ROOT`, `RANGE_NOT_SATISFIABLE`, `BAD_REQUEST`, `ALREADY_EXISTS` (409), `INVALID_NAME` (400), `READ_ONLY` (403), `INTERNAL`; backend adds `DEVICE_OFFLINE` (503), `TIMEOUT` (504), `AGENT_OUTDATED` (409). Mapping: `devices/device-errors.ts`. File operations use a 10-minute relay timeout (`request(op, timeoutMs)`), others 30 s.
- Agent auth: `Authorization: Bearer <device token>` on upgrade; the device must not be deleted. Close 4000 = replaced by a newer connection; 4001 = device removed (agent clears its token and exits).
- Liveness: server pings every 30 s; agent reconnects with backoff (1–60 s, jitter).

### File viewing
- Media elements and native players can't send `Authorization`, so they use **signed, file-scoped URLs** (4 h). Each seek becomes a Range request → relay `read`.
- `backend/src/modules/devices/file-stream.ts` holds the shared streaming code (headers, Range, cancel, CSP sandbox only for html/svg/xml so Chrome's PDF viewer works, `Cache-Control: private, max-age=300`).
- No transcoding: formats the player can't decode show a fallback (open in another app / download).

| Kind (`utils/fileKind.ts`) | Web | Android | iOS |
|---|---|---|---|
| video, audio | `expo-av` → HTML5 `<video>` | ExoPlayer | AVPlayer |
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
| file-access | userId (+`deviceId`,`root`,`path`; shares add `shareId`,`dl`) | 4 h | signed stream URLs |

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
| GET | `/v1/devices` | access | `[{id,name,type,isActive,isPasswordProtected,lastSeenAt,createdAt}]` |
| GET/PUT/DELETE | `/v1/devices/:id` | access | 404 missing / 403 not owner |
| POST | `/v1/devices/:id/unlock` | access | `{password}` → `{unlockToken,expiresIn}`; 10/min |
| GET | `/v1/devices/:id/drives` | access (+unlock) | `{drives:[{id,name,totalBytes,freeBytes,path,source}]}`; source `env`/`ui` |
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
| WS | `/v1/relay` | device token | agent only |

`root` is an opaque id (base64url of the absolute path on the PC); `path` is relative to it and uses `/`.

---

## 4. Codebase map

npm workspaces `backend`, `client-service`, `frontend`; dependencies hoisted to the root `node_modules` (§7).

### backend/ (NestJS 10, TypeScript, pg)
- `src/main.ts`: dotenv, JWT secret check, **applies pending migrations on startup** (`scripts/migrate.js`; opt out `AUTO_MIGRATE=false`), prefix `api`, CORS from `CORS_ORIGIN`.
- `src/app.module.ts`: DatabaseModule, AuthModule, RelayModule, DeviceModule, SharingModule. **StorageModule (legacy) is not mounted.**
- `src/database/database.service.ts`: `query()` rows, `queryOne()` row|null.
- `src/modules/auth/`: `auth.service.ts`, `auth.controller.ts`, `jwt-auth.guard.ts`, `optional-jwt.guard.ts` (share links), `tokens.ts`.
- `src/modules/devices/`: `device-registration.service.ts`, `pairing.store.ts`, `device.service.ts` (CRUD, unlock, `assertCanAccess`, `assertOwnsDevice`), `device.controller.ts`, `remote-fs.controller.ts` (drives, listing, content, links, shared folders, local folders, file operations; exports `signedStreamUrl`, `validateLocation`, `validateFile`), `file-stream.ts`, `file-stream.controller.ts`, `device-errors.ts`, `http-range.ts`, `mime.ts`.
- `src/modules/relay/`: `relay.protocol.ts`, `agent-connection.ts` (multiplexing, streams, backpressure, capabilities), `relay.registry.ts`, `relay.gateway.ts`.
- `src/modules/sharing/`: `sharing.service.ts`, `sharing.controller.ts` (`SharesController`, `SharedController`), `mail.service.ts`, `share-access.ts` (`assertShareActive`, `cleanSubPath`), `sharing.types.ts`.
- `migrations/`: used `001_users`, `003_devices`, `009_file_shares`; `004–008` are legacy/unused but applied. `scripts/migrate.js` records applied files in `schema_migrations`.
- Tests: `tests/unit/*`, `tests/integration/*`. `relay.spec.ts` = real HTTP + WebSocket with a fake agent and mocked DB.

### client-service/ (the PC agent)
- `src/index.ts`: lists shares, pairs on first run, starts `RelayAgent` with `FsHandler` + `FileOps`; `PCS_READ_ONLY`.
- `src/agent-config.ts`: `~/.pcs-agent/config.json` `{deviceUuid, serverUrl, deviceId, deviceToken, shares[]}`.
- `src/pairing.ts`, `src/relay/relay-agent.ts` (WebSocket client; `SUPPORTED_OPERATIONS`; capabilities header), `src/relay/fs-handler.ts` (drives, list, read, share management), `src/relay/file-ops.ts` (mkdir/rename/remove/copy/move/stat with `validateName`, no overwrites, no folder-into-itself, read-only mode), `src/relay/safe-path.ts` (`resolveInsideRoot`), `src/relay/shares.ts` (`ShareResolver`: env + app-registered shares, `detect()`, `listLocalFolders()`).
- All file operations use Node's `fs` APIs (no shell commands), so they work the same on Windows/macOS/Linux.
- Tests: `__tests__/*.spec.ts` only (`tests/` isn't run).

### frontend/ (Expo SDK 49, RN 0.72, React Navigation stack)
- `src/App.tsx`: auth gate (`authService.onSessionChange`), `linking` (`/s/:token`; `getPathFromState` keeps other screens at `/`, viewer in share mode stays at `/s/<token>`), return-to-share after sign-in (effect after the signed-in navigator mounts), `GestureHandlerRootView` + `SafeAreaProvider`. Signed out: Login, SharedView, FileViewer. Signed in: DeviceList, FileBrowser, FileViewer, AddDevice, ManageShares, SharedLinks, SharedView.
- `src/services/`: `api.ts` (base URL from `EXPO_PUBLIC_API_URL` or page host:3001 or Expo host; Bearer interceptor; **a 401 logs out only if the request carried a token**), `auth.service.ts`, `device.service.ts`, `file.service.ts` (listing, signed links, batch links, operations, download/open by URL), `sharing.service.ts` (`shareLink()` uses `window.location.origin` on web).
- `src/screens/`: `LoginScreen`, `DeviceListScreen` (Shared + Sign out in header), `AddDeviceScreen`, `FileBrowserScreen` (drives, breadcrumbs, layouts, selection + operations, Share, New folder, status banner), `FileViewerScreen`, `ManageSharesScreen`, `SharedLinksScreen`, `SharedViewScreen` (reloads on session change: it stays mounted across sign-in because it exists in both stacks).
- `src/components/`: `ui/` (Button, TextField, EmptyState, FileIcon, Screen, Checkbox), `DeviceCard`, `FileListItem`, `FolderItem`, `FileTile`, `LayoutSwitcher`, `BreadcrumbNav`, `SelectionBar`, `TextPromptModal`, `DestinationPickerModal`, `PropertiesModal`, `ShareModal`, `FolderPickerModal`, `PasswordModal`, `DownloadProgress`, `viewers/` (MediaPlayer, ZoomableImage, TextViewer, PdfViewer(.web), DocxViewer(.web), FallbackViewer).
- `src/state/`: `preferences.ts` (layout), `pendingShare.ts`. `src/hooks/useFileTransfer.tsx` (download/open + progress). `src/utils/`: `fileKind`, `format`, `confirm` (cross-platform confirm/notify), `clipboard`.
- `src/theme.ts`: tokens + `MODAL_ANIMATION` (`none` on web, `fade` on phones; see §7).
- Tests: `__tests__/screens/*.spec.tsx`, `__tests__/utils/*` (jest-expo + Testing Library; native modules mocked in `jest.setup.js`).

### Root
- `scripts/local-db.mjs` (`npm run db`), `scripts/e2e-smoke.mjs` (`npm run e2e:smoke`, 14 checks; relies on the backend's auto-migration), `CURRENT_PROJECT_STATUS.md`.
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
| feature/file-sharing (merge into dev) | Share links with access control + email, Shared screen, link page; **plus the stale-component fixes below** |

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

## 6. Test status (2026-12-24)

| Check | Result |
|---|---|
| `cd backend && npx jest` | 163 pass; `file-access.spec` (legacy) can't run; `sync.spec` has one timing-flaky test under load |
| `cd client-service && npx jest` | 187 pass; 4 fail in legacy `tunnel-client.spec` |
| `cd frontend && npx jest` | 83/83 |
| `tsc --noEmit` (3 packages) | clean |
| `npm run e2e:smoke` | 14/14: auto-migration on an empty DB, pairing, browse, Range download, shared folders + agent restart persistence, file operations on real files, sharing rules, traversal/ownership, revocation |
| Browser check (`C:/tmp/pcs-browser-check/check.mjs`) | ~18 checks: sign-in, Manage shared folders + picker, layouts (real thumbnails, persistence), multi-select (properties, new folder, delete), anyone-link signed out, invite-only link → sign-in → return, Shared screen revoke, zoom, swipe/keys/buttons, video/audio seek, PDF/docx/text, download. The download step is occasionally flaky in headless Chrome |

---

## 7. Gotchas

- **EXPO_PUBLIC_* on web:** Expo 49's webpack exposes no EXPO_* vars; `frontend/webpack.config.js` injects them.
- **Native builds:** release builds need an HTTPS `EXPO_PUBLIC_API_URL`. In dev, `api.ts` derives the backend from Expo's `hostUri`. Native modules are pinned to SDK 49 versions (`expo/bundledNativeModules.json`): expo-av, react-native-webview 13.2.2, expo-file-system, expo-sharing, expo-constants, expo-web-browser, expo-clipboard, @expo/vector-icons, react-native-gesture-handler. `frontend/app.json` has the Android package `com.personalsolutions.pcs`.
- **Single React copy:** root `package.json` `overrides` pin react 18.2.0, react-dom 18.2.0, react-native 0.72.10. After frontend dependency changes run `npm install` then `npm dedupe` and check that only one `node_modules/react/package.json` exists.
- **npm 11 blocks install scripts** (prebuilt binaries for bcrypt/sqlite3 already exist).
- **Windows paths:** tests use `fs.realpathSync.native` (8.3 names like `SAHILK~1`); the agent compares paths case-insensitively on win32/darwin.
- **Embedded Postgres** needs `initdbFlags: ['--encoding=UTF8', '--locale=C']`.
- **Nest testing:** `.overrideInterceptor(RateLimitInterceptor)`; import `DatabaseModule` before overriding `DatabaseService`; call `app.setGlobalPrefix('api')`.
- **Rate limits in tests:** register is 3/min per IP; reuse accounts.
- **Relay op fields named `id`** collide with the envelope id. Use another name.
- **React Navigation:** a screen that exists in both the signed-out and signed-in stacks stays mounted across sign-in; navigate after the new navigator mounts (effect), not in the auth callback.
- **react-native-web modals:** focus moves only after the open animation; use `MODAL_ANIMATION`.
- **Headless Chrome downloads** are occasionally flaky in the browser check; the API-level download is covered by e2e.
- **Single-instance state:** `PairingStore`, `RelayRegistry` are in memory.
- **Conventions:** TDD where practical, file header doc comments, domain errors mapped to HTTP in one place, strict TypeScript (`noUnusedLocals`), cross-platform UI (no web-only code outside `.web.tsx` or `Platform.OS === 'web'` guards).

---

## 8. Next work

### 8.1 Storage devices from the UI (R20) — next feature branch
Request: internal/external disks attached to a PC are registered directly from the UI and linked to the user's account, so they're reachable from anywhere; `SHARE_PATHS` paths also work; when a disk is attached, the app detects it and the user can register it from **Add Device**; optional password per storage device.
Design notes (to refine):
- Agent: watch for drive changes (poll `detect()` every few seconds; cheap `fs` checks) and push an event to the backend (new relay message type, agent→server, e.g. `{t:'event', type:'drives', detected, shares}`); include a stable volume identity per OS so a re-attached disk maps to its registration even if its letter/mount point changes (Windows: `Get-Volume` UniqueId/serial via PowerShell, no admin; macOS: `diskutil info -plist` VolumeUUID; Linux: `findmnt -J -o TARGET,UUID,LABEL` / `lsblk -J`), always with a fallback (label + size + path). OS commands must be guarded per platform and fail soft.
- Backend: a `storage_devices` table (user, device, volume identity, name, root/path, password hash, source `ui`/`env`, last seen/attached state); endpoints to list available (detected, unregistered) disks across the user's online computers, register (creates the agent share + DB row), rename, set/remove password, unregister; per-storage unlock tokens enforced for that root's operations and links; env shares appear as storage automatically.
- App: Add Device shows "Storage detected on your computers" (live while open) next to the pairing-code flow; My Devices lists storage devices (attached/detached state, host computer, lock); a "new disk detected" banner.
- Tests: agent watcher + identity (mocked OS output per platform), relay events, e2e with a temp folder acting as a disk, browser check.

### 8.2 Uploads (R21) — after 8.1
Request: Google Drive–like uploads of files and folders to the current path; as fast as possible (chunked/multipart); pause, resume, cancel; a progress view and history; on Android/iOS, upload photos/videos from the gallery. A Google Photos–style backup sync comes later.
Design notes (to refine):
- Resumable chunked protocol: create session (`POST /devices/:id/uploads` → uploadId, chunk size) → `PUT .../uploads/:id/chunks/:index` (raw bytes on web; base64 fallback on native) → `POST .../complete` (agent verifies, atomically renames the temp file, " (1)" on clashes) → `DELETE` cancels. Sessions persisted in Postgres (history); the agent writes `.pcs-upload-<id>.part` in the destination folder with a sidecar of received chunks (resume after restarts); listings hide temp files.
- Relay: needs server→agent binary frames (chunk bytes) with backpressure; new ops (`uploadStart`, `uploadChunk`, `uploadComplete`, `uploadCancel`, `uploadStatus`) added with capabilities.
- Speed: parallel chunks per file (e.g. 4 × 8 MiB) and several files at once; pause = stop sending; resume = ask for missing chunks.
- App: upload button + drag-and-drop on web (files and folders via `webkitdirectory`); `expo-image-picker` (gallery, multiple) and `expo-document-picker` on phones; global upload manager with a floating progress panel (per item pause/resume/cancel) and an Uploads history screen.

### 8.3 Later
1. Deploy over TLS (reverse proxy for HTTPS/WSS); `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGIN`, `APP_URL`, SMTP.
2. Run the Android/iOS apps on real devices (EAS build / dev client).
3. Phone backup sync (R22).
4. Thumbnails/transcoding on the agent; recycle bin for deletes.
5. Agent as an OS service with an installer.
6. Redis for pairing/relay to scale out; server-side session revocation.
7. Remove the legacy modules (§5).
