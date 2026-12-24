/**
 * File browser search: debounced, recursive below the open folder, results open folders and files.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { fileService } from '../../src/services/file.service';
import { resetPreferencesForTests } from '../../src/state/preferences';

describe('File browser search', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  const route = { params: { deviceId: 'd1', deviceName: 'Office PC', isPasswordProtected: false } };
  const drive = { id: 'r1', name: 'Data', totalBytes: 1e12, freeBytes: 4e11 };

  beforeEach(() => {
    jest.restoreAllMocks();
    navigation.navigate.mockReset();
    resetPreferencesForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([drive]);
    jest.spyOn(fileService, 'list').mockResolvedValue({ path: '', truncated: false, entries: [] });
  });

  /** Opens the drive and picks where to search (the default is the open folder). */
  async function openDrive(scope: 'folder' | 'below' | 'drive' = 'below') {
    render(<FileBrowserScreen navigation={navigation} route={route} />);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    const input = await screen.findByTestId('search-input');
    if (scope !== 'folder') {
      fireEvent.press(screen.getByTestId('search-scope-button'));
      fireEvent.press(screen.getByTestId(`search-scope-${scope}`));
    }
    return input;
  }

  it('searches the open folder by default (no request)', async () => {
    const search = jest.spyOn(fileService, 'search');
    const input = await openDrive('folder');
    fireEvent.changeText(input, 'zz');
    expect(await screen.findByText(/0 results for “zz” in Data/)).toBeTruthy();
    expect(screen.getByText('This folder')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 500));
    expect(search).not.toHaveBeenCalled();
  });

  it('searches as you type (debounced, one request) and shows where each result is', async () => {
    const search = jest.spyOn(fileService, 'search').mockResolvedValue({
      truncated: false,
      results: [
        { name: 'Holiday', type: 'dir', size: 0, modifiedAt: '', path: 'Photos/Holiday' },
        { name: 'beach.jpg', type: 'file', size: 2048, modifiedAt: '', path: 'Photos/Holiday/beach.jpg' },
      ],
    });
    const input = await openDrive();
    fireEvent.changeText(input, 'h');
    fireEvent.changeText(input, 'ho');
    fireEvent.changeText(input, 'holi');

    expect(await screen.findByText(/2 results for “holi” in Data/)).toBeTruthy();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('d1', 'r1', '', 'holi', expect.anything());
    expect(screen.getByText('Data › Photos › Holiday · 2.0 KB')).toBeTruthy();
  });

  it('opens a folder result in place and a file result in the viewer', async () => {
    jest.spyOn(fileService, 'search').mockResolvedValue({
      truncated: false,
      results: [
        { name: 'Holiday', type: 'dir', size: 0, modifiedAt: '', path: 'Photos/Holiday' },
        { name: 'beach.jpg', type: 'file', size: 2048, modifiedAt: '', path: 'Photos/Holiday/beach.jpg' },
      ],
    });
    const input = await openDrive();
    fireEvent.changeText(input, 'beach');
    fireEvent.press(await screen.findByTestId('search-hit-Photos/Holiday/beach.jpg'));
    expect(navigation.navigate).toHaveBeenCalledWith('FileViewer', {
      deviceId: 'd1', root: 'r1', folder: 'Photos/Holiday', files: [{ name: 'beach.jpg', size: 2048 }], index: 0,
    });

    fireEvent.press(screen.getByTestId('search-hit-Photos/Holiday'));
    await waitFor(() => expect(fileService.list).toHaveBeenCalledWith('d1', 'r1', 'Photos/Holiday'));
    await waitFor(() => expect(screen.getByTestId('search-input').props.value).toBe('')); // a new folder clears the search
  });

  it('cancels an older search when the text changes, and clears', async () => {
    const signals: AbortSignal[] = [];
    jest.spyOn(fileService, 'search').mockImplementation(async (_d, _r, _p, _q, signal) => {
      signals.push(signal!);
      return { truncated: false, results: [] };
    });
    const input = await openDrive();
    fireEvent.changeText(input, 'abc');
    await waitFor(() => expect(signals).toHaveLength(1));
    fireEvent.changeText(input, 'abcd');
    expect(signals[0].aborted).toBe(true);
    expect(await screen.findByText('Nothing found')).toBeTruthy();
    fireEvent.press(screen.getByTestId('search-clear'));
    expect(screen.queryByTestId('search-results')).toBeNull();
  });

  it('"This folder" filters what is listed, with no request', async () => {
    (fileService.list as jest.Mock).mockResolvedValue({
      path: '',
      truncated: false,
      entries: [
        { name: 'Desktop', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' },
        { name: 'desk notes.txt', type: 'file', size: 10, modifiedAt: '2026-01-01T00:00:00Z' },
        { name: 'Music', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' },
      ],
    });
    const search = jest.spyOn(fileService, 'search');
    const input = await openDrive('below');
    fireEvent.press(screen.getByTestId('search-scope-button'));
    expect(screen.getByTestId('search-scope-menu')).toBeTruthy();
    fireEvent.press(screen.getByTestId('search-scope-folder'));

    fireEvent.changeText(input, 'd');
    expect(await screen.findByText(/2 results for “d” in Data/)).toBeTruthy();
    expect(screen.getByTestId('search-hit-Desktop')).toBeTruthy();
    expect(screen.queryByTestId('search-hit-Music')).toBeNull();
    await new Promise((r) => setTimeout(r, 500));
    expect(search).not.toHaveBeenCalled();
  });

  it('"Entire drive" searches from the top of the drive', async () => {
    const search = jest.spyOn(fileService, 'search').mockResolvedValue({ truncated: false, results: [] });
    (fileService.list as jest.Mock).mockResolvedValue({
      path: '',
      truncated: false,
      entries: [{ name: 'Photos', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' }],
    });
    await openDrive();
    fireEvent.press(await screen.findByTestId('folder-button-Photos'));
    await waitFor(() => expect(fileService.list).toHaveBeenCalledWith('d1', 'r1', 'Photos'));
    fireEvent.press(screen.getByTestId('search-scope-button'));
    fireEvent.press(screen.getByTestId('search-scope-drive'));
    fireEvent.changeText(screen.getByTestId('search-input'), 'beach');
    await waitFor(() => expect(search).toHaveBeenCalledWith('d1', 'r1', '', 'beach', expect.anything()));
    expect(await screen.findByText(/results for “beach” in Data/)).toBeTruthy();
  });
});
