import { sizeSummary } from '../../src/utils/storageSize';

describe('sizeSummary', () => {
  it('shows a disk’s capacity with a usage bar', () => {
    expect(sizeSummary({ kind: 'volume', totalBytes: 1000, freeBytes: 250 })).toEqual({ text: '250.0 B free of 1000.0 B', usedFraction: 0.75 });
  });

  it('shows a folder’s own size (not its disk’s), with the disk’s free space', () => {
    expect(sizeSummary({ kind: 'folder', totalBytes: 1e12, freeBytes: 2e11, usedBytes: 3 * 1024 ** 3, usedComplete: true }))
      .toEqual({ text: '3.0 GB · 186.3 GB free on disk', usedFraction: null });
    expect(sizeSummary({ kind: 'folder', usedBytes: 2048, usedComplete: false }).text).toBe('At least 2.0 KB');
    expect(sizeSummary({ kind: 'folder', totalBytes: 1e12, freeBytes: 1, sizePending: true }).text).toBe('Calculating size…');
  });
});
