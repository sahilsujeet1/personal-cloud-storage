/**
 * Volume detection: per-OS parsers, fallbacks and the change monitor.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  baseBlockDevice,
  listVolumes,
  parseDiskutilInfo,
  parseLinuxMounts,
  parseWindowsLogicalDisks,
  Volume,
  windowsSerial,
  VolumeMonitor,
} from '../src/relay/volumes';

describe('parseWindowsLogicalDisks', () => {
  it('reads a single disk (PowerShell prints an object, not an array)', () => {
    const json = '{"DeviceID":"C:","VolumeName":"Windows-SSD","VolumeSerialNumber":"1C2CDF47","DriveType":3,"Size":509722226688,"FreeSpace":176102285312}';
    expect([...parseWindowsLogicalDisks(json).values()]).toEqual([
      { letter: 'C', name: 'Windows-SSD', driveType: 3, size: 509722226688, free: 176102285312 },
    ]);
  });

  it('reads several disks keyed by letter', () => {
    const json = JSON.stringify([
      { DeviceID: 'C:', VolumeName: '', DriveType: 3, Size: 100, FreeSpace: 50 },
      { DeviceID: 'F:', VolumeName: null, DriveType: 2, Size: 300, FreeSpace: 30 },
      { DeviceID: 'Z:', VolumeName: 'share', DriveType: 4, Size: 400, FreeSpace: 40 },
    ]);
    const disks = parseWindowsLogicalDisks(json);
    expect([...disks.keys()]).toEqual(['C', 'F', 'Z']);
    expect(disks.get('F')).toMatchObject({ name: '', driveType: 2 });
  });

  it('treats empty output as an error (keeps the last good list)', () => {
    expect(() => parseWindowsLogicalDisks('  ')).toThrow();
  });

  it('formats the volume serial like Windows does', () => {
    expect(windowsSerial(472702791)).toBe('1C2CDF47');
    expect(windowsSerial(0x1f)).toBe('0000001F');
  });
});

describe('parseDiskutilInfo', () => {
  it('reads the volume UUID, name and whether it is removable', () => {
    const plist = `<?xml version="1.0"?><plist><dict>
      <key>Ejectable</key><true/>
      <key>Internal</key><false/>
      <key>RemovableMedia</key><false/>
      <key>VolumeName</key><string>BACKUP</string>
      <key>VolumeUUID</key><string>5f2c-11aa</string>
    </dict></plist>`;
    expect(parseDiskutilInfo(plist)).toEqual({ uuid: '5f2c-11aa', name: 'BACKUP', removable: true });
  });

  it('treats internal, non-ejectable disks as fixed', () => {
    const plist = '<dict><key>Internal</key><true/><key>Ejectable</key><false/><key>VolumeName</key><string>Macintosh HD</string></dict>';
    expect(parseDiskutilInfo(plist)).toEqual({ uuid: undefined, name: 'Macintosh HD', removable: false });
  });
});

describe('parseLinuxMounts', () => {
  const mounts = [
    '/dev/nvme0n1p2 / ext4 rw,relatime 0 0',
    'proc /proc proc rw 0 0',
    'tmpfs /run tmpfs rw 0 0',
    '/dev/nvme0n1p1 /boot/efi vfat rw 0 0',
    '/dev/loop3 /snap/core/123 squashfs ro 0 0',
    '/dev/sdb1 /media/sam/My\\040Disk exfat rw 0 0',
    '/dev/sdc1 /run/media/sam/USB vfat rw 0 0',
    '/dev/sda1 /mnt/data ext4 rw 0 0',
    '/dev/sda1 /home/sam/data ext4 rw 0 0', // bind mount of the same partition
    '//nas/share /mnt/nas cifs rw 0 0', // network filesystems are not offered
  ].join('\n');

  it('keeps real disks and decodes escaped spaces', () => {
    expect(parseLinuxMounts(mounts)).toEqual([
      { source: '/dev/nvme0n1p2', mountPath: '/', fsType: 'ext4' },
      { source: '/dev/sdb1', mountPath: '/media/sam/My Disk', fsType: 'exfat' },
      { source: '/dev/sdc1', mountPath: '/run/media/sam/USB', fsType: 'vfat' },
      { source: '/dev/sda1', mountPath: '/mnt/data', fsType: 'ext4' },
    ]);
  });

  it('finds the whole-disk device of a partition', () => {
    expect(baseBlockDevice('/dev/sdb1')).toBe('sdb');
    expect(baseBlockDevice('/dev/nvme0n1p2')).toBe('nvme0n1');
    expect(baseBlockDevice('/dev/mmcblk0p1')).toBe('mmcblk0');
  });
});

describe('listVolumes', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-vol-')));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const onWindows = process.platform === 'win32' ? it : it.skip;

  onWindows('identifies the system drive by its serial and skips network drives', async () => {
    const system = (process.env.SystemDrive || 'C:').charAt(0);
    const run = jest.fn().mockResolvedValue(JSON.stringify([
      { DeviceID: `${system}:`, VolumeName: 'Windows', DriveType: 3, Size: 10, FreeSpace: 5 },
      { DeviceID: 'Y:', VolumeName: 'nas', DriveType: 4, Size: 10, FreeSpace: 5 },
    ]));
    const volumes = await listVolumes({ platform: 'win32', run, systemDrive: `${system}:` });
    expect(run).toHaveBeenCalledWith('powershell.exe', expect.arrayContaining(['-NoProfile', '-NonInteractive']), expect.any(Number));
    expect(volumes).toHaveLength(1);
    const dev = fs.statSync(`${system}:\\`).dev;
    expect(volumes[0]).toMatchObject({
      key: `win:${windowsSerial(dev)}`,
      label: `Windows (${system}:)`,
      isSystem: true,
      registrable: true,
      state: 'ok',
    });
  });

  onWindows('still identifies disks when PowerShell fails', async () => {
    const run = jest.fn().mockRejectedValue(new Error('blocked'));
    const volumes = await listVolumes({ platform: 'win32', run });
    expect(volumes.length).toBeGreaterThan(0);
    expect(volumes.every((v) => v.key.startsWith('win:'))).toBe(true);
  });

  it('marks two volumes with the same identity as ambiguous', async () => {
    const one = path.join(dir, 'one');
    const two = path.join(dir, 'two');
    fs.mkdirSync(one);
    fs.mkdirSync(two);
    const file = path.join(dir, 'volumes.json');
    fs.writeFileSync(file, JSON.stringify([{ key: 'test:same', mountPath: one }, { key: 'test:same', mountPath: two }]));
    const volumes = await listVolumes({ platform: 'linux-test' as NodeJS.Platform, extraVolumesFile: file });
    const extra = volumes.filter((v) => v.key === 'test:same');
    expect(extra).toHaveLength(2);
    expect(extra.every((v) => v.state === 'ambiguous' && !v.registrable)).toBe(true);
  });

  it('adds volumes from the extra volumes file (only folders that exist)', async () => {
    const disk = path.join(dir, 'disk');
    fs.mkdirSync(disk);
    const file = path.join(dir, 'volumes.json');
    fs.writeFileSync(file, JSON.stringify([
      { key: 'test:one', mountPath: disk, label: 'Test disk' },
      { key: 'test:gone', mountPath: path.join(dir, 'missing') },
      { nonsense: true },
    ]));
    const volumes = (await listVolumes({ platform: 'linux-test' as NodeJS.Platform, extraVolumesFile: file })).filter((v) => v.key.startsWith('test:'));
    expect(volumes).toHaveLength(1);
    expect(volumes[0]).toMatchObject({ key: 'test:one', mountPath: disk, label: 'Test disk', removable: true, isSystem: false, registrable: true });
    expect(volumes[0].totalBytes).toBeGreaterThan(0);
  });

  it('ignores a missing or broken extra volumes file', async () => {
    const platform = 'linux-test' as NodeJS.Platform;
    fs.writeFileSync(path.join(dir, 'bad.json'), '{not json');
    const base = await listVolumes({ platform });
    await expect(listVolumes({ platform, extraVolumesFile: path.join(dir, 'bad.json') })).resolves.toEqual(base);
    await expect(listVolumes({ platform, extraVolumesFile: path.join(dir, 'none.json') })).resolves.toEqual(base);
  });
});

describe('VolumeMonitor', () => {
  const volume = (key: string, mountPath: string): Volume => ({
    key, mountPath, label: key, totalBytes: 1, freeBytes: 1, removable: true, isSystem: false, dev: 1, registrable: true, state: 'ok',
  });

  it('emits change only when the volumes change', async () => {
    let signature = 'a';
    let volumes = [volume('k1', 'E:\\')];
    const list = jest.fn(async () => volumes);
    const monitor = new VolumeMonitor({ list, signature: async () => signature, fullRefreshMs: 1e9 });
    const changes: Volume[][] = [];
    monitor.on('change', (v) => changes.push(v));

    await monitor.check(true);
    expect(monitor.current().map((v) => v.key)).toEqual(['k1']);
    expect(changes).toHaveLength(1);

    await monitor.check(); // same signature → no listing
    expect(list).toHaveBeenCalledTimes(1);

    signature = 'b';
    volumes = [volume('k1', 'E:\\'), volume('k2', 'F:\\')];
    await monitor.check();
    expect(changes).toHaveLength(2);
    expect(monitor.find('k2')?.mountPath).toBe('F:\\');

    signature = 'c'; // signature changed but same volumes → no event
    await monitor.check();
    expect(changes).toHaveLength(2);

    signature = 'd'; // disk moved to another letter
    volumes = [volume('k1', 'G:\\'), volume('k2', 'F:\\')];
    await monitor.check();
    expect(changes).toHaveLength(3);
    expect(monitor.find('k1')?.mountPath).toBe('G:\\');
  });

  it('re-reads volumes periodically even when the signature is unchanged', async () => {
    const list = jest.fn(async () => [volume('k1', 'E:\\')]);
    const monitor = new VolumeMonitor({ list, signature: async () => 'same', fullRefreshMs: 0 });
    await monitor.check(true);
    await monitor.check();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('reports listing failures as errors and keeps the last known volumes', async () => {
    let fail = false;
    const monitor = new VolumeMonitor({
      list: async () => {
        if (fail) throw new Error('boom');
        return [volume('k1', 'E:\\')];
      },
      signature: async () => String(Math.random()),
    });
    const errors: Error[] = [];
    monitor.on('error', (e) => errors.push(e));
    await monitor.check(true);
    fail = true;
    await monitor.check();
    expect(errors).toHaveLength(1);
    expect(monitor.current().map((v) => v.key)).toEqual(['k1']);
  });
});
