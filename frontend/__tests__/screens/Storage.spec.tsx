/**
 * Storage devices in the app: My Devices storage section and "new disk" notice,
 * Add device → Storage (register a disk with an optional password), and
 * password-protected storages in the file browser.
 */

import React from 'react';
import { Alert } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceListScreen from '../../src/screens/DeviceListScreen';
import AddDeviceScreen from '../../src/screens/AddDeviceScreen';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { deviceService, Device } from '../../src/services/device.service';
import { AvailableVolume, Storage, StorageOverview, storageService } from '../../src/services/storage.service';
import { fileService } from '../../src/services/file.service';
import { resetStorageOverviewForTests } from '../../src/state/storageOverview';
import { resetPreferencesForTests } from '../../src/state/preferences';

const devices: Device[] = [
  { id: 'd1', name: 'Office PC', type: 'WINDOWS', status: 'online', isPasswordProtected: false, lastSeenAt: new Date().toISOString() },
];

const backup: Storage = {
  id: 's1',
  deviceId: 'd1',
  deviceName: 'Office PC',
  deviceOnline: true,
  deviceLocked: false,
  rootId: 'r_backup',
  name: 'Backup',
  kind: 'volume',
  source: 'ui',
  removable: true,
  status: 'available',
  isPasswordProtected: true,
  path: 'E:\\',
  totalBytes: 2e12,
  freeBytes: 1e12,
};

const media: Storage = { ...backup, id: null, rootId: 'env-media', name: 'Media', kind: 'folder', source: 'env', removable: false, isPasswordProtected: false };

const usb: AvailableVolume = {
  deviceId: 'd1',
  deviceName: 'Office PC',
  key: 'win:ABCD1234',
  name: 'USB Stick (F:)',
  path: 'F:\\',
  totalBytes: 64e9,
  freeBytes: 30e9,
  removable: true,
  isSystem: false,
  registrable: true,
};

const system: AvailableVolume = { ...usb, key: 'win:1C2CDF47', name: 'Windows-SSD (C:)', path: 'C:\\', removable: false, isSystem: true };

function mockOverview(overview: Partial<StorageOverview>) {
  return jest.spyOn(storageService, 'overview').mockResolvedValue({ storages: [], available: [], outdatedDevices: [], ...overview });
}

const lockedError = (storageId: string, storageName: string) => ({
  response: { status: 403, data: { code: 'STORAGE_LOCKED', storageId, storageName, error: `${storageName} is locked.` } },
});

beforeEach(() => {
  jest.restoreAllMocks();
  resetStorageOverviewForTests();
  resetPreferencesForTests();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  jest.spyOn(deviceService, 'getDevices').mockResolvedValue(devices);
});

