/**
 * Sorting, grouping and filtering of a folder's items, like Windows Explorer:
 * folders first, then files in the chosen order; groups use Explorer's names
 * (Today, Yesterday, Earlier this week… / Tiny, Small, Medium…).
 */

import { Entry } from '../services/file.service';
import { fileExtension, fileKind } from './fileKind';

export type SortField = 'name' | 'modified' | 'size' | 'type';
export type SortDirection = 'asc' | 'desc';
export interface SortOrder {
  field: SortField;
  direction: SortDirection;
}
export type GroupBy = 'none' | 'type' | 'modified' | 'size';

export type Category = 'folder' | 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other';
export type DateRange = 'any' | 'today' | 'week' | 'month' | 'year' | 'older';
export type SizeBucket = 'empty' | 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gigantic';

export interface Filters {
  categories: Category[]; // empty = all
  modified: DateRange;
  size: SizeBucket | 'any';
}

export const NO_FILTERS: Filters = { categories: [], modified: 'any', size: 'any' };
export const DEFAULT_SORT: SortOrder = { field: 'name', direction: 'asc' };

export const CATEGORY_LABELS: Record<Category, string> = {
  folder: 'Folders',
  image: 'Images',
  video: 'Videos',
  audio: 'Music',
  document: 'Documents',
  archive: 'Archives',
  other: 'Other',
};

export const DATE_LABELS: Record<Exclude<DateRange, 'any'>, string> = {
  today: 'Today',
  week: 'Last 7 days',
  month: 'Last 30 days',
  year: 'Last 12 months',
  older: 'Older than a year',
};

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;
/** Explorer's size groups, smallest first. */
export const SIZE_BUCKETS: { key: SizeBucket; label: string; range: string; max: number }[] = [
  { key: 'empty', label: 'Empty', range: '0 KB', max: 0 },
  { key: 'tiny', label: 'Tiny', range: '0 – 16 KB', max: 16 * KB },
  { key: 'small', label: 'Small', range: '16 KB – 1 MB', max: MB },
  { key: 'medium', label: 'Medium', range: '1 – 128 MB', max: 128 * MB },
  { key: 'large', label: 'Large', range: '128 MB – 1 GB', max: GB },
  { key: 'huge', label: 'Huge', range: '1 – 4 GB', max: 4 * GB },
  { key: 'gigantic', label: 'Gigantic', range: '> 4 GB', max: Infinity },
];

