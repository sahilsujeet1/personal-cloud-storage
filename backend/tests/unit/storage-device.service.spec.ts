/**
 * StorageDeviceService: storage password enforcement (by location, not just id),
 * agent snapshots (untrusted input, never touching protection), lockout, links.
 */

import { EventEmitter } from 'events';
import * as bcrypt from 'bcrypt';
import { signToken } from '../../src/modules/auth/tokens';
import { RelayRegistry } from '../../src/modules/relay/relay.registry';
import { DriveInfo, VolumeInfo } from '../../src/modules/relay/relay.protocol';
import { insidePath, sanitizeShares, StorageDeviceService } from '../../src/modules/devices/storage-device.service';
import { StorageLockedError, StoragePasswordError, StorageThrottledError } from '../../src/modules/devices/storage.types';

const USER = 'user-1';
const DEVICE = '11111111-1111-1111-1111-111111111111';
const STORAGE = '22222222-2222-2222-2222-222222222222';

class FakeConnection extends EventEmitter {
  isOpen = true;
  capabilities = new Set(['drives', 'list', 'read', 'addShare', 'removeShare', 'volumes']);
  request = jest.fn();
  constructor(public deviceId: string) {
    super();
  }
  close() {
    this.isOpen = false;
  }
}

function row(extra: Record<string, unknown> = {}) {
  return {
    id: STORAGE,
    device_id: DEVICE,
    root_id: 'r_disk',
    volume_key: 'uuid:DISK',
    kind: 'volume',
    source: 'ui',
    name: 'Backup',
    last_path: 'E:\\',
    total_bytes: 100,
    is_password_protected: true,
    password_hash: null as string | null,
    password_version: 3,
    failed_attempts: 0,
    locked_until: null as Date | null,
    device_type: 'WINDOWS',
    user_id: USER,
    ...extra,
  };
}

const share = (extra: Partial<DriveInfo>): DriveInfo => ({
  id: 'x', name: 'x', totalBytes: 1, freeBytes: 1, status: 'available', kind: 'folder', source: 'ui', ...extra,
});

