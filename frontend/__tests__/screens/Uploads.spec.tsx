/**
 * Uploads: the upload manager (chunks, resume, pause, cancel, retries), the
 * floating progress panel, the Uploads screen, and the file browser's Upload menu.
 */

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';

/** What the mocked file handles read (jest.setup.js). */
const mockReads = (): { uri: string; offset: number; length: number }[] => jest.requireMock('expo-file-system').FileHandle.reads;
import { uploadService, UploadSession, UploadSummary } from '../../src/services/upload.service';
import { fileService } from '../../src/services/file.service';
import { parallelChunks, resetUploadsForTests, uploadManager, UploadItem, uploadTiming } from '../../src/state/uploads';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { UploadPanel } from '../../src/components/UploadPanel';
import UploadsScreen from '../../src/screens/UploadsScreen';
import { renderBrowser } from '../../test-utils/browserStack';
import * as picker from '../../src/utils/pickUploads';

const CHUNK = 4;
const dest = { deviceId: 'd1', deviceName: 'Office PC', root: 'r1', path: 'Photos', label: 'Data › Photos' };

function summary(extra: Partial<UploadSummary> = {}): UploadSummary {
  return {
    id: 'up-1', deviceId: 'd1', deviceName: 'Office PC', root: 'r1', path: 'Photos', name: 'a.bin', size: 10,
    chunkSize: CHUNK, receivedBytes: 0, status: 'active', finalName: null, error: null,
    createdAt: '2026-12-24T10:00:00Z', updatedAt: '2026-12-24T10:00:00Z', completedAt: null, ...extra,
  };
}

const session = (received: number[] = [], extra: Partial<UploadSummary> = {}): UploadSession => ({
  upload: summary(extra),
  chunkSize: CHUNK,
  received,
});

const file = (name = 'a.bin', size = 10) => ({ name, size, source: { kind: 'uri' as const, uri: `file:///${name}` } });
const item = (key: string) => uploadManager.list().find((i) => i.key === key) as UploadItem;
const only = () => uploadManager.list()[0];

const defaultTiming = { ...uploadTiming };

beforeEach(() => {
  jest.restoreAllMocks();
  resetUploadsForTests();
  Object.assign(uploadTiming, defaultTiming, { backoffMs: 1, maxBackoffMs: 5 });
  (FileSystem.readAsStringAsync as jest.Mock).mockImplementation(async (_uri: string, opts: any) => 'x'.repeat(Math.ceil((opts.length * 4) / 3)));
});

