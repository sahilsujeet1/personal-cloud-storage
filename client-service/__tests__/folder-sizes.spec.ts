/**
 * Folder sizes: measured in the background, bounded, reported by describe().
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FolderSizes } from '../src/relay/folder-sizes';
import { ShareResolver } from '../src/relay/shares';

describe('FolderSizes', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-size-')));
    fs.mkdirSync(path.join(dir, 'Photos', 'Trip'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Disk'));
    fs.writeFileSync(path.join(dir, 'Photos', 'a.jpg'), Buffer.alloc(1000));
    fs.writeFileSync(path.join(dir, 'Photos', 'Trip', 'b.jpg'), Buffer.alloc(2500));
    fs.writeFileSync(path.join(dir, 'Disk', 'big.bin'), Buffer.alloc(9000));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('adds up the files below a folder, skipping other disks mounted inside', async () => {
    const sizes = new FolderSizes({ isBoundary: (p) => p === path.join(dir, 'Disk') });
    expect(await sizes.measure(dir)).toMatchObject({ bytes: 3500, complete: true });
    expect(await new FolderSizes().measure(dir)).toMatchObject({ bytes: 12500, complete: true });
  });

  it('reports "at least" when it hits its limits', async () => {
    const result = await new FolderSizes({ maxEntries: 1 }).measure(dir);
    expect(result.complete).toBe(false);
  });

  it('measures in the background: describe() says pending, then the folder size (not the disk size)', async () => {
    const sizes = new FolderSizes();
    const resolver = new ShareResolver({ sharePaths: [path.join(dir, 'Photos')], folderSizes: sizes });
    const updated = new Promise((resolve) => sizes.once('updated', resolve));

    const [first] = await resolver.describe();
    expect(first).toMatchObject({ kind: 'folder', sizePending: true });
    expect(first.totalBytes).toBeGreaterThan(3500); // the disk's capacity

    await updated;
    const [second] = await resolver.describe();
    expect(second).toMatchObject({ usedBytes: 3500, usedComplete: true });
    expect(second.sizePending).toBeUndefined();
  });
});
