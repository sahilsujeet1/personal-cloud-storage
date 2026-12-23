import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import AddDeviceScreen from '../../src/screens/AddDeviceScreen';
import { deviceService } from '../../src/services/device.service';

describe('AddDeviceScreen', () => {
  const goBack = jest.fn();

  beforeEach(() => {
    jest.restoreAllMocks();
    goBack.mockReset();
    (useNavigation as jest.Mock).mockReturnValue({ goBack });
  });

  it('rejects a malformed code without calling the server', () => {
    const confirm = jest.spyOn(deviceService, 'confirmPairing');
    render(<AddDeviceScreen />);

    fireEvent.changeText(screen.getByTestId('pairing-code-input'), 'abc');
    fireEvent.press(screen.getByTestId('confirm-pairing-button'));

    expect(screen.getByTestId('add-device-error')).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('confirms a valid code (case-insensitive) and goes back', async () => {
    const confirm = jest
      .spyOn(deviceService, 'confirmPairing')
      .mockResolvedValue({ deviceId: 'd1', deviceName: 'Office PC' });
    render(<AddDeviceScreen />);

    fireEvent.changeText(screen.getByTestId('pairing-code-input'), 'x7k9m2');
    fireEvent.press(screen.getByTestId('confirm-pairing-button'));

    await waitFor(() => expect(confirm).toHaveBeenCalledWith('X7K9M2', '', ''));
    expect(goBack).toHaveBeenCalled();
  });

  it('shows the server error for an unknown code', async () => {
    jest.spyOn(deviceService, 'confirmPairing').mockRejectedValue({
      response: { status: 400, data: { error: 'Invalid registration code' } },
    });
    render(<AddDeviceScreen />);

    fireEvent.changeText(screen.getByTestId('pairing-code-input'), 'X7K9M2');
    fireEvent.press(screen.getByTestId('confirm-pairing-button'));

    expect(await screen.findByText('Invalid registration code')).toBeTruthy();
    expect(goBack).not.toHaveBeenCalled();
  });
});