describe('upload manager', () => {
  it('sends every chunk (binary on phones) and completes', async () => {
    mockReads().length = 0;
    jest.spyOn(uploadService, 'start').mockResolvedValue(session());
    const send = jest.spyOn(uploadService, 'sendChunk').mockResolvedValue({ receivedBytes: 0 });
    const complete = jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed', finalName: 'a.bin' }));
    const done = jest.fn();
    uploadManager.onCompleted(done);

    uploadManager.add([file()], dest);
    await waitFor(() => expect(only().status).toBe('completed'));

    expect(uploadService.start).toHaveBeenCalledWith('d1', 'r1', 'Photos', 'a.bin', 10, false);
    expect(send.mock.calls.map((c) => c[2]).sort()).toEqual([0, 1, 2]); // 10 bytes in 4-byte chunks
    // The bytes themselves (not base64 text, a third larger), read at each chunk's position
    const last = send.mock.calls.find((c) => c[2] === 2)![3] as any;
    expect(last.kind).toBe('binary');
    expect(new Uint8Array(last.data)).toEqual(new Uint8Array([7, 7]));
    expect(mockReads()).toContainEqual({ uri: 'file:///a.bin', offset: 8, length: 2 });
    expect(FileSystem.readAsStringAsync).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith('d1', 'up-1');
    expect(only().sent).toBe(10);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ path: 'Photos', name: 'a.bin' }));
  });

  it('falls back to base64 for a file the new file API cannot open', async () => {
    jest.spyOn(File.prototype, 'open').mockImplementation(() => {
      throw new Error('unsupported URI');
    });
    jest.spyOn(uploadService, 'start').mockResolvedValue(session());
    const send = jest.spyOn(uploadService, 'sendChunk').mockResolvedValue({ receivedBytes: 0 });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed', finalName: 'a.bin' }));

    uploadManager.add([file()], dest);
    await waitFor(() => expect(only().status).toBe('completed'));
    expect(send.mock.calls[0][3]).toMatchObject({ kind: 'base64' });
    expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith('file:///a.bin', expect.objectContaining({ position: 8, length: 2 }));
  });

  it('resumes by sending only the chunks the computer is missing', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session());
    let release: () => void = () => {};
    const send = jest.spyOn(uploadService, 'sendChunk').mockImplementation(() => new Promise((r) => (release = () => r({ receivedBytes: 0 }))));
    uploadManager.add([file()], dest);
    const key = only().key;
    await waitFor(() => expect(send).toHaveBeenCalled());

    const pause = jest.spyOn(uploadService, 'pause').mockResolvedValue();
    uploadManager.pause(key);
    expect(item(key).status).toBe('paused');
    expect(pause).toHaveBeenCalledWith('up-1');
    release();

    send.mockReset().mockResolvedValue({ receivedBytes: 0 });
    jest.spyOn(uploadService, 'resume').mockResolvedValue(session([0, 2], { receivedBytes: 6 }));
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    uploadManager.resume(key);
    await waitFor(() => expect(item(key).status).toBe('completed'));
    expect(uploadService.resume).toHaveBeenCalledWith('d1', 'up-1');
    expect(send.mock.calls.map((c) => c[2])).toEqual([1]);
  });

  it('retries a network hiccup, then carries on', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    const send = jest
      .spyOn(uploadService, 'sendChunk')
      .mockRejectedValueOnce({ code: 'ERR_NETWORK' })
      .mockResolvedValue({ receivedBytes: 3 });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    uploadManager.add([file('small.txt', 3)], dest);
    await waitFor(() => expect(only().status).toBe('completed'), { timeout: 4000 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  /** Like axios: never settles on its own, rejects when its signal is aborted. */
  const hang = (_d: string, _u: string, _i: number, _b: unknown, opts: any) =>
    new Promise<never>((_, reject) => opts.signal.addEventListener('abort', () => reject({ name: 'CanceledError', code: 'ERR_CANCELED' })));

  it('resends a chunk whose request hangs (no error, no progress) and finishes by itself', async () => {
    Object.assign(uploadTiming, { stallMs: 60, watchdogMs: 10 });
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 80 })); // 20 chunks
    const attempts = new Map<number, number>();
    const send = jest.spyOn(uploadService, 'sendChunk').mockImplementation((d, u, index, b, opts: any) => {
      const n = (attempts.get(index) || 0) + 1;
      attempts.set(index, n);
      // every 4th chunk hangs the first time, like a phone that stops sending
      return index % 4 === 3 && n === 1 ? hang(d, u, index, b, opts) : Promise.resolve({ receivedBytes: 0 });
    });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    const pause = jest.spyOn(uploadService, 'pause').mockResolvedValue();

    uploadManager.add([file('IMG_4556.mov', 80)], dest);
    await waitFor(() => expect(only().status).toBe('completed'), { timeout: 4000 });
    expect(new Set(send.mock.calls.map((c) => c[2])).size).toBe(20);
    expect(attempts.get(3)).toBe(2);
    expect(pause).not.toHaveBeenCalled(); // never paused on its own
  });

  it('keeps retrying network drops (more than a few) before giving up', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    const send = jest.spyOn(uploadService, 'sendChunk');
    for (let i = 0; i < 7; i++) send.mockRejectedValueOnce({ code: 'ERR_NETWORK' });
    send.mockResolvedValue({ receivedBytes: 3 });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    uploadManager.add([file('small.txt', 3)], dest);
    await waitFor(() => expect(only().status).toBe('completed'), { timeout: 4000 });
    expect(send).toHaveBeenCalledTimes(8);
  });

  it('fails with a clear message if the connection keeps stopping', async () => {
    Object.assign(uploadTiming, { stallMs: 20, watchdogMs: 5, retries: 2 });
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    jest.spyOn(uploadService, 'sendChunk').mockImplementation(hang as any);
    jest.spyOn(uploadService, 'pause').mockResolvedValue();
    uploadManager.add([file('small.txt', 3)], dest);
    await waitFor(() => expect(only().status).toBe('failed'), { timeout: 4000 });
    expect(only().error).toMatch(/connection keeps stopping/);
  });

  it('pausing during a hung request pauses (it is not resent)', async () => {
    Object.assign(uploadTiming, { stallMs: 10_000 });
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    const send = jest.spyOn(uploadService, 'sendChunk').mockImplementation(hang as any);
    jest.spyOn(uploadService, 'pause').mockResolvedValue();
    uploadManager.add([file('small.txt', 3)], dest);
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    uploadManager.pause(only().key);
    await new Promise((r) => setTimeout(r, 50));
    expect(only().status).toBe('paused');
    expect(send).toHaveBeenCalledTimes(1);
  });

  /** A browser File whose reads can fail or come back short (iOS releasing a picked video). */
  const flakyFile = (size: number, reads: Array<'ok' | 'short' | 'fail'>) => {
    const queue = [...reads];
    const blob = {
      size,
      slice: (start: number, end: number) => ({
        arrayBuffer: async () => {
          const next = queue.shift() || 'ok';
          if (next === 'fail') throw Object.assign(new Error('The requested file could not be read'), { name: 'NotReadableError' });
          return new ArrayBuffer(next === 'short' ? 0 : end - start);
        },
      }),
    } as unknown as Blob;
    return { name: 'IMG_0001.MOV', size, source: { kind: 'blob' as const, blob } };
  };

  it('checks each chunk it reads and re-reads a short or failed read before sending', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    const send = jest.spyOn(uploadService, 'sendChunk').mockResolvedValue({ receivedBytes: 3 });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    uploadManager.add([flakyFile(3, ['short', 'fail', 'ok'])], dest);
    await waitFor(() => expect(only().status).toBe('completed'), { timeout: 4000 });
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0][3] as any).data.byteLength).toBe(3); // only a complete chunk is sent
  });

  it('asks to choose the file again when it can no longer be read, then continues', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    jest.spyOn(uploadService, 'pause').mockResolvedValue();
    const send = jest.spyOn(uploadService, 'sendChunk').mockResolvedValue({ receivedBytes: 3 });
    uploadManager.add([flakyFile(3, ['fail', 'fail', 'fail'])], dest);
    await waitFor(() => expect(only().status).toBe('failed'), { timeout: 4000 });
    expect(only()).toMatchObject({ needsFile: true, error: expect.stringMatching(/Choose it again/) });
    expect(send).not.toHaveBeenCalled();

    jest.spyOn(uploadService, 'resume').mockResolvedValue(session([], { size: 3 }));
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    expect(() => uploadManager.replaceFile(only().key, flakyFile(4, []))).toThrow(/same file/);
    uploadManager.replaceFile(only().key, flakyFile(3, []));
    await waitFor(() => expect(only().status).toBe('completed'), { timeout: 4000 });
  });

  it('stops on errors that retrying can’t fix and shows why', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 3 }));
    jest.spyOn(uploadService, 'sendChunk').mockRejectedValue({
      response: { status: 403, data: { code: 'STORAGE_LOCKED', error: 'Backup is locked. Enter its password to open it.' } },
    });
    const pause = jest.spyOn(uploadService, 'pause').mockResolvedValue();
    uploadManager.add([file('small.txt', 3)], dest);
    await waitFor(() => expect(only().status).toBe('failed'));
    expect(only().error).toBe('Backup is locked. Enter its password to open it.');
    expect(pause).toHaveBeenCalledWith('up-1', 'Backup is locked. Enter its password to open it.');
  });

  it('cancels, telling the server to throw the upload away', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session());
    jest.spyOn(uploadService, 'sendChunk').mockImplementation(() => new Promise(() => {}));
    const cancel = jest.spyOn(uploadService, 'cancel').mockResolvedValue();
    uploadManager.add([file()], dest);
    await waitFor(() => expect(uploadService.sendChunk).toHaveBeenCalled());
    uploadManager.cancel(only().key);
    expect(only().status).toBe('cancelled');
    expect(cancel).toHaveBeenCalledWith('up-1');
  });

  it('runs two big files at a time and queues the rest', async () => {
    jest.spyOn(uploadService, 'start').mockImplementation(() => new Promise(() => {}));
    uploadManager.add([file('1', 100 * 1024 * 1024), file('2', 100 * 1024 * 1024), file('3', 100 * 1024 * 1024)], dest);
    await waitFor(() => expect(uploadService.start).toHaveBeenCalledTimes(2));
    expect(uploadManager.list().map((i) => i.status)).toEqual(['uploading', 'uploading', 'queued']);
  });

  it('resumes an upload interrupted by a reload with the same file chosen again', async () => {
    jest.spyOn(uploadService, 'resume').mockResolvedValue(session([0], { receivedBytes: 4 }));
    const send = jest.spyOn(uploadService, 'sendChunk').mockResolvedValue({ receivedBytes: 10 });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    expect(() => uploadManager.resumeWithFile(summary({ status: 'paused', receivedBytes: 4 }), file('a.bin', 99))).toThrow(/same file/);
    uploadManager.resumeWithFile(summary({ status: 'paused', receivedBytes: 4 }), file('a.bin', 10));
    await waitFor(() => expect(only().status).toBe('completed'));
    expect(send.mock.calls.map((c) => c[2]).sort()).toEqual([1, 2]);
  });
});