describe('My Devices: storage', () => {
  const navigate = jest.fn();
  beforeEach(() => {
    navigate.mockReset();
    (useNavigation as jest.Mock).mockReturnValue({ navigate, setOptions: jest.fn() });
  });

  it('lists disks and folders shared by the computers', async () => {
    mockOverview({ storages: [backup, media, { ...backup, id: 's2', rootId: 'r_old', name: 'Old disk', status: 'detached' }] });
    render(<DeviceListScreen />);

    expect(await screen.findByTestId('storage-card-r_backup')).toBeTruthy();
    expect(screen.getByText('Backup')).toBeTruthy();
    expect(screen.getByText(/set in agent settings/)).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
  });

  it('shows a shared folder’s own size, and a disk’s capacity', async () => {
    mockOverview({ storages: [backup, { ...media, usedBytes: 5 * 1024 ** 3, usedComplete: true }] });
    render(<DeviceListScreen />);
    expect((await screen.findByTestId('storage-size-env-media')).props.children).toMatch(/^5\.0 GB · .* free on disk$/);
    expect(screen.getByTestId('storage-size-r_backup').props.children).toMatch(/free of/);
  });

  it('opens a storage straight into its drive', async () => {
    mockOverview({ storages: [backup] });
    render(<DeviceListScreen />);
    fireEvent.press(await screen.findByTestId('storage-card-r_backup'));
    expect(navigate).toHaveBeenCalledWith('FileBrowser', expect.objectContaining({ deviceId: 'd1', initialRootId: 'r_backup' }));
  });

  it('announces a newly attached disk and opens Add device with it', async () => {
    mockOverview({ available: [usb, system] });
    render(<DeviceListScreen />);

    expect(await screen.findByTestId('new-storage-banner')).toBeTruthy();
    expect(screen.getByText('New disk detected')).toBeTruthy(); // system drive is not announced
    fireEvent.press(screen.getByTestId('register-new-storage'));
    expect(navigate).toHaveBeenCalledWith('AddDevice', { deviceId: 'd1', volumeKey: 'win:ABCD1234' });
  });

  it('remembers a dismissed notice', async () => {
    mockOverview({ available: [usb] });
    render(<DeviceListScreen />);
    fireEvent.press(await screen.findByTestId('dismiss-new-storage'));
    expect(screen.queryByTestId('new-storage-banner')).toBeNull();
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.dismissedVolumes', JSON.stringify(['d1:win:ABCD1234'])));
  });

  it('tags the computer running the server', async () => {
    (deviceService.getDevices as jest.Mock).mockResolvedValue([{ ...devices[0], id: 'h1', name: 'PC (this server)', isHost: true }]);
    mockOverview({});
    render(<DeviceListScreen />);
    expect(await screen.findByTestId('device-host-h1')).toBeTruthy();
  });

  it('reloads the computers when the server computer comes online (no page refresh needed)', async () => {
    mockOverview({ host: { deviceId: 'h1', name: 'PC (this server)', online: true } });
    render(<DeviceListScreen />);
    await waitFor(() => expect((deviceService.getDevices as jest.Mock).mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('asks to restart an out-of-date agent', async () => {
    mockOverview({ outdatedDevices: [{ id: 'd1', name: 'Office PC' }] });
    render(<DeviceListScreen />);
    expect(await screen.findByTestId('outdated-agent-banner')).toBeTruthy();
  });

  it('renames a SHARE_PATHS folder (creating its record first)', async () => {
    mockOverview({ storages: [media] });
    const rename = jest.spyOn(storageService, 'rename').mockResolvedValue();
    render(<DeviceListScreen />);

    fireEvent.press(await screen.findByTestId('storage-menu-env-media'));
    expect(screen.queryByTestId('storage-action-stop-sharing')).toBeNull(); // fixed in agent settings
    fireEvent.press(screen.getByTestId('storage-action-rename'));
    fireEvent.changeText(screen.getByTestId('text-prompt-input'), 'Movies');
    fireEvent.press(screen.getByText('Rename'));
    await waitFor(() => expect(rename).toHaveBeenCalledWith(media, 'Movies'));
  });

  it('asks for the storage password before removing a protected disk, then retries', async () => {
    mockOverview({ storages: [backup] });
    const remove = jest.spyOn(storageService, 'remove').mockRejectedValueOnce(lockedError('s1', 'Backup')).mockResolvedValueOnce();
    const unlock = jest.spyOn(storageService, 'unlock').mockResolvedValue();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<DeviceListScreen />);

    fireEvent.press(await screen.findByTestId('storage-menu-r_backup'));
    fireEvent.press(screen.getByTestId('storage-action-stop-sharing'));
    const stop = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Stop sharing');
    await stop.onPress();

    fireEvent.changeText(await screen.findByTestId('password-input'), 'secret');
    fireEvent.press(screen.getByTestId('password-verify-button'));
    await waitFor(() => expect(unlock).toHaveBeenCalledWith('s1', 'd1', 'secret'));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(2));
  });

  it('sets a password and offers to stop links shared before', async () => {
    mockOverview({ storages: [{ ...backup, isPasswordProtected: false }] });
    const setPassword = jest.spyOn(storageService, 'setPassword').mockResolvedValue([{ id: 'sh1', title: 'Holiday', access: 'anyone' }]);
    render(<DeviceListScreen />);

    fireEvent.press(await screen.findByTestId('storage-menu-r_backup'));
    fireEvent.press(screen.getByTestId('storage-action-password'));
    fireEvent.changeText(screen.getByTestId('storage-new-password'), 'abcd1');
    fireEvent.changeText(screen.getByTestId('storage-confirm-password'), 'abcd2');
    fireEvent.press(screen.getByTestId('storage-password-save'));
    expect(await screen.findByText('The passwords don’t match')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('storage-confirm-password'), 'abcd1');
    fireEvent.press(screen.getByTestId('storage-password-save'));
    await waitFor(() => expect(setPassword).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }), 'abcd1', undefined));
    expect(await screen.findByText(/Holiday/)).toBeTruthy();
    expect(screen.getByTestId('revoke-affected')).toBeTruthy();
  });
});

