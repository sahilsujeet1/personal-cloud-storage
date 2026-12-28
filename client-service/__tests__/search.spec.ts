/**
 * Recursive search: name matches (every word, any case), nearer first, limits, hidden uploads.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FsHandler } from '../src/relay/fs-handler';
import { ShareResolver, shareId } from '../src/relay/shares';

describe('FsHandler.search', () => {
  let dir: string;
  let handler: FsHandler;
  let root: string;

  beforeAll(() => {
    dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-search-')));
    const make = (rel: string, content?: string) => {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      if (content === undefined) fs.mkdirSync(full, { recursive: true });
      else fs.writeFileSync(full, content);
    };
    make('Holiday Photos');
    make('Holiday Photos/beach holiday.jpg', 'x');
    make('Work/Reports/holiday-plan.docx', 'yy');
    make('Work/notes.txt', 'z');
    make('Work/.pcs-upload-1234.part', 'hidden');
    handler = new FsHandler(new ShareResolver({ sharePaths: [dir] }));
    root = shareId(dir);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('finds files and folders at any depth, case-insensitively, nearest first', async () => {
    const { results, truncated } = await handler.search(root, '', 'HOLIDAY');
    expect(results.map((r) => r.path)).toEqual(['Holiday Photos', 'Holiday Photos/beach holiday.jpg', 'Work/Reports/holiday-plan.docx']);
    expect(results[0]).toMatchObject({ type: 'dir', name: 'Holiday Photos' });
    expect(results[1]).toMatchObject({ type: 'file', size: 1 });
    expect(truncated).toBe(false);
  });

  it('needs every word, searches only below the given folder, and hides uploads in progress', async () => {
    expect((await handler.search(root, '', 'holiday plan')).results.map((r) => r.name)).toEqual(['holiday-plan.docx']);
    expect((await handler.search(root, 'Work', 'holiday')).results.map((r) => r.path)).toEqual(['Work/Reports/holiday-plan.docx']);
    expect((await handler.search(root, '', 'pcs-upload')).results).toEqual([]);
  });

  it('stops at the limit and says so; refuses empty queries and paths outside the share', async () => {
    expect(await handler.search(root, '', 'holiday', 1)).toMatchObject({ truncated: true, results: [expect.objectContaining({ name: 'Holiday Photos' })] });
    await expect(handler.search(root, '', '   ')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(handler.search(root, '../', 'x')).rejects.toMatchObject({ code: 'FORBIDDEN_PATH' });
  });
});