const DOCUMENTS = new Set(['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'pages', 'numbers', 'key', 'epub']);
const ARCHIVES = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso', 'dmg', 'cab']);

export function categoryOf(entry: Pick<Entry, 'name' | 'type'>): Category {
  if (entry.type === 'dir') return 'folder';
  const kind = fileKind(entry.name);
  if (kind === 'image' || kind === 'video' || kind === 'audio') return kind;
  const ext = fileExtension(entry.name);
  if (kind === 'pdf' || kind === 'docx' || kind === 'text' || DOCUMENTS.has(ext)) return 'document';
  if (ARCHIVES.has(ext)) return 'archive';
  return 'other';
}

export function sizeBucketOf(size: number): SizeBucket {
  if (size <= 0) return 'empty';
  return SIZE_BUCKETS.find((b) => b.key !== 'empty' && size <= b.max)!.key;
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Explorer's date groups, newest first, for one timestamp. */
export const DATE_GROUPS = ['Today', 'Yesterday', 'Earlier this week', 'Last week', 'Earlier this month', 'Last month', 'Earlier this year', 'A long time ago'];

export function dateGroupOf(modifiedAt: string, now = Date.now()): string {
  const t = new Date(modifiedAt).getTime();
  if (!Number.isFinite(t)) return 'A long time ago';
  const today = startOfDay(now);
  const day = 24 * 60 * 60 * 1000;
  const nowDate = new Date(now);
  const weekStart = today - ((nowDate.getDay() + 6) % 7) * day; // Monday
  const monthStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime();
  const lastMonthStart = new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1).getTime();
  const yearStart = new Date(nowDate.getFullYear(), 0, 1).getTime();
  if (t >= today) return 'Today';
  if (t >= today - day) return 'Yesterday';
  if (t >= weekStart) return 'Earlier this week';
  if (t >= weekStart - 7 * day) return 'Last week';
  if (t >= monthStart) return 'Earlier this month';
  if (t >= lastMonthStart) return 'Last month';
  if (t >= yearStart) return 'Earlier this year';
  return 'A long time ago';
}

function inDateRange(modifiedAt: string, range: DateRange, now: number): boolean {
  if (range === 'any') return true;
  const age = now - new Date(modifiedAt).getTime();
  const day = 24 * 60 * 60 * 1000;
  switch (range) {
    case 'today':
      return new Date(modifiedAt).getTime() >= startOfDay(now);
    case 'week':
      return age <= 7 * day;
    case 'month':
      return age <= 30 * day;
    case 'year':
      return age <= 365 * day;
    case 'older':
      return age > 365 * day;
  }
}

export const filtersActive = (f: Filters) => f.categories.length > 0 || f.modified !== 'any' || f.size !== 'any';

export function applyFilters(entries: Entry[], filters: Filters, now = Date.now()): Entry[] {
  if (!filtersActive(filters)) return entries;
  return entries.filter((e) => {
    if (filters.categories.length && !filters.categories.includes(categoryOf(e))) return false;
    if (!inDateRange(e.modifiedAt, filters.modified, now)) return false;
    if (filters.size !== 'any' && (e.type === 'dir' || sizeBucketOf(e.size) !== filters.size)) return false;
    return true;
  });
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Folders first, then the chosen order (name breaks ties). */
export function sortEntries(entries: Entry[], sort: SortOrder): Entry[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  const typeLabel = (e: Entry) => (e.type === 'dir' ? '' : fileExtension(e.name));
  return [...entries].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    let order = 0;
    if (sort.field === 'modified') order = new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
    else if (sort.field === 'size') order = a.size - b.size;
    else if (sort.field === 'type') order = collator.compare(typeLabel(a), typeLabel(b));
    if (order === 0) order = collator.compare(a.name, b.name);
    return order * factor;
  });
}

export interface Section {
  key: string;
  title: string; // '' when not grouped
  data: Entry[];
}

/** Filtered, sorted and (optionally) grouped items, plus the flat visible order. */
export function arrange(entries: Entry[], sort: SortOrder, group: GroupBy, filters: Filters, now = Date.now()): { sections: Section[]; visible: Entry[] } {
  const sorted = sortEntries(applyFilters(entries, filters, now), sort);
  if (group === 'none') return { sections: sorted.length ? [{ key: 'all', title: '', data: sorted }] : [], visible: sorted };

  let order: string[];
  let groupOf: (e: Entry) => string;
  if (group === 'type') {
    order = Object.values(CATEGORY_LABELS);
    groupOf = (e) => CATEGORY_LABELS[categoryOf(e)];
  } else if (group === 'modified') {
    order = sort.field === 'modified' && sort.direction === 'asc' ? [...DATE_GROUPS].reverse() : DATE_GROUPS;
    groupOf = (e) => dateGroupOf(e.modifiedAt, now);
  } else {
    const buckets = SIZE_BUCKETS.map((b) => `${b.label} (${b.range})`);
    order = ['Folders', ...(sort.field === 'size' && sort.direction === 'desc' ? buckets.reverse() : buckets)];
    groupOf = (e) => {
      if (e.type === 'dir') return 'Folders';
      const bucket = SIZE_BUCKETS.find((b) => b.key === sizeBucketOf(e.size))!;
      return `${bucket.label} (${bucket.range})`;
    };
  }

  const byGroup = new Map<string, Entry[]>();
  for (const entry of sorted) {
    const title = groupOf(entry);
    byGroup.set(title, [...(byGroup.get(title) || []), entry]);
  }
  const sections = order.filter((t) => byGroup.has(t)).map((title) => ({ key: title, title, data: byGroup.get(title)! }));
  return { sections, visible: sections.flatMap((s) => s.data) };
}