describe('StorageDeviceService', () => {
  let rows: ReturnType<typeof row>[];
  let db: { query: jest.Mock; queryOne: jest.Mock };
  let relay: RelayRegistry;
  let connection: FakeConnection;
  let service: StorageDeviceService;

  const unlockToken = (extra: Record<string, unknown> = {}) =>
    signToken({ sub: USER, type: 'storage-unlock', storageId: STORAGE, deviceId: DEVICE, pwv: 3, ...extra }, 60);

  async function report(shares: DriveInfo[], volumes: VolumeInfo[] = [], from: FakeConnection = connection) {
    from.emit('storage', { t: 'event', event: 'storage', volumes, shares });
    await new Promise((r) => setImmediate(r));
  }

  beforeEach(async () => {
    rows = [row()];
    db = {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('s.is_password_protected')) return rows.filter((r) => r.device_id === params[0] && r.is_password_protected);
        if (sql.includes('FROM storage_devices s JOIN devices d ON d.id = s.device_id') && sql.includes('s.device_id = $1')) {
          return rows.filter((r) => r.device_id === params[0]);
        }
        return [];
      }),
      queryOne: jest.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('WHERE s.id = $1')) return rows.find((r) => r.id === params[0]) ?? null;
        return null;
      }),
    };
    relay = new RelayRegistry();
    connection = new FakeConnection(DEVICE);
    relay.register(connection as any);
    service = new StorageDeviceService(db as any, relay, { assertCanAccess: jest.fn() } as any, { ensureForUser: jest.fn().mockResolvedValue(null) } as any);
    service.onModuleInit();
    await report([
      share({ id: 'r_disk', path: 'E:\\', kind: 'volume', volumeKey: 'uuid:DISK' }),
      share({ id: 'f_movies', path: 'E:\\Movies', containingVolumeKey: 'uuid:DISK' }),
      share({ id: 'f_c', path: 'C:\\', nestedVolumeKeys: ['uuid:DISK'] }),
      share({ id: 'f_docs', path: 'D:\\Docs' }),
    ]);
  });

  afterEach(() => service.onModuleDestroy());

  describe('assertRootAccess', () => {
    it('needs the password for the disk itself, folders on it, and folders that contain it', async () => {
      for (const root of ['r_disk', 'f_movies', 'f_c']) {
        await expect(service.assertRootAccess(USER, DEVICE, [root])).rejects.toBeInstanceOf(StorageLockedError);
        await expect(service.assertRootAccess(USER, DEVICE, [root], unlockToken())).resolves.toEqual([[STORAGE, 3]]);
      }
    });

    it('leaves unrelated storages alone', async () => {
      await expect(service.assertRootAccess(USER, DEVICE, ['f_docs'])).resolves.toEqual([]);
    });

    it('protects a folder share overlapping a protected folder (by path, not id)', async () => {
      rows = [row({ root_id: 'f_docs', volume_key: null, kind: 'folder' })];
      await report([share({ id: 'f_docs', path: 'D:\\Docs' }), share({ id: 'f_sub', path: 'd:\\docs\\private' })]);
      await expect(service.assertRootAccess(USER, DEVICE, ['f_sub'])).rejects.toBeInstanceOf(StorageLockedError);
    });

    it('checks the destination of a copy too', async () => {
      await expect(service.assertRootAccess(USER, DEVICE, ['f_docs', 'r_disk'])).rejects.toBeInstanceOf(StorageLockedError);
    });

    it('rejects tokens for another user, computer, storage or an old password', async () => {
      for (const extra of [{ sub: 'other' }, { deviceId: 'other' }, { storageId: 'other' }, { pwv: 2 }]) {
        await expect(service.assertRootAccess(USER, DEVICE, ['r_disk'], unlockToken(extra))).rejects.toBeInstanceOf(StorageLockedError);
      }
      const forged = unlockToken().slice(0, -2) + 'xx';
      await expect(service.assertRootAccess(USER, DEVICE, ['r_disk'], forged)).rejects.toBeInstanceOf(StorageLockedError);
    });

    it('caps the unlock header', async () => {
      const many = Array.from({ length: 21 }, () => unlockToken()).join(',');
      await expect(service.assertRootAccess(USER, DEVICE, ['r_disk'], many)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('asks the agent about a root it has not reported yet, then decides', async () => {
      connection.request.mockResolvedValueOnce([
        share({ id: 'r_disk', path: 'E:\\', kind: 'volume', volumeKey: 'uuid:DISK' }),
        share({ id: 'f_new', path: 'E:\\New', containingVolumeKey: 'uuid:DISK' }),
      ]);
      await expect(service.assertRootAccess(USER, DEVICE, ['f_new'])).rejects.toBeInstanceOf(StorageLockedError);
      expect(connection.request).toHaveBeenCalledWith({ op: 'drives' });
    });

    it('does nothing (no agent call) when the computer has no protected storage', async () => {
      rows = [];
      await expect(service.assertRootAccess(USER, DEVICE, ['anything'])).resolves.toEqual([]);
      expect(connection.request).not.toHaveBeenCalled();
    });
  });

  describe('snapshots', () => {
    it('ignores events from a replaced connection', async () => {
      const old = connection;
      const fresh = new FakeConnection(DEVICE);
      relay.register(fresh as any);
      await report([share({ id: 'r_other', path: 'Z:\\' })], [], old);
      // the old connection's report is ignored, and the fresh one hasn't reported yet
      fresh.request.mockResolvedValue([]);
      await expect(service.assertRootAccess(USER, DEVICE, ['r_other'])).resolves.toEqual([]);
    });

    it('only refreshes locations — never inserts, deletes or changes protection', async () => {
      db.query.mockClear();
      await report([share({ id: 'r_disk', path: 'F:\\', kind: 'volume', volumeKey: 'uuid:DISK' })]);
      const writes = db.query.mock.calls.map(([sql]) => sql as string).filter((sql) => /INSERT|DELETE|UPDATE/.test(sql));
      expect(writes.length).toBeGreaterThan(0);
      for (const sql of writes) {
        expect(sql).toMatch(/^UPDATE storage_devices SET last_path/);
        expect(sql).not.toMatch(/password|deleted_at =/);
      }
    });

    it('drops malformed or oversized agent data', () => {
      const shares = sanitizeShares([
        { id: 'ok', name: 'A', path: 'C:\\' },
        { id: 42 },
        { id: 'x'.repeat(2000) },
        null,
        ...Array.from({ length: 100 }, (_, i) => ({ id: `s${i}` })),
      ]);
      expect(shares[0]).toMatchObject({ id: 'ok', status: 'available', kind: 'folder' });
      expect(shares.length).toBeLessThanOrEqual(64);
      expect(shares.some((s) => s.id.length > 1024)).toBe(false);
    });
  });

  describe('unlock', () => {
    beforeEach(async () => {
      rows[0].password_hash = await bcrypt.hash('secret1', 4);
    });

    it('issues a token bound to the password version', async () => {
      const result = await service.unlock(USER, STORAGE, 'secret1');
      await expect(service.assertRootAccess(USER, DEVICE, ['r_disk'], result.unlockToken)).resolves.toEqual([[STORAGE, 3]]);
    });

    it('counts failures and locks out after repeated wrong passwords', async () => {
      await expect(service.unlock(USER, STORAGE, 'nope')).rejects.toBeInstanceOf(StoragePasswordError);
      expect(db.query).toHaveBeenCalledWith(expect.stringContaining('failed_attempts = $2'), [STORAGE, 1, 0]);

      rows[0].failed_attempts = 4;
      await expect(service.unlock(USER, STORAGE, 'nope')).rejects.toBeInstanceOf(StoragePasswordError);
      expect(db.query).toHaveBeenCalledWith(expect.stringContaining('failed_attempts = $2'), [STORAGE, 5, 1]);

      rows[0].locked_until = new Date(Date.now() + 60_000);
      await expect(service.unlock(USER, STORAGE, 'secret1')).rejects.toBeInstanceOf(StorageThrottledError);
    });

    it('refuses another user', async () => {
      await expect(service.unlock('intruder', STORAGE, 'secret1')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  describe('assertLinkAccess', () => {
    it('accepts links made while unlocked with the current password', async () => {
      await expect(service.assertLinkAccess(DEVICE, 'f_movies', [[STORAGE, 3]])).resolves.toBeUndefined();
    });

    it('rejects links made before the password was set or changed', async () => {
      await expect(service.assertLinkAccess(DEVICE, 'f_movies', undefined)).rejects.toBeInstanceOf(StorageLockedError);
      await expect(service.assertLinkAccess(DEVICE, 'r_disk', [[STORAGE, 2]])).rejects.toBeInstanceOf(StorageLockedError);
    });
  });

  describe('describeDrives', () => {
    it('marks drives locked and names the storage that opens them', async () => {
      const drives = await service.describeDrives(USER, DEVICE, [
        share({ id: 'r_disk', path: 'E:\\', kind: 'volume', volumeKey: 'uuid:DISK' }),
        share({ id: 'f_movies', path: 'E:\\Movies', containingVolumeKey: 'uuid:DISK' }),
        share({ id: 'f_docs', path: 'D:\\Docs' }),
      ]);
      expect(drives.map((d) => [d.id, d.locked, d.lockedBy?.id ?? null, d.storageId ?? null])).toEqual([
        ['r_disk', true, STORAGE, STORAGE],
        ['f_movies', true, STORAGE, null],
        ['f_docs', false, null, null],
      ]);
      expect(drives[0].name).toBe('Backup'); // name chosen in the app
    });
  });
});

describe('insidePath', () => {
  it('follows each OS’s rules', () => {
    expect(insidePath('E:\\', 'e:\\Movies\\a', 'WINDOWS')).toBe(true);
    expect(insidePath('E:\\Movies', 'E:\\Movies2', 'WINDOWS')).toBe(false);
    expect(insidePath('/media/sam/Disk', '/media/sam/disk', 'LINUX')).toBe(false);
    expect(insidePath('/', '/media/sam/Disk', 'LINUX')).toBe(true);
    expect(insidePath('/Volumes/Backup', '/volumes/backup/x', 'MACOS')).toBe(true);
  });
});
