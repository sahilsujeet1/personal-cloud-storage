# PCS: Current Project Status

**Date**: December 26, 2026
**Supersedes**: the PHASE_*, SESSION_*, and "100% complete" reports in this folder. Those were written from mocked unit tests and don't match the code. This file is based on running the system.

---

## Where things stand

**Next up:** phone backup sync (Google Photos-style, planned for later), running the Android/iOS apps on real devices, and deployment over HTTPS. See `docs/AI_AGENT_CONTEXT.md` §8.

**Android TV / Google TV app (2026-12-26):** the whole app now also runs on TVs as a separate app ("PCS", `com.personalsolutions.pcs.tv`, with its own home-screen banner), with every feature kept. Everything works with the remote: a blue ring shows where you are, each screen starts on its first item, OK opens, holding OK starts selecting, Back leaves selection first, ← / → move between photos, and Refresh buttons replace pull-to-refresh. It fills the whole screen at 1080p and 4K, and on 4K TVs photos load in higher resolution (640 px thumbnails, 2560 px viewer) so they stay sharp. Build it with `npm run build:tv:apk` (see `docs/MOBILE_BUILDS.md`). Tested on a 4K Android TV emulator.

**Faster viewing (2026-12-26):** converting iPhone photos no longer pauses videos and downloads on the computer, thumbnails are made in the background right after a folder is opened (so they're ready when shown, and they wait while you watch or open something), and thumbnails/previews can be turned off on a computer (PCS_THUMBNAILS / PCS_PREVIEWS / PCS_PREVIEW_PREGENERATE). Shift+click selects a range of files and Ctrl+click toggles one, like Windows.

**Fast Wi-Fi in the https web app (2026-12-25):** the PC now also offers the server over https on the home network (port 3443), so the web app opened from the internet (https) can switch to the direct Wi-Fi connection too. Each browser has to accept the PC's certificate once: My Devices shows a link for that. "Connect to server" now uses a public health check, so it works without being signed in.

**Selecting and computers (2026-12-25):** press and hold a file, then drag over others to select them (like Google Photos), in every layout, with the mouse too. File lists keep rounded corners while scrolling. A removed computer can now be paired again, and the remove button shows a trash icon.

**Sign-in security (2026-12-25):** on the web you're signed out after 1 hour (the sign-in page says why); phone apps stay signed in longer and renew themselves. Signing out now ends the session on the server: its tokens and file links stop working at once.

**Uploads with the same name (2026-12-25):** when files you upload already exist in the folder, the app asks like Windows: replace the files, skip them, keep both (saved as "name (1)"), or decide file by file (with "do this for the remaining files"). Thumbnails also pause while a file is open in the viewer, and the app stays clear of Android's navigation buttons.

**iPhone photos in the viewer (2026-12-25):** HEIC photos no longer switch to "can't be displayed / download" when you slide away and back. The computer prepares the photo you're looking at first, the viewer waits ("Preparing photo…") and tries again while it's being converted, and the server no longer sends the original HEIC that browsers can't show.

**Scroll buttons (2026-12-25):** on phones, long lists get a small translucent "to the top" button in the top-right corner once you scroll down, and "to the bottom" in the bottom-right corner until you reach the end (it steps aside while the upload panel is open). Opening a file and going back keeps the folder where you were.

**Agent keeps running (2026-12-25):** if the PCS server is down or unreachable, the agent waits and tries again (after 1 s, 2 s, 4 s … up to every minute) instead of stopping, both while pairing and once paired. Pairing codes now last 5 minutes, and the agent shows a new code by itself when one expires.

**Web too (2026-12-25):** the web app's sign-in screen shows and can change the server address, and My Devices shows the connection. A web page opened over https (e.g. on Cloudflare) can't use the PC's http Wi-Fi address (browsers block it) and says so; opened over http on the home network it connects directly like the phones.

**Phone uploads (2026-12-25):** Photos & videos now uploads the files as the iPhone stores them (HEIC photos, HEVC videos, full quality) instead of converted JPEG/MP4 copies; a Live Photo uploads its motion video too, with the same name (IMG_1234.HEIC + IMG_1234.mov). Upload → Files works on iPhone (it failed when opened from the Upload menu).

**Faster at home (2026-12-25):** when the phone is on the same Wi-Fi as the PCS server, the app now talks to it directly (much faster than through the internet address, e.g. Cloudflare) and switches back to the internet address automatically when you leave or the direct address stops answering. My Devices shows which one is in use. The PC's firewall must allow port 3001 on the Wi-Fi.

**iPhone app (2026-12-25):** the app moved to Expo SDK 58 (the current SDK, needed by today's Expo Go and Xcode). On a phone, the sign-in screen asks for the PCS server address (e.g. `192.168.1.20:3001` on the Wi-Fi, or the internet address) and checks it before saving. `docs/IOS_BUILD.md` explains how to install the app on an iPhone with a Mac and a free Apple ID. The web app now builds with Metro (`npm run web` still serves it on port 19006).

**Viewer, search and speed (2026-12-24):** iPhone HEIC photos open in every browser and on Android: the computer converts them. Thumbnails and the viewer load small previews made on the computer, and the original only when you zoom in, so browsing photos over the internet (e.g. a Cloudflare tunnel) is much faster. Videos and audio start without competing downloads and say so when the computer's upload speed is slow, or when the browser can't play the format (iPhone HEVC outside Safari). The viewer's arrows stay centred on the screen. A search bar in the file browser finds files and folders in the open folder and everything below as you type. The breadcrumb, toolbar and search stay at the top while scrolling. Disk and device status refresh every 15 seconds. Uploads from iPhone/iPad Safari check every piece before sending; if iOS releases a picked video, the upload asks you to choose the file again and continues where it stopped.

**Web polish (2026-12-25):** the top bar stays put while lists scroll, and every screen (including the viewer, so portrait videos keep their controls visible) fits the window. Back goes up one folder at a time (header arrow, Android back, iPhone edge swipe); **My devices** is in the top bar. On phones the upload panel sits across the bottom. The app has a logo (browser tab icon and app icons), and browser tabs read "PCS - My Devices", "PCS - <computer>", "PCS - <folder>".

**Sort, group, filter and folder sizes (2026-12-24):** in a folder, **Sort** sorts by name, date modified, size or type, ascending or descending, with folders first. It groups by type, date (Today, Yesterday, Earlier this week…) or size (Tiny, Small, Medium…), and filters by type, date and size, like Windows Explorer. Sort and grouping are remembered; filters clear when you open another folder. Search starts with "This folder". Shared folders now show their own size (measured in the background) instead of their disk's capacity.

**Header (2026-12-24):** Uploads, Shared and Sign out (and My devices away from home) are on every screen; on phones they're in a menu (☰) at the top right. My Devices updates online status by itself every few seconds.

**Uploads (2026-12-24):** open a folder → **Upload** → Files, Folder (web) or Photos & videos (gallery on phones); on the web you can also drag files or whole folders onto the page. Files go up in 4 MB chunks, several at a time, straight to the computer; a panel at the bottom right shows progress, speed and time left, with pause, resume and cancel for each file. Paused uploads continue where they stopped (the computer keeps what it already received, even across restarts); after closing the browser, choose the same file again under **Uploads** to resume. Nothing is overwritten: a clash becomes "name (1)". **Uploads** in the My Devices header shows the history. Storage passwords and the computer password apply to uploads too.

**Storage devices (2026-12-24):** internal and external disks are registered from the app and linked to your account. **Add device → Storage on my computers** lists the disks attached to your computers live; attach a USB disk and a "New disk detected" notice appears on My Devices within seconds. Give it a name and, optionally, a password: the disk then asks for that password before anything on it can be opened, listed, linked, copied into or shared, on every device (5 wrong tries lock it for a while). A disk is recognised by its serial number/UUID, so it keeps working when it comes back on another drive letter; while unplugged it shows "Not connected". Folders from `SHARE_PATHS` appear as storage too (rename them or give them a password from the card menu). **The disks of the computer running the PCS server need no setup at all**: the server runs the agent for its own computer for one account (`HOST_STORAGE_OWNER`, or the first account created when not in production; `HOST_STORAGE=off` disables it). If you remove the server's computer from My Devices, Add device offers **Add this computer** to bring it back. Other computers still need the agent and pairing (Add device → New computer).


**After updating the code, restart the backend and the agent.** The backend now applies any new database migrations itself on startup, and if the agent is older than the backend the app says "restart the agent" instead of failing (this was why new folder / copy / move / sharing all failed on 2026-12-24: the database was missing the sharing table and the running agent predated file operations). File operations use Node's file APIs only, so they work the same on Windows, macOS and Linux.

**Verified running locally on Windows 11 (2026-12-23)** without admin rights or Docker: `npm run db` (embedded Postgres), backend, Expo web app, and the agent; sign-up and the web UI work in the browser, including from other devices on the same Wi-Fi (see "Running it locally").

**File viewer (2026-12-23):** tapping a file opens it in the app. Video and audio stream with seeking (HTTP Range through signed links, like Google Drive), and images, PDFs, Word (.docx), and text/code are previewed. Anything else can be opened in another app or downloaded. Verified in real Chrome against the full stack (see `docs/AI_AGENT_CONTEXT.md` → "File viewing and streaming").

**File sharing (2026-12-24):** select files/folders → **Share** → choose *Only people I invite* (they sign in with that email) or *Anyone with the link*, allow or block downloads, optional expiry; copy the link (`/s/<token>`). The **Shared** button on My Devices lists links you shared (copy, manage access, stop sharing) and links shared with you. Invites are emailed when SMTP is configured (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`); set `APP_URL` to the site address used in emails. Without SMTP, copy the link and send it yourself.

**Multi-select and file operations (2026-12-24):** long-press or **Select** to pick several files/folders in any layout, then Download, Copy to, Move to, Rename, Properties (sizes, including folder contents) or Delete; **New folder** in the toolbar. Changes happen on the PC by the agent and are confined to shared folders. Clashes become "name (1)" (never overwrite). Delete is permanent after a confirmation. Set `PCS_READ_ONLY=true` on the agent to turn all changes off.

**File layouts and sharing folders from the app (2026-12-24):** choose List, Icons or Thumbnails once for the whole app. Choose which drives and folders a computer shares from the app (computer → **Manage**): it lists the drives and common folders found on the PC, and **Choose another folder…** browses the PC. Choices are saved on the PC; `SHARE_PATHS` is optional now. **Note:** drives are no longer shared automatically; share them from the app.

**Viewer navigation, zoom and UI redesign (2026-12-23):** in the viewer, move to the previous/next file with the side arrow buttons, by swiping, or with ←/→ on web. Zoom images by pinch, double-tap, mouse wheel or the +/− control (text and Word documents zoom too). Every screen was redesigned on a shared design system (colours, spacing, Ionicons) for web, Android and iOS: sign-in card, device cards with OS logo and status badge, numbered add-device steps, drive cards with usage bars, a card-style file list with coloured type icons, and a full-screen dark viewer.

**First working end-to-end slice is done.** A user can sign up, pair a PC by entering the code its agent shows, see the PC online, browse its drives, and download files (with Range support) over the internet. The PC needs no port forwarding.

Verified by `npm run e2e:smoke`, which runs everything for real (Postgres, backend, agent processes) with nothing mocked:

```
✓ 1. Postgres started (empty database)
✓ 2. Backend started and applied all migrations itself
✓ 3. User registered, logged in; unauthenticated and refresh-token access rejected
✓ 4. Agent showed pairing code
✓ 5. User confirmed code; agent received device token and connected to relay
✓ 6. Device shows online in the device list
✓ 7. Listed drives and folders on the PC
✓ 8. Downloaded 5.0 MB byte-identical; Range request returned 206
✓ 9. Shared a folder from the app (detected drives, folder picker, browsable at once)
✓ 10. Share survived an agent restart; removed from the app; SHARE_PATHS share protected
✓ 11. File operations on real files: new folder, copy (clash → "(1)"), rename, move, properties, delete
✓ 12. Sharing: invited-only links (sign-in, invite check, case-insensitive email), anyone-links, no-download, revoke
✓ 13. Storage devices: attached disk offered, registered with a password, locked everywhere until unlocked, password change ends old access, found again at a new place, removed
✓ 14. Server storage: the server's own disks offered to its owner without pairing, registered and browsed; hidden from other accounts
✓ 15. Uploads: 3 chunks out of order, pause blocks stragglers, resume reports missing parts, base64 chunk, byte-identical, no overwrite, cancel cleans up, history
✓ 16. Path traversal blocked (403); another user can't access the device (403)
✓ 17. Deleting the device disconnected the agent and revoked access
```

## How it works

```
 Phone / browser ──HTTPS──▶  Backend (NestJS, :3001)  ◀──WebSocket (outbound)── PC agent
  (Expo app)                 REST API + /api/v1/relay                          (client-service)
                             Postgres: users, devices                          reads local drives
```

1. **Pairing**: the agent calls `POST /api/v1/devices/register-init` and prints a 6-character code. The user enters it in the app (`register-confirm`). The agent polls `register-status` and receives a device token once.
2. **Relay**: the agent opens an outbound WebSocket to `/api/v1/relay` using its device token. The backend sends it `drives` / `list` / `read` requests, and the agent streams file bytes back. Flow control and cancellation work in both directions.
3. **Access control**: every file request checks the user JWT, device ownership, and (for password-protected devices) a short-lived unlock token. The agent confines every path to a shared root, including through symlinks and junctions.

Protocol definition: `backend/src/modules/relay/relay.protocol.ts` (mirrored in `client-service/src/relay/`).

## What was fixed in this session

| Problem found | Fix |
|---|---|
| Every backend service used `private db: any = {}`, so all DB calls threw | `DatabaseService` (pg pool), injected everywhere |
| `JwtGuard.canActivate()` returned `true`, so all endpoints were open | Real `JwtAuthGuard`; tokens carry a `type` claim (access/refresh/device/…) |
| Refresh tokens worked as access tokens | Type-checked tokens |
| Routes were `/api/api/v1/...` (double prefix) | Controllers use `v1/...` under the global `api` prefix |
| No tunnel at all; the backend read files from its *own* disk | WebSocket relay + agent (`RelayGateway`, `AgentConnection`, `RelayAgent`) |
| Device registration depended on a Redis store that didn't exist, so confirmation could never succeed | In-memory pairing store and device-code flow |
| Pairing codes used `Math.random()` | `crypto.randomInt` |
| Migration 002 referenced `devices` before it existed; 008 had an invalid index; 001/002 began with `DROP TABLE` | Reordered, fixed, DROPs removed; added `scripts/migrate.js` |
| Rate limiter shared one budget across all endpoints | Per-endpoint, per-client budgets |
| Agent watched `/` recursively and never connected | New agent entry point: pair, then relay |
| Login navigated to a route that doesn't exist while signed out | Session listener in `App`; sign-up added |
| Frontend called non-existent endpoints on the wrong port | Single API client and path-based file browser |
| Frontend tests could not run (no Babel config / preset / renderer) | `babel.config.js`, `jest-expo`, `react-test-renderer` |

## Test status

| Package | Result |
|---|---|
| backend | 212 pass. `file-access.spec` fails to compile (legacy, see below). `sync.spec` has one debounce-timing test that is flaky under parallel load |
| client-service | 250 pass. 5 fail in `tunnel-client.spec` (legacy Sish client, superseded) |
| frontend | 230 pass (incl. 15 TV tests) |
| end-to-end | `npm run e2e:smoke` passes (18/18); real-browser UI check passes 28/28 (see `docs/AI_AGENT_CONTEXT.md` §6) |

## Legacy code no longer used (candidates for removal)

- `backend/src/modules/storage/*`: DB-indexed file access. Superseded by live browsing through the relay and not mounted in `AppModule`. Its test fails because `file-access.service.ts` has an uncommitted edit from before this session.
- `backend/src/modules/sync/*` and `client-service/src/services/{file-system-monitor,event-queue}.ts`: change-sync pipeline with no consumer.
- `client-service/src/services/tunnel-client.ts`: Sish tunnel client, replaced by `relay/relay-agent.ts`.
- `client-service/src/services/device-discovery.service.ts`: never compiled; excluded from the build and replaced by `relay/shares.ts`.
- `frontend/src/services/websocket.service.ts`: socket.io client with no server.

## Remaining work (priority order)

1. **Deploy**: put the backend behind HTTPS/WSS (a reverse proxy with TLS) on a public host. Set `JWT_SECRET`, `DATABASE_URL`, and `CORS_ORIGIN`. The relay only works across the internet once the backend is reachable there.
2. **Run the Android/iOS apps on real devices** (EAS build / dev client). The file viewer and downloads are implemented for native (expo-av, WebView, share sheet) and unit-tested, but not yet run on a phone. Release builds need an HTTPS `EXPO_PUBLIC_API_URL`.
3. **Optional transcoding and thumbnails**: formats the player can't decode fall back to open/download. Agent-side ffmpeg → HLS would cover them.
4. **Agent packaging**: run as a background service (Windows service / launchd / systemd) with an installer, instead of `npm run agent`.
5. **Scale-out**: pairings and relay connections live in one process's memory. Multiple backend instances need Redis plus sticky routing by device.
6. **Session revocation**: logout is client-side only. Add a token denylist or session table.
7. **Recycle bin** for deletes; clean-up of abandoned upload parts on the agent.
8. Remove the legacy code listed above once you're happy with the new path.

## Running it locally

```bash
npm install
npm run db        # local Postgres, no install/admin needed (data in .local/pgdata, runs migrations)
                  # or any Postgres 13+ / docker compose -f docker-compose.dev.yml up -d postgres
export DATABASE_URL=postgresql://pcs_user:pcs_password@localhost:5432/pcs_dev
export JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
npm run dev:backend                        # API + relay on :3001; applies pending migrations on startup
npm run agent                              # other computers only: prints a pairing code (the server's own computer needs no agent)
npm run dev:frontend                       # Expo web; sign up, then "+" to add the device
```

**Other devices on the same Wi-Fi:** open `http://<PC-IP>:19006`. The app then calls the backend at `http://<PC-IP>:3001` automatically. Add that origin to `CORS_ORIGIN` in `backend/.env`, e.g. `CORS_ORIGIN=http://localhost:19006,http://192.168.2.184:19006`, and restart the backend. Windows Firewall must allow inbound TCP 3001/19006; on a "Public" network profile that needs admin rights.

Agent settings: `PCS_SERVER_URL` (default `http://localhost:3001`), `SHARE_PATHS` (optional; folders that are always shared). Everything else is chosen in the app under computer → **Manage**. The app reads `EXPO_PUBLIC_API_URL` (default `http://localhost:3001/api`).
