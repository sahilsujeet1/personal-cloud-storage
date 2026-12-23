/**
 * ShareResolver — shares registered from the app (persisted) plus fixed SHARE_PATHS,
 * detection of drives/folders on the PC, and the folder picker listing.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ShareResolver, ShareStore, StoredShare, shareId } from '../src/relay/shares';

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

  it('adds a share, persists it, and rejects duplicates', async () => {
    const store = memoryStore();
    const resolver = new ShareResolver({ store });

    const added = await resolver.add(music);
    expect(added).toMatchObject({ name: 'Music', source: 'ui', path: fs.realpathSync.native(music) });
    expect(store.saved).toEqual([{ path: fs.realpathSync.native(music), name: 'Music' }]);

    await expect(resolver.add(music)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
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
});
