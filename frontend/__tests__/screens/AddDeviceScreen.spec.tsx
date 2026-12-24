import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import AddDeviceScreen from '../../src/screens/AddDeviceScreen';
import { deviceService } from '../../src/services/device.service';
import { storageService } from '../../src/services/storage.service';
import { resetStorageOverviewForTests } from '../../src/state/storageOverview';

/** Pairing a new computer (the "New computer" tab). Disks: see Storage.spec.tsx. */
describe('AddDeviceScreen', () => {
  const goBack = jest.fn();

  beforeEach(() => {
    jest.restoreAllMocks();
    goBack.mockReset();
    (useNavigation as jest.Mock).mockReturnValue({ goBack });
    resetStorageOverviewForTests();
    jest.spyOn(storageService, 'overview').mockResolvedValue({ storages: [], available: [], outdatedDevices: [] });
    jest.spyOn(deviceService, 'getDevices').mockResolvedValue([]);
  });

  const renderPairing = () => {
    render(<AddDeviceScreen />);
    fireEvent.press(screen.getByTestId('add-tab-computer'));
  };

  it('opens on storage; with no computer at all it explains and offers pairing', async () => {
    render(<AddDeviceScreen />);
    expect(await screen.findByTestId('no-computers')).toBeTruthy();
    fireEvent.press(screen.getByTestId('pair-computer-instead'));
    expect(await screen.findByTestId('pairing-code-input')).toBeTruthy();
  });

  it('rejects a malformed code without calling the server', () => {
    const confirm = jest.spyOn(deviceService, 'confirmPairing');
    renderPairing();

    fireEvent.changeText(screen.getByTestId('pairing-code-input'), 'abc');
    fireEvent.press(screen.getByTestId('confirm-pairing-button'));

    expect(screen.getByTestId('add-device-error')).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('confirms a valid code (case-insensitive) and goes back', async () => {
    const confirm = jest
      .spyOn(deviceService, 'confirmPairing')
      .mockResolvedValue({ deviceId: 'd1', deviceName: 'Office PC' });
    renderPairing();

    fireEvent.changeText(screen.getByTestId('pairing-code-input'), 'x7k9m2');
    fireEvent.press(screen.getByTestId('confirm-pairing-button'));

    await waitFor(() => expect(confirm).toHaveBeenCalledWith('X7K9M2', '', ''));
    expect(goBack).toHaveBeenCalled();
  });

  it('shows the server error for an unknown code', async () => {
    jest.spyOn(deviceService, 'confirmPairing').mockRejectedValue({
      response: { status: 400, data: { error: 'Invalid registration code' } },
    });
    renderPairing();

    fireEvent.changeText(screen.getByTestId('pairing-code-input'), 'X7K9M2');
    fireEvent.press(screen.getByTestId('confirm-pairing-button'));

    expect(await screen.findByText('Invalid registration code')).toBeTruthy();
    expect(goBack).not.toHaveBeenCalled();
  });
});
