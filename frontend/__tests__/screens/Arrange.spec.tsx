/**
 * File browser: sort, group and filter (Explorer-style).
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { fileService } from '../../src/services/file.service';
import { resetPreferencesForTests } from '../../src/state/preferences';

describe('File browser: sort, group & filter', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  const route = { params: { deviceId: 'd1', deviceName: 'Office PC', isPasswordProtected: false } };
  const recent = new Date().toISOString();
  const old = '2020-01-01T00:00:00Z';
  const entries = [
    { name: 'Docs', type: 'dir' as const, size: 0, modifiedAt: old },
    { name: 'big.mp4', type: 'file' as const, size: 50 * 1024 * 1024, modifiedAt: old },
    { name: 'a.jpg', type: 'file' as const, size: 2048, modifiedAt: recent },
    { name: 'notes.txt', type: 'file' as const, size: 10, modifiedAt: recent },
  ];

  beforeEach(() => {
    jest.restoreAllMocks();
    navigation.navigate.mockReset();
    resetPreferencesForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([{ id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 }]);
    jest.spyOn(fileService, 'list').mockImplementation(async (_d, _r, path) => ({ path, truncated: false, entries: path === '' ? entries : [] }));
  });

  async function openDrive() {
    render(<FileBrowserScreen navigation={navigation} route={route} />);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    await screen.findByTestId('file-button-a.jpg');
  }
  const shownNames = () =>
    screen.getAllByTestId(/^(file|folder)-button-/).map((n) => String(n.props.testID).replace(/^(file|folder)-button-/, ''));

  it('sorts by any column, folders first, and the viewer follows that order', async () => {
    await openDrive();
    expect(shownNames()).toEqual(['Docs', 'a.jpg', 'big.mp4', 'notes.txt']);
    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('sort-size'));
    fireEvent.press(screen.getByTestId('sort-desc'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    expect(shownNames()).toEqual(['Docs', 'big.mp4', 'a.jpg', 'notes.txt']);
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.sortOrder', JSON.stringify({ field: 'size', direction: 'desc' })));

    fireEvent.press(screen.getByTestId('file-button-a.jpg'));
    expect(navigation.navigate).toHaveBeenCalledWith('FileViewer', expect.objectContaining({
      files: [expect.objectContaining({ name: 'big.mp4' }), expect.objectContaining({ name: 'a.jpg' }), expect.objectContaining({ name: 'notes.txt' })],
      index: 1,
    }));
  });

  it('groups by type and by date with headers (list and grid layouts)', async () => {
    await openDrive();
    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('group-type'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    for (const title of ['Folders', 'Images', 'Videos', 'Documents']) expect(screen.getByTestId(`group-header-${title}`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('layout-icons'));
    expect(await screen.findByTestId('group-header-Images')).toBeTruthy();
    expect(screen.getByTestId('file-tile-a.jpg')).toBeTruthy();

    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('group-modified'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    expect(screen.getByTestId('group-header-Today')).toBeTruthy();
    expect(screen.getByTestId('group-header-A long time ago')).toBeTruthy();
  });

  it('filters by type, date and size; shows what is hidden and clears', async () => {
    await openDrive();
    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('filter-type-image'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    expect(shownNames()).toEqual(['a.jpg']);
    expect(screen.getByText('1 of 4 items')).toBeTruthy();
    expect(within(screen.getByTestId('filter-bar')).getByText(/Filtered: Images/)).toBeTruthy();

    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('filter-size-gigantic'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    expect(screen.getByText('No items match the filters')).toBeTruthy();
    fireEvent.press(screen.getByTestId('empty-clear-filters'));
    expect(shownNames()).toHaveLength(4);

    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('filter-date-week'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    expect(shownNames()).toEqual(['a.jpg', 'notes.txt']);
    fireEvent.press(screen.getByTestId('filter-bar-clear'));
    expect(shownNames()).toHaveLength(4);
  });

  it('forgets filters when another folder is opened (sort is kept)', async () => {
    await openDrive();
    fireEvent.press(screen.getByTestId('arrange-button'));
    fireEvent.press(screen.getByTestId('filter-type-folder'));
    fireEvent.press(screen.getByTestId('arrange-close'));
    fireEvent.press(screen.getByTestId('folder-button-Docs'));
    await waitFor(() => expect(fileService.list).toHaveBeenCalledWith('d1', 'r1', 'Docs'));
    await waitFor(() => expect(screen.queryByTestId('filter-bar')).toBeNull());
  });
});