describe('Add device: storage', () => {
  const goBack = jest.fn();
  beforeEach(() => {
    goBack.mockReset();
    (useNavigation as jest.Mock).mockReturnValue({ goBack });
    (useRoute as jest.Mock).mockReturnValue({ params: {} });
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('lists attached disks live, hiding system drives unless asked', async () => {
    mockOverview({ available: [usb, system, { ...usb, key: 'dev:x', name: 'Odd disk', registrable: false, reason: 'No serial number' }] });
    render(<AddDeviceScreen />);

    expect(await screen.findByTestId('volume-win:ABCD1234')).toBeTruthy();
    expect(screen.getByText('No serial number')).toBeTruthy();
    expect(screen.queryByTestId('volume-win:1C2CDF47')).toBeNull();
    fireEvent(screen.getByTestId('show-system-drives'), 'valueChange', true);
    expect(screen.getByTestId('volume-win:1C2CDF47')).toBeTruthy();
  });

  it('registers a disk with a name and password', async () => {
    mockOverview({ available: [usb] });
    const register = jest.spyOn(storageService, 'register').mockResolvedValue({ ...backup, name: 'Photos stick' });
    render(<AddDeviceScreen />);

    fireEvent.press(await screen.findByTestId('volume-win:ABCD1234'));
    fireEvent.changeText(screen.getByTestId('storage-name-input'), 'Photos stick');
    fireEvent.changeText(screen.getByTestId('storage-password-input'), 'pass1');
    fireEvent.changeText(screen.getByTestId('storage-confirm-input'), 'pass1');
    fireEvent.press(screen.getByTestId('register-storage-button'));

    await waitFor(() => expect(register).toHaveBeenCalledWith(usb, { name: 'Photos stick', password: 'pass1', confirmSystem: false }));
    await waitFor(() => expect(goBack).toHaveBeenCalled());
  });

  it('preselects the disk from the "new disk" notice', async () => {
    (useRoute as jest.Mock).mockReturnValue({ params: { deviceId: 'd1', volumeKey: 'win:ABCD1234' } });
    mockOverview({ available: [usb] });
    render(<AddDeviceScreen />);
    expect(await screen.findByTestId('register-form')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('storage-name-input').props.value).toBe('USB Stick (F:)'));
  });

  it('needs confirmation to share a system drive', async () => {
    mockOverview({ available: [system] });
    const register = jest.spyOn(storageService, 'register').mockResolvedValue(backup);
    render(<AddDeviceScreen />);

    fireEvent(await screen.findByTestId('show-system-drives'), 'valueChange', true);
    fireEvent.press(screen.getByTestId('volume-win:1C2CDF47'));
    fireEvent.press(screen.getByTestId('register-storage-button'));
    expect(await screen.findByTestId('register-error')).toBeTruthy();
    expect(register).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('confirm-system-drive'));
    fireEvent.press(screen.getByTestId('register-storage-button'));
    await waitFor(() => expect(register).toHaveBeenCalledWith(system, expect.objectContaining({ confirmSystem: true })));
  });

  it("lists this server's own disks with no computer set up", async () => {
    (deviceService.getDevices as jest.Mock).mockResolvedValue([]);
    const host = { deviceId: 'h1', name: 'SAHIL-PC (this server)', online: true };
    mockOverview({ host, available: [{ ...usb, deviceId: 'h1', deviceName: host.name }] });
    render(<AddDeviceScreen />);

    expect(await screen.findByTestId('volume-win:ABCD1234')).toBeTruthy();
    expect(screen.getByText(/on this server/)).toBeTruthy();
    expect(screen.queryByTestId('no-computers')).toBeNull();
  });

  it('offers to add the server computer back after it was removed', async () => {
    const overview = mockOverview({ hostRemoved: { name: 'SAHIL-PC (this server)' } });
    const add = jest.spyOn(storageService, 'addServerComputer').mockResolvedValue({ deviceId: 'h2', name: 'SAHIL-PC (this server)' });
    render(<AddDeviceScreen />);

    expect(await screen.findByTestId('server-computer-removed')).toBeTruthy();
    expect(screen.getByText('SAHIL-PC (this server)')).toBeTruthy();
    expect(screen.queryByTestId('no-computers')).toBeNull();
    overview.mockResolvedValue({ storages: [], available: [], outdatedDevices: [], host: { deviceId: 'h2', name: 'SAHIL-PC (this server)', online: false }, hostRemoved: null });
    fireEvent.press(screen.getByTestId('add-server-computer'));
    await waitFor(() => expect(add).toHaveBeenCalled());
    expect(await screen.findByTestId('host-starting')).toBeTruthy();
  });

  it("shows that the server's disk detection is starting", async () => {
    mockOverview({ host: { deviceId: 'h1', name: 'PC (this server)', online: false } });
    render(<AddDeviceScreen />);
    expect(await screen.findByTestId('host-starting')).toBeTruthy();
  });

  it('says when nothing new is attached', async () => {
    mockOverview({ available: [] });
    render(<AddDeviceScreen />);
    expect(await screen.findByTestId('no-new-disks')).toBeTruthy();
  });
});

