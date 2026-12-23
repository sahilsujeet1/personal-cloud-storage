/**
 * FileOps — changes the agent makes on the PC at the owner's request:
 * new folder, rename, delete, copy, move, and properties (sizes).
 *
 * Safety rules:
 * - every source and destination is resolved inside a shared folder
 *   (resolveInsideRoot, symlink-safe); a shared folder itself can't be
 *   renamed or deleted
 * - new names are validated (no separators, no names Windows forbids)
 * - copy/move never overwrite: clashes get "name (1).ext"
 * - a folder can't be copied or moved into itself
 * - PCS_READ_ONLY=true turns every change off
 */

import { promises as fsp } from 'fs';
import * as path from 'path';
import { PathError, resolveInsideRoot } from './safe-path';
import { ShareResolver } from './shares';
import { ItemProperties, PropertiesResult } from './relay.protocol';

const MAX_NAME_LENGTH = 255;
const FORBIDDEN_CHARS = /[\\/:*?"<>|\u0000-\u001f]/;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const STAT_MAX_ENTRIES = 200_000;
const STAT_DEADLINE_MS = 20_000;

const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin';
const samePath = (a: string, b: string) =>
  caseInsensitive ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
const isInsideOrEqual = (parent: string, child: string) => {
  const rel = path.relative(caseInsensitive ? parent.toLowerCase() : parent, caseInsensitive ? child.toLowerCase() : child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/** @throws PathError INVALID_NAME */
export function validateName(name: string): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.length > MAX_NAME_LENGTH ||
    FORBIDDEN_CHARS.test(trimmed) ||
    WINDOWS_RESERVED.test(trimmed) ||
    /[. ]$/.test(trimmed)
  ) {
    throw new PathError('INVALID_NAME', 'Names can’t be empty, end with a dot or space, or contain \\ / : * ? " < > |');
  }
  return trimmed;
}

async function exists(p: string): Promise<boolean> {
  try {
    await fsp.lstat(p);
    return true;
  } catch {
    return false;
  }
}

/** "photo.jpg" → "photo (1).jpg", "Docs" → "Docs (1)", … until free. */
async function uniqueTarget(dir: string, name: string, isDirectory: boolean): Promise<string> {
  let candidate = path.join(dir, name);
  if (!(await exists(candidate))) return candidate;
  const ext = isDirectory ? '' : path.extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 1; i < 10_000; i++) {
    candidate = path.join(dir, `${stem} (${i})${ext}`);
    if (!(await exists(candidate))) return candidate;
  }
  throw new PathError('ALREADY_EXISTS', 'Too many items with this name');
}

export interface FileOpsOptions {
  readOnly?: boolean;
}

export class FileOps {
  constructor(
    private readonly shares: ShareResolver,
    private readonly options: FileOpsOptions = {}
  ) {}

  async mkdir(root: string, parentPath: string, name: string): Promise<{ name: string }> {
    this.assertWritable();
    const cleanName = validateName(name);
    const parent = await this.resolveDir(root, parentPath);
    const target = path.join(parent, cleanName);
    if (await exists(target)) throw new PathError('ALREADY_EXISTS', 'An item with this name already exists');
    await fsp.mkdir(target);
    return { name: cleanName };
  }

  async rename(root: string, itemPath: string, newName: string): Promise<{ name: string }> {
    this.assertWritable();
    const cleanName = validateName(newName);
    const source = await this.resolveItem(root, itemPath);
    const target = path.join(path.dirname(source), cleanName);
    // A case-only rename ("report" → "Report") targets the same file on Windows/macOS
    if ((await exists(target)) && !samePath(source, target)) {
      throw new PathError('ALREADY_EXISTS', 'An item with this name already exists');
    }
    await fsp.rename(source, target);
    return { name: cleanName };
  }

  async remove(root: string, itemPaths: string[]): Promise<{ deleted: number }> {
    this.assertWritable();
    // Resolve everything first so one bad path deletes nothing
    const targets = await Promise.all(itemPaths.map((p) => this.resolveItem(root, p)));
    for (const target of targets) {
      await fsp.rm(target, { recursive: true, force: false });
    }
    return { deleted: targets.length };
  }

  async copy(root: string, itemPaths: string[], destRoot: string, destPath: string): Promise<{ names: string[] }> {
    return this.transfer('copy', root, itemPaths, destRoot, destPath);
  }

  async move(root: string, itemPaths: string[], destRoot: string, destPath: string): Promise<{ names: string[] }> {
    return this.transfer('move', root, itemPaths, destRoot, destPath);
  }