describe('UploadPanel', () => {
  it('shows progress and controls, and opens the history', async () => {
    jest.spyOn(uploadService, 'start').mockImplementation(() => new Promise(() => {}));
    const openHistory = jest.fn();
    render(<UploadPanel onOpenHistory={openHistory} />);
    expect(screen.queryByTestId('upload-panel')).toBeNull();

    act(() => uploadManager.add([file('holiday.mp4', 2048)], dest));
    expect(await screen.findByText(/Uploading 1 item/)).toBeTruthy();
    expect(screen.getByTestId('upload-row-holiday.mp4')).toBeTruthy();
    expect(screen.getByTestId('upload-pause-holiday.mp4')).toBeTruthy();
    fireEvent.press(screen.getByTestId('upload-history-button'));
    expect(openHistory).toHaveBeenCalled();
  });

  it('floats above the Android navigation buttons', async () => {
    const safeArea = require('react-native-safe-area-context');
    jest.spyOn(safeArea, 'useSafeAreaInsets').mockReturnValue({ top: 24, bottom: 48, left: 0, right: 0 });
    jest.spyOn(uploadService, 'start').mockImplementation(() => new Promise(() => {}));
    render(<UploadPanel onOpenHistory={jest.fn()} />);
    act(() => uploadManager.add([file('bars.mp4', 10)], dest));
    const panel = await screen.findByTestId('upload-panel');
    const style = Object.assign({}, ...[panel.props.style].flat(3).filter(Boolean));
    expect(style.bottom).toBeGreaterThanOrEqual(48);
  });
});

