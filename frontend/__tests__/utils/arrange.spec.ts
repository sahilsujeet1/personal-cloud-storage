import { arrange, categoryOf, dateGroupOf, NO_FILTERS, sizeBucketOf, sortEntries } from '../../src/utils/arrange';

const NOW = new Date('2026-12-24T15:00:00').getTime(); // a Thursday
const day = 24 * 3600 * 1000;
const at = (offsetDays: number) => new Date(NOW - offsetDays * day).toISOString();
const e = (name: string, type: 'file' | 'dir', size = 0, daysAgo = 0) => ({ name, type, size, modifiedAt: at(daysAgo) });

const items = [
  e('b.jpg', 'file', 2 * 1024 * 1024, 0),
  e('Photos', 'dir', 0, 40),
  e('a.mp4', 'file', 5 * 1024 ** 3, 400),
  e('notes.txt', 'file', 100, 1),
  e('archive.zip', 'file', 0, 10),
  e('file10.txt', 'file', 50, 3),
  e('file2.txt', 'file', 50, 3),
  e('Apps', 'dir', 0, 2),
];

describe('arrange', () => {
  it('sorts like Explorer: folders first, natural name order, any field and direction', () => {
    expect(sortEntries(items, { field: 'name', direction: 'asc' }).map((x) => x.name)).toEqual(
      ['Apps', 'Photos', 'a.mp4', 'archive.zip', 'b.jpg', 'file2.txt', 'file10.txt', 'notes.txt']);
    expect(sortEntries(items, { field: 'size', direction: 'desc' }).map((x) => x.name).slice(2, 4)).toEqual(['a.mp4', 'b.jpg']);
    expect(sortEntries(items, { field: 'modified', direction: 'desc' }).map((x) => x.name).slice(0, 3)).toEqual(['Apps', 'Photos', 'b.jpg']);
    expect(sortEntries(items, { field: 'type', direction: 'asc' }).map((x) => x.name).slice(2)).toEqual(
      ['b.jpg', 'a.mp4', 'file2.txt', 'file10.txt', 'notes.txt', 'archive.zip']);
  });

  it('groups by type, date (Explorer names) and size', () => {
    const byType = arrange(items, { field: 'name', direction: 'asc' }, 'type', NO_FILTERS, NOW).sections.map((s) => [s.title, s.data.length]);
    expect(byType).toEqual([['Folders', 2], ['Images', 1], ['Videos', 1], ['Documents', 3], ['Archives', 1]]);
    const byDate = arrange(items, { field: 'name', direction: 'asc' }, 'modified', NO_FILTERS, NOW).sections.map((s) => s.title);
    expect(byDate).toEqual(['Today', 'Yesterday', 'Earlier this week', 'Last week', 'Last month', 'A long time ago']);
    const bySize = arrange(items, { field: 'name', direction: 'asc' }, 'size', NO_FILTERS, NOW).sections.map((s) => s.title);
    expect(bySize).toEqual(['Folders', 'Empty (0 KB)', 'Tiny (0 – 16 KB)', 'Medium (1 – 128 MB)', 'Gigantic (> 4 GB)']);
  });

  it('filters by type, date and size; visible keeps the shown order', () => {
    const images = arrange(items, { field: 'name', direction: 'asc' }, 'none', { ...NO_FILTERS, categories: ['image', 'folder'] }, NOW);
    expect(images.visible.map((x) => x.name)).toEqual(['Apps', 'Photos', 'b.jpg']);
    const week = arrange(items, { field: 'name', direction: 'asc' }, 'none', { ...NO_FILTERS, modified: 'week' }, NOW);
    expect(week.visible.map((x) => x.name)).toEqual(['Apps', 'b.jpg', 'file2.txt', 'file10.txt', 'notes.txt']);
    const tiny = arrange(items, { field: 'name', direction: 'asc' }, 'none', { ...NO_FILTERS, size: 'tiny' }, NOW);
    expect(tiny.visible.map((x) => x.name)).toEqual(['file2.txt', 'file10.txt', 'notes.txt']);
  });

  it('classifies items', () => {
    expect(categoryOf({ name: 'x.HEIC', type: 'file' })).toBe('image');
    expect(categoryOf({ name: 'report.xlsx', type: 'file' })).toBe('document');
    expect(categoryOf({ name: 'setup.exe', type: 'file' })).toBe('other');
    expect([0, 1, 20 * 1024, 2 * 1024 ** 3].map(sizeBucketOf)).toEqual(['empty', 'tiny', 'small', 'huge']);
    expect(dateGroupOf(at(5), NOW)).toBe('Last week'); // Saturday before this week's Monday
  });
});
