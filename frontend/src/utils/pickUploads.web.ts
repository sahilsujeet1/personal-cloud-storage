/**
 * Choosing files to upload in a browser: file and folder dialogs, and drag & drop
 * (folders dropped are walked recursively).
 */

import { PickedFile } from '../state/uploads';

export type PickKind = 'files' | 'folder' | 'media';

export const canPickFolders = true;

function fromFile(file: File, relativeDir = ''): PickedFile {
  return { name: file.name, size: file.size, source: { kind: 'blob', blob: file }, relativeDir };
}

/** iPhone/iPad Safari (iPadOS reports itself as a Mac with touch). */
export const isIOSBrowser =
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1));

/**
 * Opens the browser's file dialog. Resolves with nothing if the user cancels.
 * onPreparing is called when the dialog has closed but the files haven't arrived
 * yet — iOS prepares (often converts) photos and videos first, which can take a while.
 */
export function pickUploads(kind: PickKind, onPreparing?: () => void): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (kind === 'folder') (input as any).webkitdirectory = true;
    if (kind === 'media') input.accept = 'image/*,video/*';
    input.style.display = 'none';
    let settled = false;
    const onFocus = () => setTimeout(() => !settled && onPreparing?.(), 600);
    const finish = (files: PickedFile[]) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(files);
    };
    window.addEventListener('focus', onFocus);
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []).map((file) => {
        // "Holiday/Day 1/a.jpg" → sub-folder "Holiday/Day 1"
        const relative = (file as any).webkitRelativePath as string | undefined;
        const dir = relative ? relative.split('/').slice(0, -1).join('/') : '';
        return fromFile(file, dir);
      });
      finish(files);
    });
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

function readAllEntries(reader: any): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const all: any[] = [];
    const next = () =>
      reader.readEntries((batch: any[]) => {
        if (batch.length === 0) resolve(all);
        else {
          all.push(...batch);
          next(); // directories return entries in batches
        }
      }, reject);
    next();
  });
}

async function walk(entry: any, dir: string, out: PickedFile[]): Promise<void> {
  if (entry.isFile) {
    const file: File = await new Promise((resolve, reject) => entry.file(resolve, reject));
    out.push(fromFile(file, dir));
  } else if (entry.isDirectory) {
    const children = await readAllEntries(entry.createReader());
    const sub = dir ? `${dir}/${entry.name}` : entry.name;
    for (const child of children) await walk(child, sub, out);
  }
}

/** Files (and folders, recursively) from a drop event. */
export async function filesFromDrop(dataTransfer: DataTransfer): Promise<PickedFile[]> {
  const items = Array.from(dataTransfer.items || []);
  const entries = items.map((item: any) => (item.webkitGetAsEntry ? item.webkitGetAsEntry() : null)).filter(Boolean);
  if (entries.length === 0) return Array.from(dataTransfer.files || []).map((f) => fromFile(f));
  const out: PickedFile[] = [];
  for (const entry of entries) await walk(entry, '', out);
  return out;
}