describe('UploadsScreen', () => {
  it('lists interrupted uploads (resume by choosing the file) and the history', async () => {
    jest.spyOn(uploadService, 'history').mockResolvedValue([
      summary({ id: 'u1', name: 'video.mp4', size: 10, status: 'paused', receivedBytes: 4 }),
      summary({ id: 'u2', name: 'done.jpg', status: 'completed', finalName: 'done (1).jpg', completedAt: '2026-12-24T11:00:00Z' }),
    ]);
    jest.spyOn(picker, 'pickUploads').mockResolvedValue([file('video.mp4', 10)]);
    const resume = jest.spyOn(uploadManager, 'resumeWithFile').mockReturnValue('k');
    render(<UploadsScreen />);

    expect(await screen.findByTestId('interrupted-video.mp4')).toBeTruthy();
    expect(screen.getByText('done (1).jpg')).toBeTruthy();
    fireEvent.press(screen.getByTestId('resume-interrupted-video.mp4'));
    await waitFor(() => expect(resume).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }), expect.objectContaining({ name: 'video.mp4' })));
  });

  it('clears the history', async () => {
    jest.spyOn(uploadService, 'history').mockResolvedValue([summary({ status: 'completed' })]);
    const clear = jest.spyOn(uploadService, 'clearFinished').mockResolvedValue();
    render(<UploadsScreen />);
    fireEvent.press(await screen.findByTestId('clear-upload-history'));
    await waitFor(() => expect(clear).toHaveBeenCalled());
  });
});