describe('File browser: protected storage', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  const route = (params: object = {}) => ({ params: { deviceId: 'd1', deviceName: 'Office PC', isPasswordProtected: false, ...params } });
  const disk = { id: 'r_backup', name: 'Backup', totalBytes: 2e12, freeBytes: 1e12, kind: 'volume' as const, locked: true, lockedBy: { id: 's1', name: 'Backup' } };

  it('shows the lock, asks for the storage password, then opens the drive', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([disk]);
    const list = jest
      .spyOn(fileService, 'list')
      .mockRejectedValueOnce(lockedError('s1', 'Backup'))
      .mockResolvedValueOnce({ path: '', truncated: false, entries: [{ name: 'photo.jpg', type: 'file', size: 10, modifiedAt: '2026-01-01T00:00:00Z' }] });
    const unlock = jest.spyOn(storageService, 'unlock').mockResolvedValue();
    render(<FileBrowserScreen navigation={navigation} route={route()} />);

    expect(await screen.findByTestId('drive-locked-r_backup')).toBeTruthy();
    fireEvent.press(screen.getByTestId('drive-button-r_backup'));
    fireEvent.changeText(await screen.findByTestId('password-input'), 'secret');
    fireEvent.press(screen.getByTestId('password-verify-button'));

    await waitFor(() => expect(unlock).toHaveBeenCalledWith('s1', 'd1', 'secret'));
    expect(await screen.findByText('photo.jpg')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('opens the storage it was launched for', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([{ ...disk, locked: false }]);
    const list = jest.spyOn(fileService, 'list').mockResolvedValue({ path: '', truncated: false, entries: [] });
    render(<FileBrowserScreen navigation={navigation} route={route({ initialRootId: 'r_backup' })} />);
    await waitFor(() => expect(list).toHaveBeenCalledWith('d1', 'r_backup', ''));
  });

  it('explains that a registered disk is not connected', async () => {
    jest.spyOn(fileService, 'getDrives').mockResolvedValue([{ ...disk, locked: false, status: 'detached' as const }]);
    const list = jest.spyOn(fileService, 'list');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<FileBrowserScreen navigation={navigation} route={route()} />);

    expect(await screen.findByText('Not connected')).toBeTruthy();
    fireEvent.press(screen.getByTestId('drive-button-r_backup'));
    expect(alert).toHaveBeenCalledWith('Disk not connected', expect.any(String));
    expect(list).not.toHaveBeenCalled();
  });
});
