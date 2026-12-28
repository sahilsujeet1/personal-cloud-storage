/**
 * When the server can't be reached, the error page also offers to change the
 * server address (the same card as on the sign-in screen).
 */

import { screen, fireEvent, waitFor, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useNavigation } from '@react-navigation/native';
import DeviceListScreen from '../../src/screens/DeviceListScreen';
import { deviceService } from '../../src/services/device.service';
import { storageService } from '../../src/services/storage.service';
import { fileService } from '../../src/services/file.service';
import { resetServerUrlForTests } from '../../src/services/api';
import { resetStorageOverviewForTests } from '../../src/state/storageOverview';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { renderBrowser } from '../../test-utils/browserStack';

const unreachable = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

beforeEach(() => {
  jest.restoreAllMocks();
  resetServerUrlForTests();
  resetStorageOverviewForTests();
  resetPreferencesForTests();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), setOptions: jest.fn() });
  jest.spyOn(storageService, 'overview').mockResolvedValue({ storages: [], available: [], outdatedDevices: [] });
});

/** Opens the server card's address field (summary → Change when an address is known). */
const enterServer = (address: string) => {
  const change = screen.queryByTestId('server-change');
  if (change) fireEvent.press(change);
  fireEvent.changeText(screen.getByTestId('server-input'), address);
  fireEvent.press(screen.getByTestId('server-connect'));
};

it('My Devices: lets the user change the server address, then loads again', async () => {
  const getDevices = jest.spyOn(deviceService, 'getDevices').mockRejectedValueOnce(unreachable).mockResolvedValue([]);
  jest.spyOn(axios, 'get').mockResolvedValue({ status: 200, data: { status: 'ok', serverId: 's' } });
  render(<DeviceListScreen />);

  expect(await screen.findByText('Failed to load devices')).toBeTruthy();
  expect(screen.getByTestId('retry-button')).toBeTruthy();
  enterServer('192.168.1.30:3001');

  await waitFor(() => expect(getDevices).toHaveBeenCalledTimes(2));
  expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.serverUrl', 'http://192.168.1.30:3001/api');
});

describe('file browser', () => {
  const params = { deviceId: 'd1', deviceName: 'PC', isPasswordProtected: false, initialDrive: { id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 }, initialPath: [] };

  it('offers to change the server when it does not answer', async () => {
    jest.spyOn(fileService, 'list').mockRejectedValue(unreachable);
    renderBrowser(params);
    expect(await screen.findByTestId('retry-button')).toBeTruthy();
    expect(screen.queryByTestId('server-settings') || screen.queryByTestId('server-summary')).toBeTruthy();
  });

  it('does not offer it when only the computer is offline', async () => {
    jest.spyOn(fileService, 'list').mockRejectedValue({ response: { status: 503, data: { code: 'DEVICE_OFFLINE' } } });
    renderBrowser(params);
    expect(await screen.findByText('Computer offline')).toBeTruthy();
    expect(screen.queryByTestId('server-settings')).toBeNull();
    expect(screen.queryByTestId('server-summary')).toBeNull();
  });
});
