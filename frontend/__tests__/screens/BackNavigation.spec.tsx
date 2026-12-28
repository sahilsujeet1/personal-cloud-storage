/**
 * Every folder is its own stack screen, so back (header arrow, Android back button
 * or gesture, iOS edge swipe) simply returns to the parent folder's screen; the
 * drive list is the computer's first screen. Breadcrumbs go back to the folder's
 * screen when it is in the stack.
 */

import { screen, fireEvent, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fileService } from '../../src/services/file.service';
import { deviceService } from '../../src/services/device.service';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { renderBrowser } from '../../test-utils/browserStack';

describe('File browser: folders are stack screens', () => {
  const params = { deviceId: 'd1', deviceName: 'Office PC', isPasswordProtected: false };
  const data = { id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 };

  beforeEach(() => {
    jest.restoreAllMocks();
    resetPreferencesForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([data]);
    jest.spyOn(fileService, 'list').mockImplementation(async (_d, _r, path) => ({
      path,
      truncated: false,
      entries:
        path === ''
          ? [{ name: 'Photos', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' }]
          : path === 'Photos'
            ? [{ name: '2026', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' }]
            : [],
    }));
  });

  it('opens each drive and folder as a new screen, and back returns to the parent', async () => {
    const view = renderBrowser(params);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    expect(view.navigation.push).toHaveBeenLastCalledWith('FileBrowser', expect.objectContaining({ deviceId: 'd1', initialDrive: data, initialPath: [] }));

    fireEvent.press(await screen.findByTestId('folder-button-Photos'));
    expect(view.top()).toEqual(expect.objectContaining({ initialDrive: data, initialPath: ['Photos'] }));
    expect(await screen.findByTestId('folder-button-2026')).toBeTruthy();
    expect(view.depth()).toBe(3);

    view.navigation.goBack(); // what the stack does for back / swipe
    expect(await screen.findByTestId('folder-button-Photos')).toBeTruthy();
    view.navigation.goBack();
    expect(await screen.findByTestId('drive-button-r1')).toBeTruthy();
  });

  it('lists a pushed folder without loading the drive list again', async () => {
    renderBrowser({ ...params, initialDrive: data, initialPath: ['Photos'] });
    expect(await screen.findByTestId('folder-button-2026')).toBeTruthy();
    expect(fileService.list).toHaveBeenCalledWith('d1', 'r1', 'Photos');
    expect(fileService.getDrives).not.toHaveBeenCalled();
  });

  it('breadcrumbs go back to the screen already showing that folder', async () => {
    const view = renderBrowser(params);
    fireEvent.press(await screen.findByTestId('drive-button-r1'));
    fireEvent.press(await screen.findByTestId('folder-button-Photos'));
    fireEvent.press(await screen.findByTestId('folder-button-2026'));
    await screen.findByTestId('breadcrumb-1'); // the 2026 screen is showing
    expect(view.depth()).toBe(4);

    fireEvent.press(await screen.findByTestId('breadcrumb--1')); // drive top
    expect(view.navigation.pop).toHaveBeenLastCalledWith(2);
    expect(await screen.findByTestId('folder-button-Photos')).toBeTruthy();
    expect(view.depth()).toBe(2);
  });

  it('opens an ancestor that is not in the stack as a new screen', async () => {
    const view = renderBrowser({ ...params, initialDrive: data, initialPath: ['Photos', '2026'] });
    await waitFor(() => expect(fileService.list).toHaveBeenCalledWith('d1', 'r1', 'Photos/2026'));
    fireEvent.press(await screen.findByTestId('breadcrumb-0')); // Photos
    expect(view.navigation.pop).not.toHaveBeenCalled();
    expect(view.top()).toEqual(expect.objectContaining({ initialPath: ['Photos'] }));
  });

  it("doesn't ask for the computer password again in folders opened after unlocking", async () => {
    jest.spyOn(deviceService, 'isUnlocked').mockReturnValue(true);
    renderBrowser({ ...params, isPasswordProtected: true, initialDrive: data, initialPath: [] });
    expect(await screen.findByTestId('folder-button-Photos')).toBeTruthy();
    expect(screen.queryByTestId('password-input')).toBeNull();
  });
});
