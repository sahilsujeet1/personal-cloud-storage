/**
 * End-to-end smoke test of the whole system, with nothing mocked:
 *
 *   embedded Postgres → migrations → backend (NestJS) → PC agent (pairs via code)
 *   → user lists drives / folders and downloads a file through the relay
 *   → shared folders, file operations, share links, storage devices (fake disk),
 *     the server's own disks (built-in agent), chunked resumable uploads
 *
 * Usage (from repo root):  node scripts/e2e-smoke.mjs
 * Requires: npm install (backend devDependency embedded-postgres)
 */

import { spawn } from 'child_process';
import { createHash, randomBytes } from 'crypto';
import { createRequire } from 'module';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EmbeddedPostgres = require(require.resolve('embedded-postgres', { paths: [path.join(ROOT, 'backend')] })).default;

const PG_PORT = 54331;
const API_PORT = 3901;
const LAN_HTTPS_PORT = 3902;
const API = `http://127.0.0.1:${API_PORT}/api`;
const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-e2e-')));
const share = path.join(work, 'share');
const children = [];
let pg;

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function start(name, cwd, args, env) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.output = '';
  const collect = (d) => { child.output += d.toString(); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  children.push(child);
  return child;
}

async function waitFor(predicate, label, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function api(method, route, { token, body, headers = {} } = {}) {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  return { status: res.status, headers: res.headers, data: isJson ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}

async function main() {
  console.log(`\nPCS end-to-end smoke test (workdir ${work})\n`);

  // Files on the "PC"
  fs.mkdirSync(path.join(share, 'Videos'), { recursive: true });
  const video = randomBytes(5 * 1024 * 1024 + 777);
  fs.writeFileSync(path.join(share, 'Videos', 'holiday.mp4'), video);
  fs.writeFileSync(path.join(share, 'readme.txt'), 'hello from my PC');
  fs.writeFileSync(path.join(work, 'outside-secret.txt'), 'must not leak');
  const extraShare = path.join(work, 'Extra');
  fs.mkdirSync(extraShare);
  fs.writeFileSync(path.join(extraShare, 'added-from-app.txt'), 'shared from the UI');

  // Database
  pg = new EmbeddedPostgres({ databaseDir: path.join(work, 'pg'), user: 'pcs', password: 'pcs', port: PG_PORT, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('pcs_e2e');
  const DATABASE_URL = `postgresql://pcs:pcs@127.0.0.1:${PG_PORT}/pcs_e2e`;
  ok('Postgres started (empty database)');

  // Backend (it also runs an agent for its own computer; that one gets fake disks from hostVolumesFile)
  const hostVolumesFile = path.join(work, 'host-volumes.json');
  fs.writeFileSync(hostVolumesFile, '[]');
  const tsNode = require.resolve('ts-node/dist/bin.js', { paths: [ROOT] });
  const backend = start('backend', path.join(ROOT, 'backend'), [tsNode, '--transpile-only', 'src/main.ts'], {
    DATABASE_URL, PORT: String(API_PORT), JWT_SECRET: randomBytes(32).toString('hex'), NODE_ENV: 'development',
    HOST_STORAGE_TEST_VOLUMES: hostVolumesFile, PCS_VOLUME_POLL_MS: '300',
    LAN_HTTPS_PORT: String(LAN_HTTPS_PORT), LAN_CERT_DIR: path.join(work, 'lan-https'),
  });
  await waitFor(() => backend.output.includes('Backend API running'), 'backend start');
  await waitFor(() => /Local network over https|Local https not available/.test(backend.output), 'local https listener');
  // The backend applies pending migrations itself on startup
  const { Client } = require(require.resolve('pg', { paths: [path.join(ROOT, 'backend')] }));
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  const applied = (await db.query('SELECT filename FROM schema_migrations ORDER BY filename')).rows.map((r) => r.filename);
  await db.end();
  const expected = fs.readdirSync(path.join(ROOT, 'backend', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  assert(JSON.stringify(applied) === JSON.stringify(expected), `migrations applied by backend: ${applied.join(', ')}`);
  ok(`Backend started and applied all ${expected.length} migrations itself`);

  // User signs up
  const email = `e2e-${Date.now()}@example.com`;
  const reg = await api('POST', '/v1/auth/register', { body: { email, password: 'Str0ng!Passw0rd', username: `e2e${Date.now()}` } });
  assert(reg.status === 201, `register → ${reg.status} ${JSON.stringify(reg.data)}`);
  const login = await api('POST', '/v1/auth/login', { body: { email, password: 'Str0ng!Passw0rd' } });
  assert(login.status === 200, `login → ${login.status}`);
  const token = login.data.token;
  const me = await api('GET', '/v1/auth/me', { token });
  assert(me.status === 200 && me.data.email === email, 'me returns the real user');
  assert((await api('GET', '/v1/devices')).status === 401, 'devices require auth');
  assert(login.data.expiresIn === 3600 && !login.data.refreshToken, `web sign-in: 1-hour session, no refresh token (${JSON.stringify(login.data)})`);
  // A phone app's session: refresh token works until it signs out; then everything of that session is refused
  const app = await api('POST', '/v1/auth/login', { body: { email, password: 'Str0ng!Passw0rd', client: 'app' } });
  assert(app.status === 200 && app.data.refreshToken && app.data.expiresIn === 86400, `app sign-in → ${JSON.stringify(app.data)}`);
  assert((await api('GET', '/v1/devices', { token: app.data.refreshToken })).status === 401, 'refresh token is not an access token');
  const renewed = await api('POST', '/v1/auth/refresh', { body: { refreshToken: app.data.refreshToken } });
  assert(renewed.status === 200 && renewed.data.token, `refresh → ${renewed.status}`);
  assert((await api('POST', '/v1/auth/logout', { token: app.data.token, body: {} })).status === 200, 'sign out');
  const afterOut = await api('GET', '/v1/auth/me', { token: renewed.data.token });
  assert(afterOut.status === 401 && afterOut.data.code === 'SESSION_ENDED', `token of a signed-out session → ${afterOut.status} ${JSON.stringify(afterOut.data)}`);
  assert((await api('POST', '/v1/auth/refresh', { body: { refreshToken: app.data.refreshToken } })).status === 401, 'refresh after sign-out refused');
  assert((await api('GET', '/v1/auth/me', { token })).status === 200, 'other sessions unaffected');
  // Public health check (used by "Connect to server"), over http and the local https listener
  const health = await api('GET', '/v1/health');
  assert(health.status === 200 && health.data.status === 'ok' && health.data.serverId, `health → ${health.status} ${JSON.stringify(health.data)}`);
  const secureHealth = await new Promise((resolve, reject) => {
    https.get({ host: '127.0.0.1', port: LAN_HTTPS_PORT, path: '/api/v1/health', rejectUnauthorized: false }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c)).on('end', () => resolve({ status: res.statusCode, data: JSON.parse(body || '{}') }));
    }).on('error', reject);
  });
  assert(secureHealth.status === 200 && secureHealth.data.serverId === health.data.serverId, `https health → ${JSON.stringify(secureHealth)}`);
  const addresses = await api('GET', '/v1/server/addresses', { token });
  assert(addresses.status === 200 && (addresses.data.lanUrls.length === 0 || addresses.data.lanUrls.some((u) => u.startsWith('https://') && u.includes(`:${LAN_HTTPS_PORT}/`))), `https LAN addresses → ${JSON.stringify(addresses.data)}`);
  ok('Sign-in sessions: web 1 h without refresh; app refresh; sign-out revokes the session at once; unauthenticated and refresh-token access rejected');

  // Agent pairs
  // NODE_ENV=test lets the agent read fake disks from PCS_TEST_VOLUMES_FILE
  const volumesFile = path.join(work, 'volumes.json');
  fs.writeFileSync(volumesFile, '[]');
  // The agent uses the server's local https address, trusting its own (self-signed) certificate
  const agentEnv = {
    PCS_SERVER_URL: `https://127.0.0.1:${LAN_HTTPS_PORT}`,
    PCS_SERVER_CA: path.join(work, 'lan-https', 'lan-cert.pem'),
    SHARE_PATHS: share,
    PCS_AGENT_CONFIG: path.join(work, 'agent.json'),
    NODE_ENV: 'test',
    PCS_TEST_VOLUMES_FILE: volumesFile,
    PCS_VOLUME_POLL_MS: '300',
  };
  const startAgent = () => start('agent', path.join(ROOT, 'client-service'), [tsNode, '--transpile-only', 'src/index.ts'], agentEnv);
  let agent = startAgent();
  let code;
  await waitFor(() => (code = /Pairing code:\s+([A-Z0-9]{6})/.exec(agent.output)?.[1]), 'pairing code');
  assert(agent.output.includes("Trusting the PCS server's certificate"), 'agent trusts the server certificate');
  ok(`Agent (over the local https address) showed pairing code ${code}`);

  const confirm = await api('POST', '/v1/devices/register-confirm', { token, body: { registrationCode: code, deviceName: 'E2E PC' } });
  assert(confirm.status === 200, `confirm → ${confirm.status} ${JSON.stringify(confirm.data)}`);
  const deviceId = confirm.data.deviceId;
  await waitFor(() => agent.output.includes('Connected to relay'), 'agent relay connection');
  ok('User confirmed code; agent received device token and connected to relay');

  const devices = await api('GET', '/v1/devices', { token });
  const paired = devices.data.filter((d) => !d.isHost); // the server's own computer is listed too (first account)
  assert(paired.length === 1 && paired[0].isActive === true, 'device listed as online');
  ok('Device shows online in the device list');

  // Browse
  const drives = await api('GET', `/v1/devices/${deviceId}/drives`, { token });
  assert(drives.status === 200 && drives.data.drives.length === 1, `drives → ${drives.status}`);
  const root = drives.data.drives[0].id;
  const listing = await api('GET', `/v1/devices/${deviceId}/files?root=${root}&path=`, { token });
  assert(JSON.stringify(listing.data.entries.map((e) => e.name)) === '["Videos","readme.txt"]', 'root listing');
  const videos = await api('GET', `/v1/devices/${deviceId}/files?root=${root}&path=Videos`, { token });
  assert(videos.data.entries[0].size === video.length, 'video size listed');
  ok('Listed drives and folders on the PC');

  // Download
  const whole = await api('GET', `/v1/devices/${deviceId}/files/content?root=${root}&path=Videos/holiday.mp4`, { token });
  assert(whole.status === 200 && sha(whole.data) === sha(video), 'downloaded file is byte-identical');
  const part = await api('GET', `/v1/devices/${deviceId}/files/content?root=${root}&path=Videos/holiday.mp4`, { token, headers: { Range: 'bytes=1000-1999' } });
  assert(part.status === 206 && part.data.equals(video.subarray(1000, 2000)), 'range request');
  ok(`Downloaded ${(video.length / 1048576).toFixed(1)} MB byte-identical; Range request returned 206`);

  // Shared folders registered from the app (persisted by the agent)
  const managed = await api('GET', `/v1/devices/${deviceId}/shared-folders`, { token });
  assert(managed.status === 200 && managed.data.shared[0].source === 'env', `shared-folders → ${managed.status}`);
  assert(managed.data.detected.some((d) => d.kind === 'drive'), 'drives detected on the PC');
  const picker = await api('GET', `/v1/devices/${deviceId}/local-folders?path=${encodeURIComponent(work)}`, { token });
  assert(picker.status === 200 && picker.data.folders.some((f) => f.name === 'Extra'), 'folder picker lists Extra');
  const added = await api('POST', `/v1/devices/${deviceId}/shared-folders`, { token, body: { path: extraShare, name: 'Extra stuff' } });
  assert(added.status === 201 && added.data.shared.some((d) => d.name === 'Extra stuff' && d.source === 'ui'), `add share → ${added.status}`);
  const extraRoot = added.data.shared.find((d) => d.name === 'Extra stuff').id;
  const extraList = await api('GET', `/v1/devices/${deviceId}/files?root=${extraRoot}&path=`, { token });
  assert(extraList.data.entries[0]?.name === 'added-from-app.txt', 'new share is browsable');
  ok('Shared a folder from the app (detected drives, folder picker, browsable at once)');

  agent.kill();
  await waitFor(() => agent.exitCode !== null || agent.signalCode !== null, 'agent stop', 15_000);
  agent = startAgent();
  await waitFor(() => agent.output.includes('Connected to relay'), 'agent reconnect', 90_000);
  const afterRestart = await api('GET', `/v1/devices/${deviceId}/drives`, { token });
  assert(afterRestart.data.drives.some((d) => d.name === 'Extra stuff'), 'share survives agent restart');
  const removed = await api('DELETE', `/v1/devices/${deviceId}/shared-folders/${extraRoot}`, { token });
  assert(removed.status === 200 && !removed.data.shared.some((d) => d.name === 'Extra stuff'), 'remove share');
  const fixedRemove = await api('DELETE', `/v1/devices/${deviceId}/shared-folders/${root}`, { token });
  assert(fixedRemove.status === 400, `SHARE_PATHS share is not removable → ${fixedRemove.status}`);
  ok('Share survived an agent restart; removed from the app; SHARE_PATHS share protected');

  // File operations performed by the agent on real files
  const op = (name, body) => api('POST', `/v1/devices/${deviceId}/files/${name}`, { token, body: { root, ...body } });
  assert((await op('mkdir', { path: '', name: 'Archive' })).status === 201, 'mkdir');
  const copy1 = await op('copy', { paths: ['readme.txt'], destRoot: root, destPath: 'Archive' });
  const copy2 = await op('copy', { paths: ['readme.txt'], destRoot: root, destPath: 'Archive' });
  assert(copy1.data.names[0] === 'readme.txt' && copy2.data.names[0] === 'readme (1).txt', `copy names ${JSON.stringify([copy1.data, copy2.data])}`);
  assert((await op('rename', { path: 'Archive/readme (1).txt', newName: 'notes.txt' })).data.name === 'notes.txt', 'rename');
  assert((await op('rename', { path: 'Archive/notes.txt', newName: 'readme.txt' })).status === 409, 'rename clash → 409');
  assert((await op('move', { paths: ['Archive/notes.txt'], destRoot: root, destPath: '' })).status === 201, 'move');
  assert(fs.readFileSync(path.join(share, 'notes.txt'), 'utf8') === 'hello from my PC', 'moved file content intact');
  const props = await op('stat', { paths: ['Archive', 'Videos'] });
  assert(props.data.files === 2 && props.data.totalBytes === video.length + 'hello from my PC'.length, `stat ${JSON.stringify(props.data)}`);
  assert((await op('delete', { paths: [''] })).status === 400, 'share root cannot be deleted');
  assert((await op('delete', { paths: ['Archive', 'notes.txt'] })).data.deleted === 2, 'delete');
  assert(!fs.existsSync(path.join(share, 'Archive')) && !fs.existsSync(path.join(share, 'notes.txt')), 'deleted on disk');
  assert(fs.existsSync(path.join(share, 'readme.txt')), 'original untouched');
  ok('File operations on real files: new folder, copy (clash → "(1)"), rename, move, properties, delete');

  // Sharing with access control
  const newUser = async (prefix) => {
    const e = `${prefix}-${Date.now()}@example.com`;
    const r = await api('POST', '/v1/auth/register', { body: { email: e, password: 'Str0ng!Passw0rd', username: `${prefix}${Date.now()}` } });
    assert(r.status === 201, `register ${prefix}`);
    return { email: e, token: r.data.token };
  };
  const friend = await newUser('friend');
  const stranger = await newUser('stranger');
  const created = await api('POST', '/v1/shares', {
    token,
    body: {
      deviceId,
      access: 'restricted',
      emails: [friend.email.toUpperCase()], // emails are matched case-insensitively
      items: [
        { root, path: 'Videos', name: 'Videos', type: 'dir' },
        { root, path: 'readme.txt', name: 'readme.txt', type: 'file' },
      ],
    },
  });
  assert(created.status === 201, `create share → ${created.status} ${JSON.stringify(created.data)}`);
  const shareToken = created.data.share.token;
  assert(created.data.share.title === 'Videos and 1 more' && created.data.share.url.endsWith(`/s/${shareToken}`), 'share summary');
  assert(created.data.emailed === false, 'no SMTP configured → not emailed');

  const anon = await api('GET', `/v1/shared/${shareToken}`);
  assert(anon.status === 401 && anon.data.code === 'SIGN_IN_REQUIRED', `anonymous → ${anon.status}`);
  const strangerView = await api('GET', `/v1/shared/${shareToken}`, { token: stranger.token });
  assert(strangerView.status === 403 && strangerView.data.code === 'NOT_INVITED', `not invited → ${strangerView.status}`);
  const friendView = await api('GET', `/v1/shared/${shareToken}`, { token: friend.token });
  assert(friendView.status === 200 && friendView.data.items.length === 2 && friendView.data.ownerName, `invited → ${friendView.status}`);

  const inside = await api('GET', `/v1/shared/${shareToken}/items/0/files?path=`, { token: friend.token });
  assert(inside.data.entries[0]?.name === 'holiday.mp4', 'browse inside shared folder');
  const escapeShare = await api('GET', `/v1/shared/${shareToken}/items/0/files?path=..`, { token: friend.token });
  assert(escapeShare.status === 400, `leaving the shared folder → ${escapeShare.status}`);
  const sharedLink = await api('POST', `/v1/shared/${shareToken}/link`, { token: friend.token, body: { index: 0, path: 'holiday.mp4' } });
  const sharedStream = await api('GET', sharedLink.data.url, { headers: { Range: 'bytes=0-99' } });
  assert(sharedStream.status === 206 && sharedStream.data.equals(video.subarray(0, 100)), 'stream a file from a shared folder');

  const received = await api('GET', '/v1/shares/received', { token: friend.token });
  assert(received.data.some((r) => r.token === shareToken), 'appears in "shared with me"');
  const mine = await api('GET', '/v1/shares', { token });
  assert(mine.data[0].recipients[0] === friend.email.toLowerCase(), 'owner sees recipients');

  const updated = await api('PATCH', `/v1/shares/${created.data.share.id}`, { token, body: { emails: [friend.email, stranger.email] } });
  assert(updated.status === 200 && updated.data.share.recipients.length === 2, 'add a person');
  assert((await api('GET', `/v1/shared/${shareToken}`, { token: stranger.token })).status === 200, 'newly invited can open');

  const open = await api('POST', '/v1/shares', {
    token,
    body: { deviceId, access: 'anyone', allowDownload: false, expiresInDays: 7, items: [{ root, path: 'readme.txt', name: 'readme.txt', type: 'file' }] },
  });
  const openToken = open.data.share.token;
  assert((await api('GET', `/v1/shared/${openToken}`)).status === 200, 'anyone with the link can open');
  const openLink = await api('POST', `/v1/shared/${openToken}/link`, { body: { index: 0 } });
  assert((await api('GET', openLink.data.url)).data.toString() === 'hello from my PC', 'view without signing in');
  assert((await api('GET', `${openLink.data.url}?download=1`)).status === 403, 'downloads turned off → 403');
  assert(open.data.share.expiresAt && new Date(open.data.share.expiresAt) > new Date(), 'expiry set');

  assert((await api('DELETE', `/v1/shares/${created.data.share.id}`, { token })).status === 200, 'revoke');
  const gone = await api('GET', `/v1/shared/${shareToken}`, { token: friend.token });
  assert(gone.status === 410 && gone.data.code === 'SHARE_REVOKED', `revoked → ${gone.status}`);
  assert((await api('GET', sharedLink.data.url, { headers: { Range: 'bytes=0-9' } })).status === 410, 'existing stream links stop working');
  assert((await api('DELETE', `/v1/shares/${open.data.share.id}`, { token: friend.token })).status === 404, "can't revoke someone else's share");
  ok('Sharing: invited-only links (sign-in, invite check, case-insensitive email), anyone-links, no-download, revoke');

  // Storage devices: a disk is attached → offered → registered with a password → locked
  // until unlocked → moved to another place → still the same storage → removed
  const diskA = path.join(work, 'DiskA');
  fs.mkdirSync(path.join(diskA, 'Private'), { recursive: true });
  fs.writeFileSync(path.join(diskA, 'photo.jpg'), 'jpeg bytes');
  fs.writeFileSync(volumesFile, JSON.stringify([{ key: 'test:DISK-1', mountPath: diskA, label: 'Backup Drive' }]));
  let overview;
  await waitFor(async () => {
    overview = (await api('GET', '/v1/storage', { token })).data;
    return overview.available?.some((v) => v.key === 'test:DISK-1');
  }, 'attached disk offered in the app', 30_000);
  const offered = overview.available.find((v) => v.key === 'test:DISK-1');
  assert(offered.registrable && offered.removable && offered.name === 'Backup Drive' && offered.deviceId === deviceId, `offered ${JSON.stringify(offered)}`);
  assert(overview.storages.some((s) => s.rootId === root && s.source === 'env'), 'SHARE_PATHS folder listed as storage');

  const registered = await api('POST', '/v1/storage', { token, body: { deviceId, volumeKey: 'test:DISK-1', name: 'My Backup', password: 'disk-pass' } });
  assert(registered.status === 201 && registered.data.isPasswordProtected && registered.data.rootId.startsWith('r_'), `register → ${registered.status} ${JSON.stringify(registered.data)}`);
  const { id: storageId, rootId: diskRoot } = registered.data;
  assert((await api('POST', '/v1/storage', { token, body: { deviceId, volumeKey: 'test:DISK-1' } })).status === 409, 'registering twice → 409');
  const afterRegister = (await api('GET', '/v1/storage', { token })).data;
  assert(!afterRegister.available.some((v) => v.key === 'test:DISK-1'), 'registered disk no longer offered');
  assert(afterRegister.storages.some((s) => s.id === storageId && s.name === 'My Backup' && s.status === 'available'), 'registered disk listed');

  const files = (headers = {}) => api('GET', `/v1/devices/${deviceId}/files?root=${diskRoot}&path=`, { token, headers });
  const lockedList = await files();
  assert(lockedList.status === 403 && lockedList.data.code === 'STORAGE_LOCKED' && lockedList.data.storageId === storageId, `locked → ${lockedList.status} ${JSON.stringify(lockedList.data)}`);
  const lockedDrive = (await api('GET', `/v1/devices/${deviceId}/drives`, { token })).data.drives.find((d) => d.id === diskRoot);
  assert(lockedDrive.locked === true && lockedDrive.lockedBy.id === storageId && lockedDrive.name === 'My Backup', 'drive shows locked');
  const wrong = await api('POST', `/v1/storage/${storageId}/unlock`, { token, body: { password: 'nope' } });
  assert(wrong.status === 403 && wrong.data.code === 'STORAGE_PASSWORD_INVALID', `wrong password → ${wrong.status}`);
  const unlocked = await api('POST', `/v1/storage/${storageId}/unlock`, { token, body: { password: 'disk-pass' } });
  assert(unlocked.status === 200, `unlock → ${unlocked.status}`);
  const key1 = { 'X-Storage-Unlock': unlocked.data.unlockToken };
  const openList = await files(key1);
  assert(openList.status === 200 && openList.data.entries.some((e) => e.name === 'photo.jpg'), `unlocked list → ${openList.status}`);
  const diskLink = await api('POST', `/v1/devices/${deviceId}/files/link`, { token, headers: key1, body: { root: diskRoot, path: 'photo.jpg' } });
  assert((await api('GET', diskLink.data.url)).data.toString() === 'jpeg bytes', 'stream link works while unlocked');

  // Every other way into the disk needs its password too
  const bypasses = [
    ['share a folder inside it', api('POST', `/v1/devices/${deviceId}/shared-folders`, { token, body: { path: path.join(diskA, 'Private') } })],
    ['folder picker inside it', api('GET', `/v1/devices/${deviceId}/local-folders?path=${encodeURIComponent(diskA)}`, { token })],
    ['copy into it', api('POST', `/v1/devices/${deviceId}/files/copy`, { token, body: { root, paths: ['readme.txt'], destRoot: diskRoot, destPath: '' } })],
    ['share a link to it', api('POST', '/v1/shares', { token, body: { deviceId, items: [{ root: diskRoot, path: 'photo.jpg', name: 'photo.jpg', type: 'file' }], access: 'anyone' } })],
    ['stop sharing it via Manage', api('DELETE', `/v1/devices/${deviceId}/shared-folders/${diskRoot}`, { token })],
    ['remove it', api('DELETE', `/v1/storage/${storageId}`, { token })],
    ['upload to it', api('POST', `/v1/devices/${deviceId}/uploads`, { token, body: { root: diskRoot, path: '', name: 'x.bin', size: 1 } })],
  ];
  for (const [label, request] of bypasses) {
    const res = await request;
    assert(res.status === 403 && res.data.code === 'STORAGE_LOCKED', `${label} without the password → ${res.status} ${JSON.stringify(res.data)}`);
  }

  // Changing the password ends old unlocks and links
  const badChange = await api('PATCH', `/v1/storage/${storageId}`, { token, body: { password: 'new-pass', currentPassword: 'wrong' } });
  assert(badChange.status === 403, `change with the wrong current password → ${badChange.status}`);
  const changed = await api('PATCH', `/v1/storage/${storageId}`, { token, body: { password: 'new-pass', currentPassword: 'disk-pass' } });
  assert(changed.status === 200 && changed.data.storage.isPasswordProtected, `change password → ${changed.status}`);
  assert((await files(key1)).status === 403, 'old unlock token stops working');
  assert((await api('GET', diskLink.data.url)).status === 403, 'old stream link stops working');
  const key2 = { 'X-Storage-Unlock': (await api('POST', `/v1/storage/${storageId}/unlock`, { token, body: { password: 'new-pass' } })).data.unlockToken };

  // Unplugged, then plugged in somewhere else: same storage, same id
  fs.writeFileSync(volumesFile, '[]');
  await waitFor(async () => (await api('GET', '/v1/storage', { token })).data.storages.some((s) => s.id === storageId && s.status === 'detached'), 'disk shown as not connected', 30_000);
  assert((await files(key2)).status === 404, 'detached disk cannot be opened');
  const diskB = path.join(work, 'DiskB-elsewhere');
  fs.renameSync(diskA, diskB);
  fs.writeFileSync(volumesFile, JSON.stringify([{ key: 'test:DISK-1', mountPath: diskB, label: 'Backup Drive' }]));
  await waitFor(async () => (await api('GET', '/v1/storage', { token })).data.storages.some((s) => s.id === storageId && s.status === 'available' && s.path === diskB), 'disk back at its new place', 30_000);
  const moved = await files(key2);
  assert(moved.status === 200 && moved.data.entries.some((e) => e.name === 'photo.jpg'), `re-attached disk browsable → ${moved.status}`);

  const unregistered = await api('DELETE', `/v1/storage/${storageId}`, { token, headers: key2 });
  assert(unregistered.status === 200, `unregister → ${unregistered.status}`);
  await waitFor(async () => (await api('GET', '/v1/storage', { token })).data.available.some((v) => v.key === 'test:DISK-1'), 'removed disk offered again', 30_000);
  ok('Storage devices: attached disk offered, registered with a password, locked everywhere until unlocked, password change ends old access, found again at a new place, removed');

  // The server's own computer: its disks are offered with no agent setup or pairing code
  const serverDisk = path.join(work, 'ServerDisk');
  fs.mkdirSync(serverDisk);
  fs.writeFileSync(path.join(serverDisk, 'server-file.txt'), 'on the server');
  fs.writeFileSync(hostVolumesFile, JSON.stringify([{ key: 'test:HOST-1', mountPath: serverDisk, label: 'Server Disk' }]));
  let hostView;
  await waitFor(async () => {
    hostView = (await api('GET', '/v1/storage', { token })).data;
    return hostView.host?.online && hostView.available.some((v) => v.key === 'test:HOST-1');
  }, "server's own disk offered", 90_000);
  const hostId = hostView.host.deviceId;
  assert(hostView.available.find((v) => v.key === 'test:HOST-1').deviceId === hostId, 'offered on the server computer');
  const listed = (await api('GET', '/v1/devices', { token })).data.find((d) => d.id === hostId);
  assert(listed?.isHost && listed.isActive && listed.name.includes('(this server)'), `server listed as a computer ${JSON.stringify(listed)}`);
  const hostReg = await api('POST', '/v1/storage', { token, body: { deviceId: hostId, volumeKey: 'test:HOST-1', name: 'Server disk' } });
  assert(hostReg.status === 201, `register server disk → ${hostReg.status} ${JSON.stringify(hostReg.data)}`);
  const hostFiles = await api('GET', `/v1/devices/${hostId}/files?root=${hostReg.data.rootId}&path=`, { token });
  assert(hostFiles.status === 200 && hostFiles.data.entries.some((e) => e.name === 'server-file.txt'), `browse server disk → ${hostFiles.status}`);
  const strangerStorage = (await api('GET', '/v1/storage', { token: stranger.token })).data;
  assert(strangerStorage.host === null && !strangerStorage.available.some((v) => v.deviceId === hostId), "other accounts don't get the server's disks");
  assert((await api('GET', `/v1/devices/${hostId}/drives`, { token: stranger.token })).status === 403, "other accounts can't open the server's computer");
  // Removing the server's computer is respected, and Add device offers it back
  assert((await api('DELETE', `/v1/devices/${hostId}`, { token })).status === 200, 'remove server computer');
  const afterRemove = (await api('GET', '/v1/storage', { token })).data;
  assert(afterRemove.host === null && afterRemove.hostRemoved?.name.includes('(this server)'), `removed server offered again ${JSON.stringify(afterRemove.hostRemoved)}`);
  assert(!(await api('GET', '/v1/devices', { token })).data.some((d) => d.isHost), 'removed server stays removed');
  assert((await api('POST', '/v1/storage/server', { token: stranger.token })).status === 403, "other accounts can't add the server's computer");
  const readded = await api('POST', '/v1/storage/server', { token });
  assert(readded.status === 200 && readded.data.deviceId !== hostId, `add server back → ${readded.status} ${JSON.stringify(readded.data)}`);
  await waitFor(async () => {
    const view = (await api('GET', '/v1/storage', { token })).data;
    return view.host?.deviceId === readded.data.deviceId && view.host.online && view.available.some((v) => v.key === 'test:HOST-1');
  }, 'server computer back online with its disk offered again', 90_000);
  ok("Server storage: the server's own disks offered to its owner without pairing, registered and browsed; hidden from other accounts; removing it is respected and Add device adds it back (as a new computer, disks to register again)");

  // Uploads: chunked, out of order, paused, resumed (last chunk as base64 like phones send), byte-identical; cancel cleans up
  assert((await api('POST', `/v1/devices/${deviceId}/files/mkdir`, { token, body: { root, path: '', name: 'Uploads' } })).status === 201, 'mkdir Uploads');
  const putChunk = async (uploadId, index, body, headers = {}) => {
    // index in a header (one URL per upload, like the app); chunk 2 uses the /chunks/:index form
    const url = index === 2 ? `${API}/v1/uploads/${uploadId}/chunks/2` : `${API}/v1/uploads/${uploadId}/chunks`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream', 'X-Chunk-Index': String(index), ...headers },
      body,
    });
    return { status: res.status, data: await res.json() };
  };
  const payload = randomBytes(9 * 1024 * 1024 + 4321);
  const started = await api('POST', `/v1/devices/${deviceId}/uploads`, { token, body: { root, path: 'Uploads', name: 'movie.mkv', size: payload.length } });
  assert(started.status === 201 && started.data.received.length === 0, `start upload → ${started.status} ${JSON.stringify(started.data)}`);
  const { chunkSize } = started.data;
  const uploadId = started.data.upload.id;
  const chunkAt = (i) => payload.subarray(i * chunkSize, (i + 1) * chunkSize);
  assert(Math.ceil(payload.length / chunkSize) === 3, 'three chunks');
  assert((await putChunk(uploadId, 2, chunkAt(2))).status === 200, 'chunk 2');
  const first = await putChunk(uploadId, 0, chunkAt(0));
  assert(first.status === 200 && first.data.receivedBytes === chunkSize + chunkAt(2).length, `chunk 0 → ${JSON.stringify(first.data)}`);
  const midway = await api('GET', `/v1/devices/${deviceId}/files?root=${root}&path=Uploads`, { token });
  assert(midway.data.entries.length === 0, 'an upload in progress is not listed');
  assert((await api('POST', `/v1/uploads/${uploadId}/pause`, { token, body: {} })).data.status === 'paused', 'pause');
  const straggler = await putChunk(uploadId, 1, chunkAt(1));
  assert(straggler.status === 409 && straggler.data.code === 'UPLOAD_PAUSED', `chunk while paused → ${straggler.status}`);
  const resumed = await api('POST', `/v1/uploads/${uploadId}/resume`, { token, body: {} });
  assert(resumed.status === 200 && JSON.stringify(resumed.data.received) === '[0,2]' && resumed.data.upload.status === 'active', `resume → ${JSON.stringify(resumed.data)}`);
  const asText = await putChunk(uploadId, 1, chunkAt(1).toString('base64'), { 'Content-Type': 'text/plain', 'X-Chunk-Encoding': 'base64' });
  assert(asText.status === 200 && asText.data.receivedBytes === payload.length, `base64 chunk → ${asText.status} ${JSON.stringify(asText.data)}`);
  const finished = await api('POST', `/v1/uploads/${uploadId}/complete`, { token, body: {} });
  assert(finished.status === 200 && finished.data.status === 'completed' && finished.data.finalName === 'movie.mkv', `complete → ${JSON.stringify(finished.data)}`);
  assert(sha(fs.readFileSync(path.join(share, 'Uploads', 'movie.mkv'))) === sha(payload), 'uploaded file is byte-identical');

  const again = await api('POST', `/v1/devices/${deviceId}/uploads`, { token, body: { root, path: 'Uploads', name: 'movie.mkv', size: 5 } });
  assert((await putChunk(again.data.upload.id, 0, Buffer.from('hello'))).status === 200, 'small upload chunk');
  assert((await api('POST', `/v1/uploads/${again.data.upload.id}/complete`, { token, body: {} })).data.finalName === 'movie (1).mkv', 'never overwrites');
  const replacing = await api('POST', `/v1/devices/${deviceId}/uploads`, { token, body: { root, path: 'Uploads', name: 'movie (1).mkv', size: 5, replace: true } });
  assert((await putChunk(replacing.data.upload.id, 0, Buffer.from('HELLO'))).status === 200, 'replacing upload chunk');
  assert((await api('POST', `/v1/uploads/${replacing.data.upload.id}/complete`, { token, body: {} })).data.finalName === 'movie (1).mkv', 'replace keeps the name');
  assert(fs.readFileSync(path.join(share, 'Uploads', 'movie (1).mkv'), 'utf8') === 'HELLO', 'replace overwrote the file');

  const dropped = await api('POST', `/v1/devices/${deviceId}/uploads`, { token, body: { root, path: 'Uploads', name: 'unwanted.bin', size: chunkSize + 1 } });
  await putChunk(dropped.data.upload.id, 0, randomBytes(chunkSize));
  assert((await api('DELETE', `/v1/uploads/${dropped.data.upload.id}`, { token })).data.status === 'cancelled', 'cancel');
  assert(JSON.stringify(fs.readdirSync(path.join(share, 'Uploads')).sort()) === '["movie (1).mkv","movie.mkv"]', `cancel removed temp files: ${fs.readdirSync(path.join(share, 'Uploads'))}`);

  const history = await api('GET', '/v1/uploads', { token });
  assert(history.data.length === 4 && history.data.some((u) => u.id === uploadId && u.status === 'completed' && u.deviceName === 'E2E PC'), 'upload history');
  assert((await api('GET', '/v1/uploads', { token: stranger.token })).data.length === 0, "others don't see my uploads");
  assert((await api('POST', `/v1/uploads/${uploadId}/resume`, { token: stranger.token, body: {} })).status === 404, "others can't touch my uploads");
  assert((await api('DELETE', '/v1/uploads', { token })).data.removed === 4, 'clear finished');
  ok('Uploads: 3 chunks out of order, pause blocks stragglers, resume reports missing parts, base64 chunk, byte-identical, no overwrite unless replace, cancel cleans up, history');

  // Photo previews (HEIC converted) and recursive search
  const sharp = require(require.resolve('sharp', { paths: [path.join(ROOT, 'client-service')] }));
  fs.mkdirSync(path.join(share, 'Pictures', 'Trip'), { recursive: true });
  await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#2266aa' } }).jpeg().toFile(path.join(share, 'Pictures', 'Trip', 'beach.jpg'));
  fs.copyFileSync(path.join(ROOT, 'client-service', '__tests__', 'fixtures', 'sample.heic'), path.join(share, 'Pictures', 'Trip', 'iphone.heic'));
  const linkTo = async (p) => (await api('POST', `/v1/devices/${deviceId}/files/link`, { token, body: { root, path: p } })).data.url;
  const tile = await api('GET', `${await linkTo('Pictures/Trip/beach.jpg')}?preview=320`);
  const tileInfo = await sharp(tile.data).metadata();
  assert(tile.status === 200 && tile.headers.get('content-type') === 'image/jpeg' && tileInfo.width === 320, `tile preview → ${tile.status} ${tileInfo.width}`);
  const heic = await api('GET', `${await linkTo('Pictures/Trip/iphone.heic')}?preview=1600`);
  assert(heic.status === 200 && (await sharp(heic.data).metadata()).format === 'jpeg', `HEIC preview → ${heic.status}`);
  const original = await api('GET', await linkTo('Pictures/Trip/beach.jpg'));
  assert(original.data.length > tile.data.length * 5, 'previews are much smaller than originals');
  assert(original.headers.get('cdn-cache-control') === 'no-store', 'CDN told not to cache file streams');
  const found = await api('GET', `/v1/devices/${deviceId}/files/search?root=${root}&path=&q=${encodeURIComponent('TRIP')}`, { token });
  assert(found.status === 200 && found.data.results.some((r) => r.path === 'Pictures/Trip' && r.type === 'dir'), `search → ${found.status} ${JSON.stringify(found.data)}`);
  const deep = await api('GET', `/v1/devices/${deviceId}/files/search?root=${root}&path=Pictures&q=iphone`, { token });
  assert(deep.data.results.map((r) => r.path).join() === 'Pictures/Trip/iphone.heic', 'search finds files deeper down');
  assert((await api('GET', `/v1/devices/${deviceId}/files/search?root=${root}&path=&q=`, { token })).status === 400, 'empty search refused');
  ok('Photo previews (320 px tile, HEIC → JPEG, far smaller than originals, no CDN caching) and recursive search');

  // Security
  const escape = await api('GET', `/v1/devices/${deviceId}/files/content?root=${root}&path=../outside-secret.txt`, { token });
  assert(escape.status === 403, `traversal → ${escape.status}`);
  // (reuses an account from the sharing step: sign-up is rate limited to 3 per minute)
  const other = await api('GET', `/v1/devices/${deviceId}/drives`, { token: stranger.token });
  assert(other.status === 403, `other user → ${other.status}`);
  ok("Path traversal blocked (403); another user can't access the device (403)");

  // Revocation
  const del = await api('DELETE', `/v1/devices/${deviceId}`, { token });
  assert(del.status === 200, 'delete device');
  await waitFor(() => agent.exitCode !== null, 'agent exit after revocation', 15_000);
  const after = await api('GET', `/v1/devices/${deviceId}/drives`, { token });
  assert(after.status === 404, `deleted device → ${after.status}`);
  // The same computer (same device id) can be paired again after being removed
  const { deviceUuid } = JSON.parse(fs.readFileSync(path.join(work, 'agent.json'), 'utf8'));
  const reinit = await api('POST', '/v1/devices/register-init', { body: { deviceName: 'E2E PC', deviceType: 'WINDOWS', deviceUuid } });
  assert(reinit.status === 200, `pair again: init → ${reinit.status} ${JSON.stringify(reinit.data)}`);
  const repaired = await api('POST', '/v1/devices/register-confirm', { token, body: { registrationCode: reinit.data.registrationCode } });
  assert(repaired.status === 200 && repaired.data.deviceId && repaired.data.deviceId !== deviceId, `pair again: confirm → ${repaired.status} ${JSON.stringify(repaired.data)}`);
  ok('Deleting the device disconnected the agent and revoked access; the computer can be paired again');

  console.log('\nALL CHECKS PASSED\n');
}

async function cleanup() {
  for (const child of children) if (child.exitCode === null) child.kill();
  if (pg) await pg.stop().catch(() => {});
  fs.rmSync(work, { recursive: true, force: true });
}

main()
  .then(cleanup)
  .catch(async (error) => {
    console.error(`\n✗ ${error.message}`);
    for (const child of children) console.error(`\n--- ${child.spawnargs.slice(-1)} output ---\n${child.output.slice(-3000)}`);
    await cleanup();
    process.exit(1);
  });
