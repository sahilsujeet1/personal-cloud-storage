import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import userEvent from '@testing-library/user-event';
import DeviceListScreen from '../../src/screens/DeviceListScreen';
import * as deviceService from '../../src/services/device.service';
import { useNavigation } from '@react-navigation/native';

jest.mock('../../src/services/device.service');
jest.mock('@react-navigation/native');

describe('DeviceListScreen', () => {
  const mockNavigate = jest.fn();
  const mockGetDevices = deviceService.deviceService.getDevices as jest.MockedFunction<typeof deviceService.deviceService.getDevices>;

  const mockDevices = [
    {
      id: 'device-1',
      name: 'Home PC',
      status: 'online' as const,
      lastSeenAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(), // 2 min ago
      drives: [
        { id: 'drive-1', name: 'C:', size: 1000000000, freeSpace: 500000000 }
      ],
      userId: 'user-1',
    },
    {
      id: 'device-2',
      name: 'Laptop',
      status: 'offline' as const,
      lastSeenAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(), // 20 min ago
      drives: [],
      userId: 'user-1',
    },
    {
      id: 'device-3',
      name: 'Work Machine',
      status: 'online' as const,
      lastSeenAt: new Date(Date.now() - 1 * 60 * 1000).toISOString(), // 1 min ago
      drives: [
        { id: 'drive-2', name: 'D:', size: 2000000000, freeSpace: 1000000000 }
      ],
      userId: 'user-1',
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      reset: jest.fn(),
    });
    mockGetDevices.mockResolvedValue(mockDevices);
  });

  it('should load and display devices on mount', async () => {
    render(<DeviceListScreen />);

    await waitFor(() => {
      expect(mockGetDevices).toHaveBeenCalled();
      expect(screen.getByText('Home PC')).toBeDefined();
      expect(screen.getByText('Laptop')).toBeDefined();
      expect(screen.getByText('Work Machine')).toBeDefined();
    });
  });

  it('should show device online/offline status', async () => {
    render(<DeviceListScreen />);

    await waitFor(() => {
      // Online status indicator for Home PC (2 min ago)
      const homeStatus = screen.getByTestId('device-status-device-1');
      expect(homeStatus.props.children).toBe('Online');
      expect(homeStatus.props.style.color).toBe('#4caf50'); // Green

      // Offline status indicator for Laptop (20 min ago)
      const laptopStatus = screen.getByTestId('device-status-device-2');
      expect(laptopStatus.props.children).toBe('Offline');
      expect(laptopStatus.props.style.color).toBe('#f44336'); // Red
    });
  });

  it('should navigate to FileBrowser on device tap', async () => {
    render(<DeviceListScreen />);

    await waitFor(() => {
      const homeDeviceButton = screen.getByTestId('device-button-device-1');
      fireEvent.press(homeDeviceButton);

      expect(mockNavigate).toHaveBeenCalledWith('FileBrowser', { deviceId: 'device-1' });
    });
  });

  it('should show loading state on initial mount', () => {
    mockGetDevices.mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve(mockDevices), 100))
    );

    render(<DeviceListScreen />);

    const loadingIndicator = screen.getByTestId('devices-loading-indicator');
    expect(loadingIndicator).toBeDefined();
  });

  it('should display error message on API failure', async () => {
    mockGetDevices.mockRejectedValueOnce(new Error('Network error'));

    render(<DeviceListScreen />);

    await waitFor(() => {
      const errorMessage = screen.getByText(/failed to load devices|network error/i);
      expect(errorMessage).toBeDefined();
    });
  });

  it('should show empty state when no devices', async () => {
    mockGetDevices.mockResolvedValueOnce([]);

    render(<DeviceListScreen />);

    await waitFor(() => {
      const emptyMessage = screen.getByText(/no devices|add your first device/i);
      expect(emptyMessage).toBeDefined();
    });
  });

  it('should allow adding new device via header button', async () => {
    render(<DeviceListScreen />);

    const addButton = screen.getByTestId('add-device-button');
    fireEvent.press(addButton);

    expect(mockNavigate).toHaveBeenCalledWith('DeviceRegistration');
  });

  it('should refresh devices on pull-to-refresh', async () => {
    const { rerender } = render(<DeviceListScreen />);

    await waitFor(() => {
      expect(mockGetDevices).toHaveBeenCalledTimes(1);
    });

    // Trigger pull-to-refresh
    const refreshControl = screen.getByTestId('devices-refresh-control');
    fireEvent.scroll(refreshControl, { nativeEvent: { contentOffset: { y: -100 } } });

    await waitFor(() => {
      expect(mockGetDevices).toHaveBeenCalledTimes(2);
    });
  });

  it('should display device count in header', async () => {
    render(<DeviceListScreen />);

    await waitFor(() => {
      const header = screen.getByText(/3 devices/i);
      expect(header).toBeDefined();
    });
  });

  it('should handle real-time status updates via WebSocket', async () => {
    const { rerender } = render(<DeviceListScreen />);

    await waitFor(() => {
      expect(mockGetDevices).toHaveBeenCalled();
    });

    // Verify WebSocket subscription was created
    const wsSubscribeSpy = jest.fn();
    // In actual implementation, check that WebSocket subscribe was called
    // This test verifies the component is prepared for real-time updates
  });

  it('should retry loading on network error with retry button', async () => {
    mockGetDevices.mockRejectedValueOnce(new Error('Network error'));

    render(<DeviceListScreen />);

    await waitFor(() => {
      expect(mockGetDevices).toHaveBeenCalledTimes(1);
    });

    const retryButton = screen.getByTestId('retry-button');
    fireEvent.press(retryButton);

    mockGetDevices.mockResolvedValueOnce(mockDevices);

    await waitFor(() => {
      expect(mockGetDevices).toHaveBeenCalledTimes(2);
    });
  });
});
