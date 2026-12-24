/**
 * Relay integration tests
 * Real Nest HTTP server + real WebSocket relay; the PC agent is simulated by
 * a ws client speaking the relay protocol, and the database is mocked.
 */

import { randomBytes, createHash } from 'crypto';
import { AddressInfo } from 'net';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import WebSocket from 'ws';
import * as bcrypt from 'bcrypt';
import { DatabaseService } from '../../src/database/database.service';
import { DatabaseModule } from '../../src/database/database.module';
import { DeviceModule } from '../../src/modules/devices/device.module';
import { signToken } from '../../src/modules/auth/tokens';
import { RelayRegistry } from '../../src/modules/relay/relay.registry';
import { RELAY_PATH } from '../../src/modules/relay/relay.protocol';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const DEVICE_ID = '33333333-3333-4333-8333-333333333333';
const LOCKED_DEVICE_ID = '44444444-4444-4444-8444-444444444444';

const FILE = randomBytes(10 * 1024 * 1024 + 123); // > several chunks
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

describe('Relay (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let wsUrl: string;
  let agent: WebSocket | undefined;
  let lockedHash: string;
  const cancelled: string[] = [];
  const operations: any[] = [];

  const userToken = signToken({ sub: USER_ID, type: 'access' }, 600);
  const deviceToken = signToken({ sub: DEVICE_ID, type: 'device' }, 600);

  const deviceRow = (id: string, extra: object = {}) => ({
    id,
    user_id: USER_ID,
    device_name: 'Office PC',
    device_type: 'WINDOWS',
    is_password_protected: false,
    device_password_hash: null,
    last_seen_at: null,
    created_at: new Date(),
    ...extra,
  });

  const db = {
    query: jest.fn().mockResolvedValue([]),
    queryOne: jest.fn(async (_sql: string, params: unknown[]) => {
      if (params[0] === DEVICE_ID) return deviceRow(DEVICE_ID);
      if (params[0] === LOCKED_DEVICE_ID) {
        return deviceRow(LOCKED_DEVICE_ID, {
          is_password_protected: true,
          device_password_hash: lockedHash,
        });
      }
      return null;
    }),
  };

  /** Fake agent: serves `drives`, `list`, and `read` of FILE with range support. */
  const ALL_OPERATIONS = 'drives,list,read,detect,localList,addShare,removeShare,mkdir,rename,delete,copy,move,stat,uploadStart,uploadChunk,uploadComplete,uploadCancel,preview,search,volumes';
  function startAgent(token = deviceToken, capabilities: string | null = ALL_OPERATIONS): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (capabilities) headers['x-pcs-agent-capabilities'] = capabilities;
      const ws = new WebSocket(wsUrl, { headers });
      const reads = new Map<string, { paused: boolean; cancelled: boolean }>();

      ws.on('message', async (raw) => {
        const msg = JSON.parse(raw.toString());
        const reply = (m: object) => ws.send(JSON.stringify(m));

        if (msg.t === 'cancel') {
          cancelled.push(msg.id);
          const r = reads.get(msg.id);
          if (r) r.cancelled = true;
          return;
        }
        if (msg.t === 'pause' || msg.t === 'resume') {
          const r = reads.get(msg.id);
          if (r) r.paused = msg.t === 'pause';
          return;
        }
        if (msg.t !== 'req') return;

        if (msg.op === 'drives') {
          return reply({
            t: 'res', id: msg.id, ok: true,
            data: [{ id: 'root-d', name: 'Data (D:)', totalBytes: 100, freeBytes: 40 }],
          });
        }
        if (msg.op === 'detect') {
          return reply({ t: 'res', id: msg.id, ok: true, data: [
            { path: 'C:\\', name: 'C:', kind: 'drive', isSystem: true, shared: false, totalBytes: 100, freeBytes: 50 },
            { path: 'C:\\Users\\me\\Pictures', name: 'Pictures', kind: 'folder', isSystem: false, shared: true, totalBytes: 0, freeBytes: 0 },
          ] });
        }
        if (msg.op === 'localList') {
          return reply({ t: 'res', id: msg.id, ok: true, data: { path: msg.path, parent: '', folders: [{ name: 'Holiday', path: `${msg.path}\\Holiday` }], truncated: false } });
        }
        if (msg.op === 'addShare') {
          if (msg.path === 'C:\\nope') {
            return reply({ t: 'res', id: msg.id, ok: false, error: { code: 'NOT_FOUND', message: 'That folder no longer exists' } });
          }
          return reply({ t: 'res', id: msg.id, ok: true, data: [{ id: 'new-root', name: msg.name || 'Holiday', path: msg.path, source: 'ui', totalBytes: 1, freeBytes: 1 }] });
        }
        if (msg.op === 'removeShare') {
          return reply({ t: 'res', id: msg.id, ok: true, data: [] });
        }
        if (['mkdir', 'rename', 'delete', 'copy', 'move', 'stat'].includes(msg.op)) {
          operations.push(msg);
          if (msg.op === 'rename' && msg.newName === 'taken.txt') {
            return reply({ t: 'res', id: msg.id, ok: false, error: { code: 'ALREADY_EXISTS', message: 'An item with this name already exists' } });
          }
          if (msg.op === 'delete' && msg.paths.includes('locked.txt')) {
            return reply({ t: 'res', id: msg.id, ok: false, error: { code: 'READ_ONLY', message: 'Changes are turned off' } });
          }
          const data = {
            mkdir: { name: msg.name },
            rename: { name: msg.newName },
            delete: { deleted: (msg.paths || []).length },
            copy: { names: (msg.paths || []).map((p: string) => p.split('/').pop()) },
            move: { names: (msg.paths || []).map((p: string) => p.split('/').pop()) },
            stat: { files: 2, folders: 1, totalBytes: 300, truncated: false, items: [] },
          }[msg.op as string];
          return reply({ t: 'res', id: msg.id, ok: true, data });
        }
        if (msg.op === 'list') {
          if (msg.path === '../etc') {
            return reply({ t: 'res', id: msg.id, ok: false, error: { code: 'FORBIDDEN_PATH', message: 'Path escapes the shared root' } });
          }
          return reply({
            t: 'res', id: msg.id, ok: true,
            data: { path: msg.path, truncated: false, entries: [{ name: 'movie.mp4', type: 'file', size: FILE.length, modifiedAt: new Date(0).toISOString() }] },
          });
        }
        if (msg.op === 'read') {
          if (msg.path === 'missing.txt') {
            return reply({ t: 'res', id: msg.id, ok: false, error: { code: 'NOT_FOUND', message: 'File not found' } });
          }
          const total = FILE.length;
          let start = 0;
          let end = total - 1;
          if (msg.range?.suffix) start = Math.max(0, total - msg.range.suffix);
          if (msg.range?.start !== undefined) start = msg.range.start;
          if (msg.range?.end !== undefined) end = Math.min(msg.range.end, total - 1);

          reply({ t: 'res', id: msg.id, ok: true, data: { name: String(msg.path).split('/').pop(), totalSize: total, start, end, modifiedAt: new Date(0).toISOString() } });

          const state = { paused: false, cancelled: false };
          reads.set(msg.id, state);
          const idBuf = Buffer.from(msg.id, 'ascii');
          for (let pos = start; pos <= end; pos += 64 * 1024) {
            if (state.cancelled) return;
            while (state.paused && !state.cancelled) await new Promise((r) => setTimeout(r, 5));
            ws.send(Buffer.concat([idBuf, FILE.subarray(pos, Math.min(pos + 64 * 1024, end + 1))]));
            await new Promise((r) => setImmediate(r));
          }
          reply({ t: 'end', id: msg.id });
        }
      });
      ws.once('open', () => resolve(ws));
      ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
      ws.once('error', reject);
    });
  }

  async function waitForOnline(online: boolean) {
    const registry = app.get(RelayRegistry);
    for (let i = 0; i < 100 && registry.isOnline(DEVICE_ID) !== online; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  beforeAll(async () => {
    lockedHash = await bcrypt.hash('device-pass', 4);
    const moduleRef = await Test.createTestingModule({ imports: [DatabaseModule, DeviceModule] })
      .overrideProvider(DatabaseService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0);
    const port = (app.getHttpServer().address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}${RELAY_PATH}`;
  });

  afterEach(async () => {
    if (agent) {
      agent.close();
      agent = undefined;
      await waitForOnline(false);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  const api = () => request(baseUrl);
  const auth = { Authorization: `Bearer ${userToken}` };

  describe('agent connection', () => {
    it('rejects an agent without a valid device token', async () => {
      await expect(startAgent('bogus')).rejects.toThrow('HTTP 401');
      const userTokenAsDevice = signToken({ sub: DEVICE_ID, type: 'access' }, 60);
      await expect(startAgent(userTokenAsDevice)).rejects.toThrow('HTTP 401');
    });

    it('rejects an agent whose device was deleted', async () => {
      const ghost = signToken({ sub: '55555555-5555-4555-8555-555555555555', type: 'device' }, 60);
      await expect(startAgent(ghost)).rejects.toThrow('HTTP 401');
    });

    it('marks the device online while connected', async () => {
      agent = await startAgent();
      await waitForOnline(true);
      expect(app.get(RelayRegistry).isOnline(DEVICE_ID)).toBe(true);
    });
  });

  describe('browsing', () => {
    it('returns 503 when the device is offline', async () => {
      const res = await api().get(`/api/v1/devices/${DEVICE_ID}/drives`).set(auth);
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('DEVICE_OFFLINE');
    });

    it('requires a user token', async () => {
      const res = await api().get(`/api/v1/devices/${DEVICE_ID}/drives`);
      expect(res.status).toBe(401);
    });

    it("refuses access to another user's device", async () => {
      const other = signToken({ sub: OTHER_USER_ID, type: 'access' }, 60);
      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/drives`)
        .set({ Authorization: `Bearer ${other}` });
      expect(res.status).toBe(403);
    });

    it('lists drives and directories through the agent', async () => {
      agent = await startAgent();
      await waitForOnline(true);

      const drives = await api().get(`/api/v1/devices/${DEVICE_ID}/drives`).set(auth);
      expect(drives.status).toBe(200);
      expect(drives.body.drives[0]).toMatchObject({ id: 'root-d', name: 'Data (D:)' });

      const list = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/files`)
        .query({ root: 'root-d', path: 'Videos' })
        .set(auth);
      expect(list.status).toBe(200);
      expect(list.body.entries[0].name).toBe('movie.mp4');
    });

    it('maps agent path errors to HTTP status codes', async () => {
      agent = await startAgent();
      await waitForOnline(true);

      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/files`)
        .query({ root: 'root-d', path: '../etc' })
        .set(auth);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN_PATH');
    });
  });

  describe('streaming', () => {
    beforeEach(async () => {
      agent = await startAgent();
      await waitForOnline(true);
    });

    it('streams a whole file intact', async () => {
      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/files/content`)
        .query({ root: 'root-d', path: 'movie.mp4' })
        .set(auth)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('video/mp4');
      expect(res.headers['accept-ranges']).toBe('bytes');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(Number(res.headers['content-length'])).toBe(FILE.length);
      expect(sha(res.body)).toBe(sha(FILE));
    });

    it('serves byte ranges with 206', async () => {
      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/files/content`)
        .query({ root: 'root-d', path: 'movie.mp4' })
        .set({ ...auth, Range: 'bytes=100-1099' })
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });

      expect(res.status).toBe(206);
      expect(res.headers['content-range']).toBe(`bytes 100-1099/${FILE.length}`);
      expect(res.body.equals(FILE.subarray(100, 1100))).toBe(true);
    });

    it('returns 404 for a missing file', async () => {
      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/files/content`)
        .query({ root: 'root-d', path: 'missing.txt' })
        .set(auth);
      expect(res.status).toBe(404);
    });

    it('cancels the read on the agent when the client disconnects', async () => {
      const before = cancelled.length;
      await new Promise<void>((resolve) => {
        const http = require('http');
        const req = http.get(
          `${baseUrl}/api/v1/devices/${DEVICE_ID}/files/content?root=root-d&path=movie.mp4`,
          { headers: auth },
          (res: any) => {
            res.once('data', () => {
              req.destroy();
              resolve();
            });
          }
        );
      });
      for (let i = 0; i < 100 && cancelled.length === before; i++) {
        await new Promise((r) => setTimeout(r, 10));
      }
      expect(cancelled.length).toBeGreaterThan(before);
    });
  });

  describe('shared-folder management', () => {
    beforeEach(async () => {
      agent = await startAgent();
      await waitForOnline(true);
    });

    it('returns current shares and detected drives/folders', async () => {
      const res = await api().get(`/api/v1/devices/${DEVICE_ID}/shared-folders`).set(auth);
      expect(res.status).toBe(200);
      expect(res.body.shared[0]).toMatchObject({ id: 'root-d', name: 'Data (D:)' });
      expect(res.body.detected.map((d: any) => d.name)).toEqual(['C:', 'Pictures']);
    });

    it('lists folders on the PC for the folder picker', async () => {
      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/local-folders`)
        .query({ path: 'C:\\Users' })
        .set(auth);
      expect(res.status).toBe(200);
      expect(res.body.folders[0].name).toBe('Holiday');
    });

    it('adds and removes a shared folder', async () => {
      const added = await api()
        .post(`/api/v1/devices/${DEVICE_ID}/shared-folders`)
        .set(auth)
        .send({ path: 'C:\\Users\\me\\Holiday', name: 'Trips' });
      expect(added.status).toBe(201);
      expect(added.body.shared[0]).toMatchObject({ name: 'Trips', source: 'ui' });

      const removed = await api().delete(`/api/v1/devices/${DEVICE_ID}/shared-folders/new-root`).set(auth);
      expect(removed.status).toBe(200);
      expect(removed.body.shared).toEqual([]);
    });

    it('maps agent errors and validates input', async () => {
      const missing = await api().post(`/api/v1/devices/${DEVICE_ID}/shared-folders`).set(auth).send({ path: 'C:\\nope' });
      expect(missing.status).toBe(404);
      const empty = await api().post(`/api/v1/devices/${DEVICE_ID}/shared-folders`).set(auth).send({ path: '' });
      expect(empty.status).toBe(400);
    });

    it("refuses another user's device", async () => {
      const other = signToken({ sub: OTHER_USER_ID, type: 'access' }, 60);
      const res = await api()
        .get(`/api/v1/devices/${DEVICE_ID}/shared-folders`)
        .set({ Authorization: `Bearer ${other}` });
      expect(res.status).toBe(403);
    });
  });

  describe('file operations', () => {
    beforeEach(async () => {
      agent = await startAgent();
      await waitForOnline(true);
      operations.length = 0;
    });

    const post = (op: string, body: object, headers: Record<string, string> = auth) =>
      api().post(`/api/v1/devices/${DEVICE_ID}/files/${op}`).set(headers).send(body);

    it('creates a folder, renames, copies, moves, deletes and reports properties', async () => {
      expect((await post('mkdir', { root: 'root-d', path: 'Docs', name: 'New' })).body).toEqual({ name: 'New' });
      expect((await post('rename', { root: 'root-d', path: 'a.txt', newName: 'b.txt' })).body).toEqual({ name: 'b.txt' });
      const copy = await post('copy', { root: 'root-d', paths: ['Docs/a.txt', 'Docs/b.txt'], destRoot: 'root-e', destPath: 'Backup' });
      expect(copy.status).toBe(201);
      expect(copy.body.names).toEqual(['a.txt', 'b.txt']);
      expect((await post('move', { root: 'root-d', paths: ['x.txt'], destRoot: 'root-d', destPath: '' })).body.names).toEqual(['x.txt']);
      expect((await post('delete', { root: 'root-d', paths: ['a.txt', 'Old'] })).body).toEqual({ deleted: 2 });
      expect((await post('stat', { root: 'root-d', paths: ['Docs'] })).body).toMatchObject({ files: 2, totalBytes: 300 });

      expect(operations.map((o) => o.op)).toEqual(['mkdir', 'rename', 'copy', 'move', 'delete', 'stat']);
      expect(operations[2]).toMatchObject({ destRoot: 'root-e', destPath: 'Backup' });
    });

    it('maps agent errors: clash → 409, read-only → 403', async () => {
      expect((await post('rename', { root: 'root-d', path: 'a.txt', newName: 'taken.txt' })).status).toBe(409);
      const locked = await post('delete', { root: 'root-d', paths: ['locked.txt'] });
      expect(locked.status).toBe(403);
      expect(locked.body.code).toBe('READ_ONLY');
    });

    it('tells the user to restart an out-of-date agent instead of failing', async () => {
      agent!.close();
      await waitForOnline(false);
      agent = await startAgent(deviceToken, null); // an agent from before capabilities existed
      await waitForOnline(true);

      const res = await post('mkdir', { root: 'root-d', path: '', name: 'New' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('AGENT_OUTDATED');
      expect(res.body.error).toMatch(/Restart it/);
      expect(operations).toHaveLength(0); // never sent to the agent

      // Browsing still works with old agents
      expect((await api().get(`/api/v1/devices/${DEVICE_ID}/drives`).set(auth)).status).toBe(200);
    });

    it('validates input before reaching the agent', async () => {
      expect((await post('delete', { root: 'root-d', paths: [] })).status).toBe(400);
      expect((await post('delete', { root: 'root-d', paths: [''] })).status).toBe(400); // the share root itself
      expect((await post('rename', { root: 'root-d', path: 'a.txt', newName: '  ' })).status).toBe(400);
      expect((await post('copy', { root: 'root-d', paths: ['a'], destPath: '' })).status).toBe(400); // no destRoot
      const tooMany = Array.from({ length: 1001 }, (_, i) => `f${i}`);
      expect((await post('delete', { root: 'root-d', paths: tooMany })).status).toBe(400);
      expect(operations).toHaveLength(0);
    });

    it("requires auth and refuses another user's device", async () => {
      expect((await post('delete', { root: 'root-d', paths: ['a.txt'] }, {})).status).toBe(401);
      const other = signToken({ sub: OTHER_USER_ID, type: 'access' }, 60);
      expect((await post('delete', { root: 'root-d', paths: ['a.txt'] }, { Authorization: `Bearer ${other}` })).status).toBe(403);
      expect(operations).toHaveLength(0);
    });
  });

  describe('signed stream links (for <video>, <audio>, <img>, PDF viewers)', () => {
    beforeEach(async () => {
      agent = await startAgent();
      await waitForOnline(true);
    });

    const createLink = (body: object, headers: Record<string, string> = auth) =>
      api().post(`/api/v1/devices/${DEVICE_ID}/files/link`).set(headers).send(body);

    const binary = (r: any, cb: any) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    };

    it('creates a link that streams with Range requests and no auth header', async () => {
      const link = await createLink({ root: 'root-d', path: 'Videos/movie.mp4' });
      expect(link.status).toBe(201);
      expect(link.body.url).toMatch(/^\/v1\/files\/stream\/[^/]+\/movie\.mp4$/);
      expect(link.body.expiresIn).toBeGreaterThan(0);

      const res = await api()
        .get(`/api${link.body.url}`)
        .set('Range', 'bytes=1048576-2097151')
        .buffer(true)
        .parse(binary);

      expect(res.status).toBe(206);
      expect(res.headers['content-type']).toBe('video/mp4');
      expect(res.headers['accept-ranges']).toBe('bytes');
      expect(res.headers['content-range']).toBe(`bytes 1048576-2097151/${FILE.length}`);
      // Non-scriptable media must not be sandboxed (that breaks PDF viewers)
      expect(res.headers['content-security-policy']).toBeUndefined();
      expect(res.body.equals(FILE.subarray(1048576, 2097152))).toBe(true);
    });

    it('serves an attachment when download=1', async () => {
      const link = await createLink({ root: 'root-d', path: 'Videos/movie.mp4' });
      const res = await api().get(`/api${link.body.url}?download=1`).set('Range', 'bytes=0-9');
      expect(res.headers['content-disposition']).toMatch(/^attachment;/);
    });

    it('sandboxes scriptable types such as HTML and SVG', async () => {
      const link = await createLink({ root: 'root-d', path: 'page.html' });
      const res = await api().get(`/api${link.body.url}`).set('Range', 'bytes=0-9');
      expect(res.headers['content-security-policy']).toMatch(/sandbox/);
    });

    it('creates links for many files at once (thumbnails)', async () => {
      const res = await api()
        .post(`/api/v1/devices/${DEVICE_ID}/files/links`)
        .set(auth)
        .send({ root: 'root-d', paths: ['Photos/a.jpg', 'Photos/b.png'] });

      expect(res.status).toBe(201);
      expect(Object.keys(res.body.links)).toEqual(['Photos/a.jpg', 'Photos/b.png']);
      expect(res.body.links['Photos/b.png']).toMatch(/^\/v1\/files\/stream\/[^/]+\/b\.png$/);

      const image = await api().get(`/api${res.body.links['Photos/a.jpg']}`).set('Range', 'bytes=0-3');
      expect(image.status).toBe(206);
    });

    it('limits and validates batch link requests', async () => {
      const tooMany = Array.from({ length: 501 }, (_, i) => `f${i}.jpg`);
      const big = await api().post(`/api/v1/devices/${DEVICE_ID}/files/links`).set(auth).send({ root: 'root-d', paths: tooMany });
      expect(big.status).toBe(400);
      const bad = await api().post(`/api/v1/devices/${DEVICE_ID}/files/links`).set(auth).send({ root: 'root-d', paths: [''] });
      expect(bad.status).toBe(400);
    });

    it('requires auth and device access to create a link', async () => {
      expect((await createLink({ root: 'root-d', path: 'a.mp4' }, {})).status).toBe(401);

      const other = signToken({ sub: OTHER_USER_ID, type: 'access' }, 60);
      const res = await createLink({ root: 'root-d', path: 'a.mp4' }, { Authorization: `Bearer ${other}` });
      expect(res.status).toBe(403);
    });

    it('rejects a missing path', async () => {
      expect((await createLink({ root: 'root-d', path: '' })).status).toBe(400);
    });

    it('rejects invalid, expired, or wrong-type tokens', async () => {
      expect((await api().get('/api/v1/files/stream/garbage/x.mp4')).status).toBe(401);

      const expired = signToken(
        { sub: USER_ID, type: 'file-access', deviceId: DEVICE_ID, root: 'root-d', path: 'movie.mp4' },
        -10
      );
      expect((await api().get(`/api/v1/files/stream/${expired}/movie.mp4`)).status).toBe(401);

      // A normal access token is not a file link
      expect((await api().get(`/api/v1/files/stream/${userToken}/movie.mp4`)).status).toBe(401);
    });

    it("stops working if the link's owner no longer owns the device", async () => {
      const stolen = signToken(
        { sub: OTHER_USER_ID, type: 'file-access', deviceId: DEVICE_ID, root: 'root-d', path: 'movie.mp4' },
        60
      );
      expect((await api().get(`/api/v1/files/stream/${stolen}/movie.mp4`)).status).toBe(403);
    });
  });

  describe('password-protected device', () => {
    it('requires an unlock token, issued for the right password', async () => {
      const locked = await api().get(`/api/v1/devices/${LOCKED_DEVICE_ID}/drives`).set(auth);
      expect(locked.status).toBe(403);

      const wrong = await api()
        .post(`/api/v1/devices/${LOCKED_DEVICE_ID}/unlock`)
        .set(auth)
        .send({ password: 'nope' });
      expect(wrong.status).toBe(403);

      const ok = await api()
        .post(`/api/v1/devices/${LOCKED_DEVICE_ID}/unlock`)
        .set(auth)
        .send({ password: 'device-pass' });
      expect(ok.status).toBe(200);

      // Unlocked, but the (locked) device has no agent connected
      const unlocked = await api()
        .get(`/api/v1/devices/${LOCKED_DEVICE_ID}/drives`)
        .set({ ...auth, 'X-Device-Unlock': ok.body.unlockToken });
      expect(unlocked.status).toBe(503);
    });
  });
});
