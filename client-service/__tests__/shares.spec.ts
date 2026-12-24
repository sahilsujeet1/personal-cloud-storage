/**
 * ShareResolver — shares registered from the app (persisted) plus fixed SHARE_PATHS,
 * detection of drives/folders on the PC, and the folder picker listing.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ShareResolver, ShareStore, StoredShare, VolumeSource, shareId } from '../src/relay/shares';
import { Volume } from '../src/relay/volumes';

function memoryStore(initial: StoredShare[] = []): ShareStore & { saved: StoredShare[] } {
  const store = {
    saved: [...initial],
    load: () => store.saved,
    save: (shares: StoredShare[]) => {
      store.saved = shares;
    },
  };
  return store;
}

describe('ShareResolver', () => {
  let base: string;
  let photos: string;
  let music: string;
  let fixed: string;

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-shares-'));
    photos = path.join(base, 'Photos');
    music = path.join(base, 'Music');
    fixed = path.join(base, 'Fixed');
    for (const dir of [photos, music, fixed, path.join(photos, '2026'), path.join(photos, 'Trips')]) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(path.join(photos, 'a.jpg'), 'x');
  });

  it('lists fixed SHARE_PATHS and app-registered shares with their source', async () => {
    const store = memoryStore([{ path: photos, name: 'My Photos' }]);
    const resolver = new ShareResolver({ sharePaths: [fixed], store });

    const shares = await resolver.list();
    expect(shares.map((s) => [s.name, s.source])).toEqual([
      ['Fixed', 'env'],
      ['My Photos', 'ui'],
    ]);
    expect(shares[1].id).toBe(shareId(photos));
  });

  it('adds a share, persists it, and returns the existing share for a duplicate', async () => {
    const store = memoryStore();
    const resolver = new ShareResolver({ store });

    const added = await resolver.add(music);
    expect(added).toMatchObject({ name: 'Music', source: 'ui', path: fs.realpathSync.native(music) });
    expect(store.saved).toEqual([{ path: fs.realpathSync.native(music), name: 'Music' }]);

    await expect(resolver.add(music)).resolves.toMatchObject({ id: added.id });
    expect(store.saved).toHaveLength(1);
  });

  it('uses a custom name when given', async () => {
    const resolver = new ShareResolver({ store: memoryStore() });
    const added = await resolver.add(music, '  Songs ');
    expect(added.name).toBe('Songs');
  });

  it.each([
    ['a relative path', 'Photos'],
    ['a missing folder', path.join(os.tmpdir(), 'definitely-missing-pcs-folder')],
  ])('rejects %s', async (_label, target) => {
    const resolver = new ShareResolver({ store: memoryStore() });
    await expect(resolver.add(target)).rejects.toMatchObject({ code: expect.stringMatching(/BAD_REQUEST|NOT_FOUND/) });
  });

  it('rejects sharing a file', async () => {
    const resolver = new ShareResolver({ store: memoryStore() });
    await expect(resolver.add(path.join(photos, 'a.jpg'))).rejects.toMatchObject({ code: 'NOT_A_DIRECTORY' });
  });

  it('removes app-registered shares but not fixed ones', async () => {
    const store = memoryStore([{ path: photos, name: 'Photos' }]);
    const resolver = new ShareResolver({ sharePaths: [fixed], store });

    await resolver.remove(shareId(photos));
    expect(store.saved).toEqual([]);
    await expect(resolver.remove(shareId(fixed))).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(resolver.remove('unknown')).rejects.toMatchObject({ code: 'UNKNOWN_ROOT' });
  });

  it('shares nothing by default (drives are offered, not shared automatically)', async () => {
    const resolver = new ShareResolver({ store: memoryStore() });
    expect(await resolver.list()).toEqual([]);
  });

  it('detects drives and common folders, marking what is already shared', async () => {
    const home = path.join(base, 'home');
    fs.mkdirSync(path.join(home, 'Pictures'), { recursive: true });
    fs.mkdirSync(path.join(home, 'Documents'), { recursive: true });
    const store = memoryStore([{ path: path.join(home, 'Pictures'), name: 'Pictures' }]);
    const resolver = new ShareResolver({ store, homeDir: home });

    const detected = await resolver.detect();
    const folders = detected.filter((d) => d.kind === 'folder');
    expect(folders.map((f) => [f.name, f.shared])).toEqual([
      ['Documents', false],
      ['Pictures', true],
    ]);
    expect(detected.some((d) => d.kind === 'drive')).toBe(true); // at least the system drive
    expect(detected.filter((d) => d.isSystem).every((d) => d.kind === 'drive')).toBe(true);
  });

  it('lists only sub-folders for the folder picker, sorted', async () => {
    const resolver = new ShareResolver({ store: memoryStore() });
    const listing = await resolver.listLocalFolders(photos);
    expect(listing.path).toBe(fs.realpathSync.native(photos));
    expect(listing.folders.map((f) => f.name)).toEqual(['2026', 'Trips']);
    expect(listing.parent).toBe(fs.realpathSync.native(base));
  });

  it('starts the folder picker at the drives/home locations', async () => {
    const resolver = new ShareResolver({ store: memoryStore(), homeDir: base });
    const listing = await resolver.listLocalFolders('');
    expect(listing.path).toBe('');
    expect(listing.folders.length).toBeGreaterThan(0);
  });
  describe('registered disks', () => {
    let disk: string; // stands in for a disk's mount point
    let other: string;

    const volumeAt = (mountPath: string, key = 'uuid:DISK1', extra: Partial<Volume> = {}): Volume => ({
      key, mountPath, label: 'Backup', totalBytes: 10, freeBytes: 5, removable: true, isSystem: false,
      dev: fs.statSync(mountPath).dev, registrable: true, state: 'ok', ...extra,
    });

    function volumes(list: Volume[]): VolumeSource & { set(next: Volume[]): void } {
      let current = list;
      return {
        current: () => current,
        find: (key) => current.find((v) => v.key === key && v.state !== 'ambiguous'),
        set: (next) => (current = next),
      };
    }

    beforeEach(() => {
      disk = fs.realpathSync.native(path.join(base, 'Fixed'));
      other = fs.realpathSync.native(music);
      fs.mkdirSync(path.join(disk, 'Private'), { recursive: true });
      fs.writeFileSync(path.join(disk, 'Private', 'secret.txt'), 's');
    });

    it('registers a disk by identity with the id the backend chose, and keeps it across a letter change', async () => {
      const store = memoryStore();
      const source = volumes([volumeAt(disk)]);
      const resolver = new ShareResolver({ store, volumes: source });

      const share = await resolver.add('', 'My backup', { volumeKey: 'uuid:DISK1', rootId: 'r_abcdefghijklmnopqrstuv' });
      expect(share).toMatchObject({ id: 'r_abcdefghijklmnopqrstuv', name: 'My backup', kind: 'volume', status: 'available', path: disk });
      expect(store.saved).toEqual([{ path: disk, name: 'My backup', rootId: 'r_abcdefghijklmnopqrstuv', volumeKey: 'uuid:DISK1' }]);

      // Unplugged: still listed, but can't be used
      source.set([]);
      expect((await resolver.list())[0]).toMatchObject({ id: share.id, status: 'detached' });
      await expect(resolver.find(share.id)).resolves.toBeUndefined();
      await expect(resolver.resolve(share.id, '')).rejects.toMatchObject({ code: 'UNKNOWN_ROOT' });

      // Plugged in again somewhere else: same id, new location
      source.set([volumeAt(other)]);
      const back = await resolver.find(share.id);
      expect(back).toMatchObject({ status: 'available', path: other });
    });

    it('treats a different disk at the same place as not attached', async () => {
      const source = volumes([{ ...volumeAt(disk), dev: 999999 }]); // dev no longer matches
      const resolver = new ShareResolver({
        store: memoryStore([{ path: disk, name: 'B', rootId: 'r_abcdefghijklmnopqrstuv', volumeKey: 'uuid:DISK1' }]),
        volumes: source,
      });
      expect((await resolver.list())[0].status).toBe('detached');
    });

    it('refuses disks without a stable identity, unknown disks and bad ids', async () => {
      const source = volumes([volumeAt(disk, 'dev:/dev/sdz1', { registrable: false, state: 'no-identity' })]);
      const resolver = new ShareResolver({ store: memoryStore(), volumes: source });
      await expect(resolver.add('', undefined, { volumeKey: 'dev:/dev/sdz1' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      await expect(resolver.add('', undefined, { volumeKey: 'uuid:GONE' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(resolver.add('', undefined, { volumeKey: 'uuid:DISK1', rootId: 'bad id' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('upgrades an existing folder share of the disk in place, keeping its id', async () => {
      const store = memoryStore([{ path: disk, name: 'Old name' }]);
      const resolver = new ShareResolver({ store, volumes: volumes([volumeAt(disk)]) });
      const share = await resolver.add('', undefined, { volumeKey: 'uuid:DISK1', rootId: 'r_abcdefghijklmnopqrstuv' });
      expect(share).toMatchObject({ id: shareId(disk), name: 'Old name', volumeKey: 'uuid:DISK1' });
      expect(store.saved).toHaveLength(1);
    });

    it('registers the disk when its top folder is shared from the folder picker', async () => {
      const resolver = new ShareResolver({ store: memoryStore(), volumes: volumes([volumeAt(disk)]) });
      const share = await resolver.add(disk);
      expect(share).toMatchObject({ kind: 'volume', volumeKey: 'uuid:DISK1' });
      expect(share.id).toMatch(/^r_/);
    });

    it('lists a SHARE_PATHS entry for a registered disk once, under the disk', async () => {
      const store = memoryStore([{ path: disk, name: 'Backup', rootId: 'r_abcdefghijklmnopqrstuv', volumeKey: 'uuid:DISK1' }]);
      const resolver = new ShareResolver({ store, sharePaths: [disk], volumes: volumes([volumeAt(disk)]) });
      const list = await resolver.list();
      expect(list).toHaveLength(1);
      expect(list[0].id).toBe('r_abcdefghijklmnopqrstuv');
    });

    it('never walks into a registered disk from a share that contains its mount point', async () => {
      fs.mkdirSync(path.join(base, 'Outer', 'mnt', 'docs'), { recursive: true });
      const inner = fs.realpathSync.native(path.join(base, 'Outer', 'mnt'));
      const outer = fs.realpathSync.native(path.join(base, 'Outer'));
      const store = memoryStore([
        { path: outer, name: 'Outer' },
        { path: inner, name: 'Disk', rootId: 'r_abcdefghijklmnopqrstuv', volumeKey: 'uuid:DISK1' },
      ]);
      const resolver = new ShareResolver({ store, volumes: volumes([volumeAt(inner)]) });
      const outerShare = (await resolver.list()).find((s) => s.name === 'Outer')!;
      expect(outerShare.nestedVolumeKeys).toEqual(['uuid:DISK1']);

      await expect(resolver.resolve(outerShare.id, 'mnt/docs')).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
      await expect(resolver.resolve(outerShare.id, '')).resolves.toBeDefined(); // the outer folder itself is fine
      await expect(resolver.resolve('r_abcdefghijklmnopqrstuv', 'docs')).resolves.toMatchObject({ target: path.join(inner, 'docs') });
    });

    it('marks folders that live on a registered disk', async () => {
      const store = memoryStore([
        { path: disk, name: 'Disk', rootId: 'r_abcdefghijklmnopqrstuv', volumeKey: 'uuid:DISK1' },
        { path: path.join(disk, 'Private'), name: 'Private' },
      ]);
      const resolver = new ShareResolver({ store, volumes: volumes([volumeAt(disk)]) });
      const priv = (await resolver.list()).find((s) => s.name === 'Private')!;
      expect(priv.containingVolumeKey).toBe('uuid:DISK1');
      // A folder on the disk is used through its own share (the backend applies the disk's password)
      await expect(resolver.resolve(priv.id, 'secret.txt')).resolves.toBeDefined();
    });

    it('removes a registered disk, and reports volumes with their share', async () => {
      const store = memoryStore();
      const resolver = new ShareResolver({ store, volumes: volumes([volumeAt(disk)]) });
      const share = await resolver.add('', undefined, { volumeKey: 'uuid:DISK1' });
      expect(await resolver.volumes()).toEqual([expect.objectContaining({ key: 'uuid:DISK1', shareId: share.id, registrable: true })]);
      await resolver.remove(share.id);
      expect(store.saved).toEqual([]);
      expect((await resolver.volumes())[0].shareId).toBeUndefined();
    });

    it('describes detached disks without touching them', async () => {
      const store = memoryStore([{ path: disk, name: 'Disk', rootId: 'r_abcdefghijklmnopqrstuv', volumeKey: 'uuid:DISK1' }]);
      const resolver = new ShareResolver({ store, volumes: volumes([]) });
      expect(await resolver.describe()).toEqual([
        expect.objectContaining({ id: 'r_abcdefghijklmnopqrstuv', status: 'detached', kind: 'volume', totalBytes: 0 }),
      ]);
    });
  });
});
