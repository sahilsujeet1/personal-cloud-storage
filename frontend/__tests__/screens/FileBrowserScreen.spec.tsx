import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { fileService } from '../../src/services/file.service';
import { deviceService } from '../../src/services/device.service';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { resetPreferencesForTests } from '../../src/state/preferences';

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
});
