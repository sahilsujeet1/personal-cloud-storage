import React from 'react';
import { Alert } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import ManageSharesScreen from '../../src/screens/ManageSharesScreen';
import { fileService } from '../../src/services/file.service';

/**
 * Manage shared folders — register drives/folders of a PC from the app.
 * Jest runs as iOS, so confirmations go through Alert.alert.
 */
describe('ManageSharesScreen', () => {
  const navigation = { setOptions: jest.fn() };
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

  it('shows what is shared and what can be shared', async () => {
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    expect(await screen.findByTestId('shared-Photos')).toBeTruthy();
    expect(screen.getByTestId('shared-Fixed')).toBeTruthy();
    expect(screen.getByText('Set in agent settings')).toBeTruthy(); // fixed share can't be removed here
    expect(screen.queryByTestId('unshare-Fixed')).toBeNull();
    expect(screen.getByTestId('detected-E:')).toBeTruthy();
    expect(screen.getByTestId('detected-Music')).toBeTruthy();
    expect(screen.queryByTestId('detected-Photos')).toBeNull(); // already shared
  });

  it('shares a detected drive', async () => {
    const add = jest.spyOn(fileService, 'addSharedFolder').mockResolvedValue([
      ...shared,
      { id: 'e-root', name: 'E:', path: 'E:\\', source: 'ui', totalBytes: 900, freeBytes: 800 },
    ]);
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    fireEvent.press(await screen.findByTestId('share-E:'));

    await waitFor(() => expect(add).toHaveBeenCalledWith('dev-1', 'E:\\', 'E:'));
    expect(await screen.findByTestId('shared-E:')).toBeTruthy();
    expect(screen.queryByTestId('detected-E:')).toBeNull();
  });

  it('asks before sharing the system drive', async () => {
    const add = jest.spyOn(fileService, 'addSharedFolder').mockResolvedValue(shared);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<ManageSharesScreen navigation={navigation} route={route} />);

    fireEvent.press(await screen.findByTestId('share-C:'));
    expect(alert).toHaveBeenCalledWith('Share the system drive C:?', expect.any(String), expect.any(Array));
    expect(add).not.toHaveBeenCalled();

    const confirm = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Share anyway');
    confirm.onPress();
    await waitFor(() => expect(add).toHaveBeenCalledWith('dev-1', 'C:\\', 'C:'));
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