describe('File browser: Upload', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  const route = { params: { deviceId: 'd1', deviceName: 'Office PC', isPasswordProtected: false } };
  const drive = { id: 'r1', name: 'Data', totalBytes: 1e12, freeBytes: 4e11 };

  beforeEach(() => {
    resetPreferencesForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
    jest.spyOn(fileService, 'list').mockResolvedValue({ path: '', truncated: false, entries: [] });
  });

  async function openDrive() {
    renderBrowser((route).params, navigation);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    await screen.findByTestId('upload-button');
  }

  it('uploads chosen files to the open folder', async () => {
    const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
    jest.spyOn(picker, 'pickUploads').mockResolvedValue([file('a.jpg', 5), file('b.jpg', 6)]);
    await openDrive();

    fireEvent.press(screen.getByTestId('upload-button'));
    expect(screen.getByTestId('upload-pick-media')).toBeTruthy(); // photos & videos
    expect(screen.queryByTestId('upload-pick-folder')).toBeNull(); // folders: web only (Jest runs as a phone)
    fireEvent.press(screen.getByTestId('upload-pick-files'));

    await waitFor(() => expect(add).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.jpg' }), expect.objectContaining({ name: 'b.jpg' })], {
      deviceId: 'd1', deviceName: 'Office PC', root: 'r1', path: '', label: 'Data',
    }));
  });

  describe('name clashes', () => {
    const existing = (names: string[]) =>
      (fileService.list as jest.Mock).mockResolvedValue({
        path: '',
        truncated: false,
        entries: names.map((name) => ({ name, type: 'file', size: 1, modifiedAt: '2026-01-01T00:00:00Z' })),
      });
    const pick = async (names: string[]) => {
      jest.spyOn(picker, 'pickUploads').mockResolvedValue(names.map((n) => file(n, 3)));
      await openDrive();
      fireEvent.press(screen.getByTestId('upload-button'));
      fireEvent.press(screen.getByTestId('upload-pick-files'));
      return screen.findByTestId('upload-conflicts');
    };
    const uploaded = (add: jest.SpyInstance) => add.mock.calls.flatMap((c) => c[0]).map((f: any) => `${f.name}${f.replace ? ' (replace)' : ''}`);

    it('asks, and replaces the existing files', async () => {
      existing(['a.jpg']);
      const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
      await pick(['a.jpg', 'b.jpg']);
      expect(screen.getByText('“a.jpg” already exists in Data.')).toBeTruthy();
      fireEvent.press(screen.getByTestId('conflict-replace-all'));
      await waitFor(() => expect(uploaded(add)).toEqual(['a.jpg (replace)', 'b.jpg']));
    });

    it('skips the clashing files', async () => {
      existing(['a.jpg', 'B.JPG']);
      const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
      await pick(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(screen.getByText('The destination already has 2 files with the same names.')).toBeTruthy();
      fireEvent.press(screen.getByTestId('conflict-skip-all'));
      await waitFor(() => expect(uploaded(add)).toEqual(['c.jpg']));
    });

    it('lets the user decide for each file, or apply a choice to the rest', async () => {
      existing(['1.jpg', '2.jpg', '3.jpg']);
      const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
      await pick(['1.jpg', '2.jpg', '3.jpg']);
      fireEvent.press(screen.getByTestId('conflict-decide'));
      expect(screen.getByText('File 1 of 3')).toBeTruthy();
      fireEvent.press(screen.getByTestId('conflict-replace'));
      expect(screen.getByText('File 2 of 3')).toBeTruthy();
      fireEvent.press(screen.getByTestId('conflict-apply-rest'));
      fireEvent.press(screen.getByTestId('conflict-keep'));
      await waitFor(() => expect(uploaded(add)).toEqual(['1.jpg (replace)', '2.jpg', '3.jpg']));
    });

    it('cancels the whole upload', async () => {
      existing(['a.jpg']);
      const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
      await pick(['a.jpg', 'b.jpg']);
      fireEvent.press(screen.getByTestId('conflict-cancel'));
      expect(await screen.findByText('Upload cancelled')).toBeTruthy();
      expect(add).not.toHaveBeenCalled();
    });

    it('checks existing sub-folders of a folder upload', async () => {
      const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
      jest.spyOn(fileService, 'createFolder').mockRejectedValue({ response: { status: 409, data: { code: 'ALREADY_EXISTS' } } });
      (fileService.list as jest.Mock).mockImplementation(async (_d: string, _r: string, path: string) => ({
        path,
        truncated: false,
        entries: path === 'Trip' ? [{ name: 'top.jpg', type: 'file', size: 1, modifiedAt: '2026-01-01T00:00:00Z' }] : [],
      }));
      jest.spyOn(picker, 'pickUploads').mockResolvedValue([{ ...file('top.jpg', 1), relativeDir: 'Trip' }]);
      await openDrive();
      fireEvent.press(screen.getByTestId('upload-button'));
      fireEvent.press(screen.getByTestId('upload-pick-files'));
      expect(await screen.findByText('“top.jpg” already exists in Data › Trip.')).toBeTruthy();
      fireEvent.press(screen.getByTestId('conflict-keep-all'));
      await waitFor(() => expect(uploaded(add)).toEqual(['top.jpg']));
    });
  });

  it('recreates sub-folders for folder uploads, then uploads into them', async () => {
    const add = jest.spyOn(uploadManager, 'add').mockImplementation(() => {});
    const mkdir = jest.spyOn(fileService, 'createFolder').mockImplementation(async (_d, _r, _p, name) => {
      if (name === 'Trip') throw { response: { status: 409, data: { code: 'ALREADY_EXISTS' } } }; // existing is fine
      return { name };
    });
    jest.spyOn(picker, 'pickUploads').mockResolvedValue([
      { ...file('top.jpg', 1), relativeDir: 'Trip' },
      { ...file('day1.jpg', 1), relativeDir: 'Trip/Day 1' },
    ]);
    await openDrive();
    fireEvent.press(screen.getByTestId('upload-button'));
    fireEvent.press(screen.getByTestId('upload-pick-files'));

    await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    expect(mkdir.mock.calls.map((c) => [c[2], c[3]])).toEqual([['', 'Trip'], ['Trip', 'Day 1']]);
    expect(add.mock.calls.map((c) => c[1].path).sort()).toEqual(['Trip', 'Trip/Day 1']);
  });

  it('refreshes the folder when an upload into it finishes', async () => {
    jest.spyOn(uploadService, 'start').mockResolvedValue(session([], { size: 1, path: '' }));
    jest.spyOn(uploadService, 'sendChunk').mockResolvedValue({ receivedBytes: 1 });
    jest.spyOn(uploadService, 'complete').mockResolvedValue(summary({ status: 'completed' }));
    jest.spyOn(picker, 'pickUploads').mockResolvedValue([file('new.txt', 1)]);
    await openDrive();
    const listCalls = (fileService.list as jest.Mock).mock.calls.length;

    fireEvent.press(screen.getByTestId('upload-button'));
    fireEvent.press(screen.getByTestId('upload-pick-files'));
    await waitFor(() => expect((fileService.list as jest.Mock).mock.calls.length).toBeGreaterThan(listCalls), { timeout: 4000 });
  });
});

describe('upload speed settings', () => {
  const MiB = 1024 * 1024;

  it('keeps about 24 MiB of chunks in flight per file (more chunks when they are small)', () => {
    expect([4, 8, 16].map((m) => parallelChunks(m * MiB))).toEqual([6, 3, 2]);
  });

  it('sends up to 4 small files at once (photos), 2 big ones', async () => {
    const started: string[] = [];
    const pending: (() => void)[] = [];
    jest.spyOn(uploadService, 'start').mockImplementation(async (_d, _r, _p, name: string) => {
      started.push(name);
      await new Promise<void>((resolve) => pending.push(resolve));
      return session();
    });
    uploadManager.add(['a', 'b', 'c', 'd', 'e'].map((n) => file(`${n}.jpg`, 3 * MiB)), dest);
    await waitFor(() => expect(started).toHaveLength(4));
    expect(started).toEqual(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']);

    resetUploadsForTests();
    started.length = 0;
    uploadManager.add(['x', 'y', 'z'].map((n) => file(`${n}.mp4`, 200 * MiB)), dest);
    await waitFor(() => expect(started).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(started).toEqual(['x.mp4', 'y.mp4']);
    pending.forEach((resolve) => resolve());
  });
});
