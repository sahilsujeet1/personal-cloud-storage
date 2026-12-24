/**
 * Back in the file browser (header arrow, Android back, iOS edge swipe) goes up a folder;
 * it leaves the computer only from the drive list. "My devices" is never held back.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { fileService } from '../../src/services/file.service';
import { resetPreferencesForTests } from '../../src/state/preferences';

describe('File browser back navigation', () => {
  let beforeRemove: ((e: any) => void) | undefined;
  const navigation = {
    setOptions: jest.fn(),
    navigate: jest.fn(),
    goBack: jest.fn(),
    addListener: jest.fn((name: string, listener: (e: any) => void) => {
      if (name === 'beforeRemove') beforeRemove = listener;
      return () => (beforeRemove = undefined);
    }),
  };
  const route = { params: { deviceId: 'd1', deviceName: 'Office PC', isPasswordProtected: false } };
  const back = (type = 'GO_BACK') => {
    const event = { data: { action: { type } }, preventDefault: jest.fn() };
    act(() => beforeRemove?.(event));
    return event;
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    resetPreferencesForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([{ id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 }]);
    jest.spyOn(fileService, 'list').mockImplementation(async (_d, _r, path) => ({
      path,
      truncated: false,
      entries: path === '' ? [{ name: 'Photos', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' }] : [],
    }));
  });

  it('goes up one folder at a time, then to the drive list, then leaves', async () => {
    render(<FileBrowserScreen navigation={navigation} route={route} />);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    fireEvent.press(await screen.findByTestId('folder-button-Photos'));
    await waitFor(() => expect(fileService.list).toHaveBeenLastCalledWith('d1', 'r1', 'Photos'));

    expect(back().preventDefault).toHaveBeenCalled(); // Photos → drive top
    await waitFor(() => expect(fileService.list).toHaveBeenLastCalledWith('d1', 'r1', ''));
    expect(back('POP').preventDefault).toHaveBeenCalled(); // iOS swipe: drive top → drive list
    expect(await screen.findByTestId('drive-button-r1')).toBeTruthy();
    expect(back().preventDefault).not.toHaveBeenCalled(); // drive list → leave the computer
  });

  it('never holds back explicit navigation such as "My devices"', async () => {
    render(<FileBrowserScreen navigation={navigation} route={route} />);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    await screen.findByTestId('folder-button-Photos');
    expect(back('NAVIGATE').preventDefault).not.toHaveBeenCalled();
  });
});
