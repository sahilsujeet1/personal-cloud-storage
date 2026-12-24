import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import DeviceListScreen from '../../src/screens/DeviceListScreen';
import { deviceService, Device } from '../../src/services/device.service';

/**
 * SPEC 8.2: DeviceListScreen
 */
describe('DeviceListScreen', () => {
  const navigate = jest.fn();

  const devices: Device[] = [
    { id: 'd1', name: 'Office PC', type: 'WINDOWS', status: 'online', isPasswordProtected: false, lastSeenAt: new Date().toISOString() },
    { id: 'd2', name: 'Old Mac', type: 'MACOS', status: 'offline', isPasswordProtected: true },
  ];

  beforeEach(() => {
    jest.restoreAllMocks();
    navigate.mockReset();
    (useNavigation as jest.Mock).mockReturnValue({ navigate, setOptions: jest.fn() });
  });

  it('shows a loading indicator, then the devices', async () => {
    jest.spyOn(deviceService, 'getDevices').mockResolvedValue(devices);

    render(<DeviceListScreen />);
    expect(screen.getByTestId('devices-loading-indicator')).toBeTruthy();

    expect(await screen.findByText('Office PC')).toBeTruthy();
    expect(screen.getByText('Online')).toBeTruthy();
    expect(screen.getByText('Offline')).toBeTruthy();
    expect(screen.getByText(/Never connected/)).toBeTruthy();
  });

  it('opens the file browser with the device details', async () => {
    jest.spyOn(deviceService, 'getDevices').mockResolvedValue(devices);

    render(<DeviceListScreen />);
    fireEvent.press(await screen.findByTestId('device-button-d2'));

    expect(navigate).toHaveBeenCalledWith('FileBrowser', {
      deviceId: 'd2',
      deviceName: 'Old Mac',
      isPasswordProtected: true,
    });
  });

  it('shows the empty state with a way to add a device', async () => {
    jest.spyOn(deviceService, 'getDevices').mockResolvedValue([]);

    render(<DeviceListScreen />);
    fireEvent.press(await screen.findByText('Add Device'));

    expect(navigate).toHaveBeenCalledWith('AddDevice');
  });

  it('shows an error and retries', async () => {
    const getDevices = jest
      .spyOn(deviceService, 'getDevices')
      .mockRejectedValueOnce({ code: 'ERR_NETWORK' })
      .mockResolvedValueOnce(devices);

    render(<DeviceListScreen />);
    expect(await screen.findByText('Cannot reach the server')).toBeTruthy();

    fireEvent.press(screen.getByTestId('retry-button'));
    expect(await screen.findByText('Office PC')).toBeTruthy();
    await waitFor(() => expect(getDevices).toHaveBeenCalledTimes(2));
  });
});
