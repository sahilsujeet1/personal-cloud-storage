import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { fileService } from '../../src/services/file.service';
import { deviceService } from '../../src/services/device.service';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { sharingService } from '../../src/services/sharing.service';

/**
 * SPEC 8.3: FileBrowserScreen — live browsing through the relay
 */
describe('FileBrowserScreen', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  const route = (params: object = {}) => ({
    params: { deviceId: 'dev-1', deviceName: 'Office PC', isPasswordProtected: false, ...params },
  });

  const drive = { id: 'root-d', name: 'Data (D:)', totalBytes: 1e12, freeBytes: 4e11 };

  beforeEach(() => {
    jest.restoreAllMocks();
    navigation.goBack.mockReset();
    navigation.navigate.mockReset();
    resetPreferencesForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  });

  it('lists the shared drives', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);

    render(<FileBrowserScreen navigation={navigation} route={route()} />);

    expect(await screen.findByText('Data (D:)')).toBeTruthy();
    expect(screen.getByText(/free of/)).toBeTruthy();
  });

  it('opens a drive, then a folder, and navigates back with the breadcrumb', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
    const list = jest.spyOn(fileService, 'list').mockImplementation(async (_d, _r, path) => ({
      path,
      truncated: false,
      entries:
        path === ''
          ? [{ name: 'Photos', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' }]
          : [{ name: 'beach.jpg', type: 'file', size: 2048, modifiedAt: '2026-01-01T00:00:00Z' }],
    }));

    render(<FileBrowserScreen navigation={navigation} route={route()} />);

    fireEvent.press(await screen.findByTestId('drive-button-root-d'));
    fireEvent.press(await screen.findByTestId('folder-button-Photos'));
    expect(await screen.findByText('beach.jpg')).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith('dev-1', 'root-d', 'Photos');

    fireEvent.press(screen.getByTestId('breadcrumb--1'));
    expect(await screen.findByText('Photos')).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith('dev-1', 'root-d', '');
  });

  it('downloads a file by its path', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
    jest.spyOn(fileService, 'list').mockResolvedValue({
      path: '',
      truncated: false,
      entries: [{ name: 'notes.txt', type: 'file', size: 10, modifiedAt: '2026-01-01T00:00:00Z' }],
    });
    const download = jest.spyOn(fileService, 'download').mockResolvedValue();

    render(<FileBrowserScreen navigation={navigation} route={route()} />);
    fireEvent.press(await screen.findByTestId('drive-button-root-d'));
    fireEvent.press(await screen.findByTestId('download-button-notes.txt'));

    await waitFor(() =>
      expect(download).toHaveBeenCalledWith('dev-1', 'root-d', 'notes.txt', expect.any(Function), expect.anything())
    );
  });

  it('opens a file in the viewer when tapped', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
    jest.spyOn(fileService, 'list').mockResolvedValue({
      path: 'Videos',
      truncated: false,
      entries: [{ name: 'holiday.mp4', type: 'file', size: 5000, modifiedAt: '2026-01-01T00:00:00Z' }],
    });

    render(<FileBrowserScreen navigation={navigation} route={route()} />);
    fireEvent.press(await screen.findByTestId('drive-button-root-d'));
    fireEvent.press(await screen.findByTestId('file-button-holiday.mp4'));

    expect(navigation.navigate).toHaveBeenCalledWith('FileViewer', {
      deviceId: 'dev-1',
      root: 'root-d',
      folder: '',
      files: [{ name: 'holiday.mp4', size: 5000 }],
      index: 0,
    });
  });

  it('explains when the computer is offline', async () => {
    jest.spyOn(fileService, 'getDrives').mockRejectedValue({
      response: { status: 503, data: { code: 'DEVICE_OFFLINE', error: 'Device is offline' } },
    });

    render(<FileBrowserScreen navigation={navigation} route={route()} />);

    expect(await screen.findByText(/This computer is offline/)).toBeTruthy();
    expect(screen.getByText('Device offline')).toBeTruthy();
  });

  it('asks for the device password before browsing a protected device', async () => {
    const unlock = jest.spyOn(deviceService, 'unlock').mockResolvedValue();
    const getDrives = jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);

    render(<FileBrowserScreen navigation={navigation} route={route({ isPasswordProtected: true })} />);

    expect(screen.getByText('This computer is password protected')).toBeTruthy();
    expect(getDrives).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByTestId('password-input'), 'secret');
    fireEvent.press(screen.getByTestId('password-verify-button'));

    await waitFor(() => expect(unlock).toHaveBeenCalledWith('dev-1', 'secret'));
    expect(await screen.findByText('Data (D:)')).toBeTruthy();
  });

  describe('layouts', () => {
    const folderEntries = {
      path: '',
      truncated: false,
      entries: [
        { name: 'Trips', type: 'dir' as const, size: 0, modifiedAt: '2026-01-01T00:00:00Z' },
        { name: 'beach.jpg', type: 'file' as const, size: 2048, modifiedAt: '2026-01-01T00:00:00Z' },
        { name: 'clip.mp4', type: 'file' as const, size: 4096, modifiedAt: '2026-01-01T00:00:00Z' },
      ],
    };

    beforeEach(() => {
      jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
      jest.spyOn(fileService, 'list').mockResolvedValue(folderEntries);
    });

    it('switches between list, icons and thumbnails and remembers the choice', async () => {
      const getStreamUrls = jest
        .spyOn(fileService, 'getStreamUrls')
        .mockResolvedValue({ 'beach.jpg': 'http://pc/stream/beach.jpg' });

      render(<FileBrowserScreen navigation={navigation} route={route()} />);
      fireEvent.press(await screen.findByTestId('drive-button-root-d'));
      expect(await screen.findByTestId('file-list')).toBeTruthy();
      expect(screen.getByText('1 folder · 2 files')).toBeTruthy();

      fireEvent.press(screen.getByTestId('layout-icons'));
      expect(await screen.findByTestId('file-grid')).toBeTruthy();
      expect(screen.getByTestId('folder-tile-Trips')).toBeTruthy();
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.fileLayout', 'icons');
      expect(screen.queryByTestId('thumbnail-beach.jpg')).toBeNull(); // icons only

      fireEvent.press(screen.getByTestId('layout-thumbnails'));
      expect(await screen.findByTestId('thumbnail-beach.jpg')).toBeTruthy();
      expect(getStreamUrls).toHaveBeenCalledTimes(1);
      expect(getStreamUrls).toHaveBeenCalledWith('dev-1', 'root-d', ['beach.jpg']); // images only, one request
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.fileLayout', 'thumbnails');
    });

    it('restores the saved layout', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('icons');
      render(<FileBrowserScreen navigation={navigation} route={route()} />);
      fireEvent.press(await screen.findByTestId('drive-button-root-d'));
      expect(await screen.findByTestId('file-grid')).toBeTruthy();
    });

    it('opens folders and files from grid tiles', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('icons');
      render(<FileBrowserScreen navigation={navigation} route={route()} />);
      fireEvent.press(await screen.findByTestId('drive-button-root-d'));
      fireEvent.press(await screen.findByTestId('file-tile-clip.mp4'));
      expect(navigation.navigate).toHaveBeenCalledWith('FileViewer', expect.objectContaining({ index: 1, folder: '' }));

      fireEvent.press(screen.getByTestId('folder-tile-Trips'));
      await waitFor(() => expect(fileService.list).toHaveBeenLastCalledWith('dev-1', 'root-d', 'Trips'));
    });
  });

  describe('shared folder management entry points', () => {
    it('offers to choose folders when nothing is shared', async () => {
      jest.spyOn(fileService, 'getDrives').mockResolvedValue([]);
      render(<FileBrowserScreen navigation={navigation} route={route()} />);

      fireEvent.press(await screen.findByTestId('empty-manage-shares'));
      expect(navigation.navigate).toHaveBeenCalledWith('ManageShares', { deviceId: 'dev-1', deviceName: 'Office PC' });
    });

    it('has a Manage button above the drives', async () => {
      jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
      render(<FileBrowserScreen navigation={navigation} route={route()} />);

      fireEvent.press(await screen.findByTestId('manage-shares-button'));
      expect(navigation.navigate).toHaveBeenCalledWith('ManageShares', { deviceId: 'dev-1', deviceName: 'Office PC' });
    });
  });

  describe('selection and file operations', () => {
    const entries = [
      { name: 'Docs', type: 'dir' as const, size: 0, modifiedAt: '2026-01-01T00:00:00Z' },
      { name: 'a.txt', type: 'file' as const, size: 10, modifiedAt: '2026-01-01T00:00:00Z' },
      { name: 'b.jpg', type: 'file' as const, size: 20, modifiedAt: '2026-01-01T00:00:00Z' },
    ];
    const countText = () => screen.getByTestId('selection-count').props.children.join('');

    beforeEach(() => {
      jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
      jest.spyOn(fileService, 'list').mockResolvedValue({ path: '', truncated: false, entries });
    });

    const openFolder = async () => {
      render(<FileBrowserScreen navigation={navigation} route={route()} />);
      fireEvent.press(await screen.findByTestId('drive-button-root-d'));
      await screen.findByTestId('file-button-a.txt');
    };

    it('long-press starts selection; taps toggle; the bar shows the count', async () => {
      await openFolder();
      fireEvent(screen.getByTestId('file-button-a.txt'), 'longPress');
      expect(screen.getByTestId('selection-bar')).toBeTruthy();
      expect(countText()).toBe('1 selected');

      fireEvent.press(screen.getByTestId('folder-button-Docs')); // toggles instead of opening
      expect(countText()).toBe('2 selected');
      expect(fileService.list).toHaveBeenCalledTimes(1);

      fireEvent.press(screen.getByTestId('select-all'));
      expect(countText()).toBe('3 selected');

      fireEvent.press(screen.getByTestId('selection-close'));
      expect(screen.queryByTestId('selection-bar')).toBeNull();
    });

    it('rename is available for exactly one item and sends the new name', async () => {
      const rename = jest.spyOn(fileService, 'rename').mockResolvedValue({ name: 'notes.txt' });
      await openFolder();
      fireEvent.press(screen.getByTestId('select-button'));
      fireEvent.press(screen.getByTestId('file-button-a.txt'));
      fireEvent.press(screen.getByTestId('action-rename'));

      const input = await screen.findByTestId('text-prompt-input');
      expect(input.props.value).toBe('a.txt');
      fireEvent.changeText(input, 'notes.txt');
      fireEvent.press(screen.getByTestId('text-prompt-confirm'));

      await waitFor(() => expect(rename).toHaveBeenCalledWith('dev-1', 'root-d', 'a.txt', 'notes.txt'));
      expect(await screen.findByText('Renamed to notes.txt')).toBeTruthy();

      fireEvent.press(await screen.findByTestId('select-button'));
      fireEvent.press(screen.getByTestId('file-button-a.txt'));
      fireEvent.press(screen.getByTestId('file-button-b.jpg'));
      expect(screen.getByTestId('action-rename').props.accessibilityState?.disabled).toBe(true);
    });

    it('shows the server error in the rename dialog and keeps it open', async () => {
      jest
        .spyOn(fileService, 'rename')
        .mockRejectedValue({ response: { status: 409, data: { error: 'An item with this name already exists' } } });
      await openFolder();
      fireEvent(screen.getByTestId('file-button-a.txt'), 'longPress');
      fireEvent.press(screen.getByTestId('action-rename'));
      fireEvent.changeText(await screen.findByTestId('text-prompt-input'), 'b.jpg');
      fireEvent.press(screen.getByTestId('text-prompt-confirm'));
      expect(await screen.findByTestId('text-prompt-error')).toBeTruthy();
      expect(screen.getByText('An item with this name already exists')).toBeTruthy();
    });

    it('deletes after confirmation with the full paths', async () => {
      const del = jest.spyOn(fileService, 'deleteItems').mockResolvedValue({ deleted: 2 });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      await openFolder();
      fireEvent(screen.getByTestId('folder-button-Docs'), 'longPress');
      fireEvent.press(screen.getByTestId('file-button-b.jpg'));
      fireEvent.press(screen.getByTestId('action-delete'));

      expect(alert).toHaveBeenCalledWith('Delete 2 items?', expect.stringContaining('permanently deleted'), expect.any(Array));
      expect(del).not.toHaveBeenCalled();
      const confirm = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Delete');
      confirm.onPress();
      await waitFor(() => expect(del).toHaveBeenCalledWith('dev-1', 'root-d', ['Docs', 'b.jpg']));
      expect(await screen.findByText('Deleted 2 items')).toBeTruthy();
    });

    it('copies to a chosen destination', async () => {
      const copy = jest.spyOn(fileService, 'copyItems').mockResolvedValue({ names: ['a.txt'] });
      await openFolder();
      fireEvent(screen.getByTestId('file-button-a.txt'), 'longPress');
      fireEvent.press(screen.getByTestId('action-copy'));

      fireEvent.press(await screen.findByTestId('destination-folder-Docs'));
      await waitFor(() => expect(fileService.list).toHaveBeenLastCalledWith('dev-1', 'root-d', 'Docs'));
      fireEvent.press(await screen.findByTestId('destination-confirm'));

      await waitFor(() => expect(copy).toHaveBeenCalledWith('dev-1', 'root-d', ['a.txt'], 'root-d', 'Docs'));
      expect(await screen.findByText(/Copied 1 item to Data \(D:\) › Docs/)).toBeTruthy();
    });

    it('shows properties with sizes', async () => {
      jest.spyOn(fileService, 'getProperties').mockResolvedValue({
        files: 5,
        folders: 2,
        totalBytes: 2048,
        truncated: false,
        items: [{ name: 'Docs', type: 'dir', size: 2048, modifiedAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }],
      });
      await openFolder();
      fireEvent(screen.getByTestId('folder-button-Docs'), 'longPress');
      fireEvent.press(screen.getByTestId('action-properties'));

      expect(await screen.findByTestId('properties-table')).toBeTruthy();
      expect(screen.getByText(/2\.0 KB/)).toBeTruthy();
      expect(screen.getByText('5 files, 1 folders')).toBeTruthy();
    });

    it('creates a new folder', async () => {
      const mkdir = jest.spyOn(fileService, 'createFolder').mockResolvedValue({ name: 'Invoices' });
      await openFolder();
      fireEvent.press(screen.getByTestId('new-folder-button'));
      fireEvent.changeText(await screen.findByTestId('text-prompt-input'), 'Invoices');
      fireEvent.press(screen.getByTestId('text-prompt-confirm'));
      await waitFor(() => expect(mkdir).toHaveBeenCalledWith('dev-1', 'root-d', '', 'Invoices'));
    });

    it('shares the selected items with their paths and types', async () => {
      const create = jest.spyOn(sharingService, 'create').mockResolvedValue({
        share: {
          id: 's1', token: 'tok_abcdefghijklmnopqrstuvwxyz', url: 'http://app/s/tok', title: 'Docs and 1 more', deviceId: 'dev-1',
          access: 'anyone', allowDownload: true, expiresAt: null, createdAt: '', items: [], recipients: [],
        },
        emailed: false,
      });
      await openFolder();
      fireEvent(screen.getByTestId('folder-button-Docs'), 'longPress');
      fireEvent.press(screen.getByTestId('file-button-a.txt'));
      fireEvent.press(screen.getByTestId('action-share'));

      fireEvent.press(await screen.findByTestId('access-anyone'));
      fireEvent.press(screen.getByTestId('share-submit'));

      await waitFor(() =>
        expect(create).toHaveBeenCalledWith(
          'dev-1',
          [
            { root: 'root-d', path: 'Docs', name: 'Docs', type: 'dir' },
            { root: 'root-d', path: 'a.txt', name: 'a.txt', type: 'file' },
          ],
          { access: 'anyone', emails: [], allowDownload: true, expiresInDays: null }
        )
      );
      expect(await screen.findByTestId('share-result')).toBeTruthy();
    });

    it('downloads selected files and skips folders', async () => {
      const download = jest.spyOn(fileService, 'download').mockResolvedValue();
      await openFolder();
      fireEvent.press(screen.getByTestId('select-button'));
      fireEvent.press(screen.getByTestId('select-all'));
      fireEvent.press(screen.getByTestId('action-download'));
      await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
      expect(screen.getByText('Downloading 2 files (1 folder skipped)')).toBeTruthy();
    });
  });
});
