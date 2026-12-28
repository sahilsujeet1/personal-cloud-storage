import { formatFileSize } from './format';

export interface SizeInfo {
  kind?: 'volume' | 'folder';
  totalBytes?: number;
  freeBytes?: number;
  usedBytes?: number;
  usedComplete?: boolean;
  sizePending?: boolean;
}

/**
 * What a storage card shows: a whole disk shows its capacity (with a usage bar);
 * a shared folder shows its own size — the OS only reports the size of the disk
 * a folder is on, so that number would be misleading.
 */
export function sizeSummary(info: SizeInfo): { text: string; usedFraction: number | null } {
  const total = info.totalBytes || 0;
  const free = info.freeBytes || 0;
  if (info.kind === 'folder') {
    if (info.sizePending) return { text: 'Calculating size…', usedFraction: null };
    if (typeof info.usedBytes === 'number') {
      const used = `${info.usedComplete === false ? 'At least ' : ''}${formatFileSize(info.usedBytes)}`;
      return { text: total > 0 ? `${used} · ${formatFileSize(free)} free on disk` : used, usedFraction: null };
    }
    return { text: 'Shared folder', usedFraction: null };
  }
  if (total > 0) return { text: `${formatFileSize(free)} free of ${formatFileSize(total)}`, usedFraction: (total - free) / total };
  return { text: 'Shared folder', usedFraction: null };
}