  /** Counts and total size; folders are measured recursively (bounded). */
  async stat(root: string, itemPaths: string[]): Promise<PropertiesResult> {
    const deadline = Date.now() + STAT_DEADLINE_MS;
    const result: PropertiesResult = { files: 0, folders: 0, totalBytes: 0, truncated: false, items: [] };
    let visited = 0;

    for (const itemPath of itemPaths) {
      const target = await this.resolveItem(root, itemPath, true);
      const stats = await fsp.stat(target);
      const item: ItemProperties = {
        name: path.basename(target),
        type: stats.isDirectory() ? 'dir' : 'file',
        size: stats.isDirectory() ? 0 : stats.size,
        modifiedAt: stats.mtime.toISOString(),
        createdAt: stats.birthtime.toISOString(),
      };

      if (stats.isDirectory()) {
        result.folders++;
        const stack = [target];
        while (stack.length > 0) {
          if (visited >= STAT_MAX_ENTRIES || Date.now() > deadline) {
            result.truncated = true;
            break;
          }
          const dir = stack.pop()!;
          let dirents;
          try {
            dirents = await fsp.readdir(dir, { withFileTypes: true });
          } catch {
            continue; // unreadable folder: skip
          }
          for (const dirent of dirents) {
            visited++;
            const child = path.join(dir, dirent.name);
            if (dirent.isDirectory()) {
              result.folders++;
              stack.push(child);
            } else if (dirent.isFile()) {
              try {
                const size = (await fsp.stat(child)).size;
                result.files++;
                result.totalBytes += size;
                item.size += size;
              } catch {
                // vanished or unreadable
              }
            }
          }
        }
      } else {
        result.files++;
        result.totalBytes += stats.size;
      }
      result.items.push(item);
    }
    return result;
  }

  // ---- helpers --------------------------------------------------------------

  private async transfer(
    mode: 'copy' | 'move',
    root: string,
    itemPaths: string[],
    destRoot: string,
    destPath: string
  ): Promise<{ names: string[] }> {
    this.assertWritable();
    const destDir = await this.resolveDir(destRoot, destPath);
    const sources = await Promise.all(itemPaths.map((p) => this.resolveItem(root, p)));

    for (const source of sources) {
      if ((await fsp.stat(source)).isDirectory() && isInsideOrEqual(source, destDir)) {
        throw new PathError('BAD_REQUEST', `Can’t ${mode} a folder into itself`);
      }
    }

    const names: string[] = [];
    for (const source of sources) {
      // Moving into the folder it is already in changes nothing
      if (mode === 'move' && samePath(path.dirname(source), destDir)) {
        names.push(path.basename(source));
        continue;
      }
      const isDirectory = (await fsp.stat(source)).isDirectory();
      const target = await uniqueTarget(destDir, path.basename(source), isDirectory);
      if (mode === 'copy') {
        await fsp.cp(source, target, { recursive: true, errorOnExist: true, force: false });
      } else {
        try {
          await fsp.rename(source, target);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
          // Different disks: copy, then remove the original
          await fsp.cp(source, target, { recursive: true, errorOnExist: true, force: false });
          await fsp.rm(source, { recursive: true, force: false });
        }
      }
      names.push(path.basename(target));
    }
    return { names };
  }

  private assertWritable(): void {
    if (this.options.readOnly) {
      throw new PathError('READ_ONLY', 'Changes are turned off on this computer (PCS_READ_ONLY)');
    }
  }

  private async shareRoot(root: string): Promise<string> {
    const share = await this.shares.find(root);
    if (!share) throw new PathError('UNKNOWN_ROOT', 'Drive is not shared or not attached');
    return share.path;
  }

  /** An existing item inside a share; the share's own root is refused unless allowed. */
  private async resolveItem(root: string, itemPath: string, allowRoot = false): Promise<string> {
    if (typeof itemPath !== 'string') throw new PathError('BAD_REQUEST', 'Invalid path');
    const shareRoot = await this.shareRoot(root);
    const resolved = await resolveInsideRoot(shareRoot, itemPath);
    if (!allowRoot && samePath(resolved, await fsp.realpath(shareRoot))) {
      throw new PathError('BAD_REQUEST', 'A shared folder itself can’t be changed here; use Manage shared folders');
    }
    return resolved;
  }

  private async resolveDir(root: string, dirPath: string): Promise<string> {
    const resolved = await resolveInsideRoot(await this.shareRoot(root), dirPath || '');
    if (!(await fsp.stat(resolved)).isDirectory()) throw new PathError('NOT_A_DIRECTORY', 'Not a folder');
    return resolved;
  }
}
