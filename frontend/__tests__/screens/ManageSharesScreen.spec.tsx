import React from 'react';
import { Alert } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import ManageSharesScreen from '../../src/screens/ManageSharesScreen';
import { fileService } from '../../src/services/file.service';

/**
 * Manage shared folders — share folders of a PC from the app (disks are registered from Add device).
 * Jest runs as iOS, so confirmations go through Alert.alert.
 */
describe('ManageSharesScreen', () => {
  const navigation = { setOptions: jest.fn(), navigate: jest.fn() };
  const route = { params: { deviceId: 'dev-1', deviceName: 'Office PC' } };

  const shared = [
    { id: 'env-root', name: 'Fixed', path: 'D:\\Fixed', source: 'env' as const, totalBytes: 0, freeBytes: 0 },
    { id: 'ui-root', name: 'Photos', path: 'D:\\Photos', source: 'ui' as const, totalBytes: 100, freeBytes: 40 },
  ];
  const detected = [
    { path: 'C:\\', name: 'C:', kind: 'drive' as const, isSystem: true, shared: false, totalBytes: 500, freeBytes: 100 },
    { path: 'E:\\', name: 'E:', kind: 'drive' as const, isSystem: false, shared: false, totalBytes: 900, freeBytes: 800 },
    { path: 'C:\\Users\\me\\Music', name: 'Music', kind: 'folder' as const, isSystem: false, shared: false, totalBytes: 0, freeBytes: 0 },
    { path: 'D:\\Photos', name: 'Photos', kind: 'folder' as const, isSystem: false, shared: true, totalBytes: 0, freeBytes: 0 },
  ];

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(fileService, 'getSharedFolders').mockResolvedValue({ shared, detected });
  });

  it('shows what is shared and the folders that can be shared (not disks)', async () => {
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    expect(await screen.findByTestId('shared-Photos')).toBeTruthy();
    expect(screen.getByTestId('shared-Fixed')).toBeTruthy();
    expect(screen.getByText('Set in agent settings')).toBeTruthy(); // fixed share can't be removed here
    expect(screen.queryByTestId('unshare-Fixed')).toBeNull();
    expect(screen.getByTestId('detected-Music')).toBeTruthy();
    expect(screen.queryByTestId('detected-E:')).toBeNull(); // disks: Add device → Storage
    expect(screen.queryByTestId('detected-Photos')).toBeNull(); // already shared
  });

  it('shares a detected folder', async () => {
    const add = jest.spyOn(fileService, 'addSharedFolder').mockResolvedValue([
      ...shared,
      { id: 'm-root', name: 'Music', path: 'C:\\Users\\me\\Music', source: 'ui', totalBytes: 0, freeBytes: 0 },
    ]);
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    fireEvent.press(await screen.findByTestId('share-Music'));

    await waitFor(() => expect(add).toHaveBeenCalledWith('dev-1', 'C:\\Users\\me\\Music', 'Music'));
    expect(await screen.findByTestId('shared-Music')).toBeTruthy();
  });

  it('sends disks to Add device', async () => {
    render(<ManageSharesScreen navigation={navigation} route={route} />);
    fireEvent.press(await screen.findByTestId('register-disk-link'));
    expect(navigation.navigate).toHaveBeenCalledWith('AddDevice');
  });

  it('says when a registered disk is not connected', async () => {
    (fileService.getSharedFolders as jest.Mock).mockResolvedValue({
      shared: [{ id: 'r_x', name: 'Backup', path: 'E:\\', source: 'ui', status: 'detached', totalBytes: 0, freeBytes: 0 }],
      detected: [],
    });
    render(<ManageSharesScreen navigation={navigation} route={route} />);
    expect(await screen.findByText('Disk not connected')).toBeTruthy();
  });

  it('stops sharing a folder after confirmation', async () => {
    const remove = jest.spyOn(fileService, 'removeSharedFolder').mockResolvedValue([shared[0]]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    fireEvent.press(await screen.findByTestId('unshare-Photos'));
    const stop = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Stop sharing');
    await stop.onPress();

    await waitFor(() => expect(remove).toHaveBeenCalledWith('dev-1', 'ui-root'));
  });

  it('picks any folder with the folder browser', async () => {
    const add = jest.spyOn(fileService, 'addSharedFolder').mockResolvedValue(shared);
    jest.spyOn(fileService, 'listLocalFolders').mockImplementation(async (_d, path) =>
      path === ''
        ? { path: '', parent: null, folders: [{ name: 'D:', path: 'D:\\' }], truncated: false }
        : { path: 'D:\\', parent: '', folders: [{ name: 'Projects', path: 'D:\\Projects' }], truncated: false }
    );
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    fireEvent.press(await screen.findByTestId('choose-folder-button'));
    fireEvent.press(await screen.findByTestId('picker-folder-D:'));
    expect(await screen.findByTestId('picker-folder-Projects')).toBeTruthy();

    fireEvent.press(screen.getByTestId('folder-picker-choose'));
    await waitFor(() => expect(add).toHaveBeenCalledWith('dev-1', 'D:\\', undefined));
  });

  it('explains when the computer is offline', async () => {
    (fileService.getSharedFolders as jest.Mock).mockRejectedValue({
      response: { status: 503, data: { code: 'DEVICE_OFFLINE' } },
    });
    render(<ManageSharesScreen navigation={navigation} route={route} />);
    expect(await screen.findByText(/This computer is offline/)).toBeTruthy();
    expect(screen.getByTestId('shares-retry')).toBeTruthy();
  });
});
