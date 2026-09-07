import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import FileBrowserScreen from '../../src/screens/FileBrowserScreen';
import { fileService } from '../../src/services/file.service';
import { websocketService } from '../../src/services/websocket.service';

jest.mock('../../src/services/file.service');
jest.mock('../../src/services/websocket.service');

const Stack = createNativeStackNavigator();

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  setOptions: jest.fn(),
};

const mockRoute = {
  params: {
    deviceId: 'device-123',
    deviceName: 'My Computer',
  },
};

const mockDrive = {
  id: 'drive-c',
  name: 'C:',
  size: 500000000000,
  freeSpace: 250000000000,
};

const mockFolder = {
  id: 'folder-1',
  name: 'Documents',
  parentId: 'drive-c',
  createdAt: '2026-01-15T10:30:00Z',
  modifiedAt: '2026-09-07T14:20:00Z',
  isProtected: false,
};

const mockFile = {
  id: 'file-1',
  name: 'document.pdf',
  size: 2500000,
  mimeType: 'application/pdf',
  modifiedAt: '2026-09-07T14:20:00Z',
  isProtected: false,
  parentId: 'folder-1',
};

const mockProtectedFile = {
  id: 'file-2',
  name: 'secret.pdf',
  size: 1500000,
  mimeType: 'application/pdf',
  modifiedAt: '2026-09-07T14:20:00Z',
  isProtected: true,
  parentId: 'folder-1',
};

describe('FileBrowserScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (fileService.getDrives as jest.Mock).mockResolvedValue([mockDrive]);
    (fileService.getFolders as jest.Mock).mockResolvedValue({
      folders: [mockFolder],
      files: [mockFile],
    });
    (websocketService.subscribeToDeviceChanges as jest.Mock).mockReturnValue(
      jest.fn()
    );
    (websocketService.subscribeToDeviceStatus as jest.Mock).mockReturnValue(
      jest.fn()
    );
  });

  it('should load drives on mount', async () => {
    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalledWith('device-123');
    });

    await waitFor(() => {
      expect(screen.getByText('C:')).toBeTruthy();
    });
  });

  it('should fetch subfolders when folder tapped', async () => {
    (fileService.getFolders as jest.Mock).mockResolvedValue({
      folders: [mockFolder],
      files: [mockFile],
    });

    const { rerender } = render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalled();
    });

    // Simulate folder tap
    act(() => {
      const folderButton = screen.getByTestId('folder-button-folder-1');
      fireEvent.press(folderButton);
    });

    await waitFor(() => {
      expect(fileService.getFolders).toHaveBeenCalledWith('folder-1');
    });

    await waitFor(() => {
      expect(screen.getByText('Documents')).toBeTruthy();
    });
  });

  it('should show breadcrumb navigation', async () => {
    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(screen.getByText('Home')).toBeTruthy();
    });

    // Tap into a folder
    act(() => {
      const folderButton = screen.getByTestId('folder-button-folder-1');
      fireEvent.press(folderButton);
    });

    await waitFor(() => {
      expect(screen.getByText('Documents')).toBeTruthy();
    });

    // Should show breadcrumb path
    await waitFor(() => {
      expect(screen.getByTestId('breadcrumb-nav')).toBeTruthy();
      expect(screen.getByText('Home')).toBeTruthy();
      expect(screen.getByText('Documents')).toBeTruthy();
    });
  });

  it('should allow navigating back via breadcrumb', async () => {
    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalled();
    });

    // Navigate into folder
    act(() => {
      const folderButton = screen.getByTestId('folder-button-folder-1');
      fireEvent.press(folderButton);
    });

    await waitFor(() => {
      expect(fileService.getFolders).toHaveBeenCalled();
    });

    // Click breadcrumb to go back
    act(() => {
      const homeLink = screen.getByTestId('breadcrumb-home');
      fireEvent.press(homeLink);
    });

    await waitFor(() => {
      expect(screen.getByText('C:')).toBeTruthy();
    });
  });

  it('should stream file download with progress', async () => {
    (fileService.downloadFile as jest.Mock).mockImplementation((fileId, onProgress) => {
      // Simulate progress updates
      onProgress({ percent: 25, bytesDownloaded: 625000, totalBytes: 2500000 });
      onProgress({ percent: 50, bytesDownloaded: 1250000, totalBytes: 2500000 });
      onProgress({ percent: 100, bytesDownloaded: 2500000, totalBytes: 2500000 });
      return Promise.resolve();
    });

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalled();
    });

    // Tap file to download
    act(() => {
      const downloadButton = screen.getByTestId('download-button-file-1');
      fireEvent.press(downloadButton);
    });

    await waitFor(() => {
      expect(fileService.downloadFile).toHaveBeenCalledWith(
        'file-1',
        undefined,
        expect.any(Function)
      );
    });

    // Check progress bar updates
    await waitFor(() => {
      expect(screen.getByTestId('download-progress')).toBeTruthy();
      expect(screen.getByText(/100%/)).toBeTruthy();
    });
  });

  it('should prompt for password if file protected', async () => {
    (fileService.verifyPassword as jest.Mock).mockResolvedValue({
      verified: true,
      token: 'verification-token',
    });
    (fileService.downloadFile as jest.Mock).mockResolvedValue(undefined);

    (fileService.getFolders as jest.Mock).mockResolvedValue({
      folders: [],
      files: [mockProtectedFile],
    });

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalled();
    });

    // Navigate into folder with protected file
    act(() => {
      const folderButton = screen.getByTestId('folder-button-folder-1');
      fireEvent.press(folderButton);
    });

    await waitFor(() => {
      expect(screen.getByText('secret.pdf')).toBeTruthy();
    });

    // Tap download on protected file
    act(() => {
      const downloadButton = screen.getByTestId('download-button-file-2');
      fireEvent.press(downloadButton);
    });

    // Should show password modal
    await waitFor(() => {
      expect(screen.getByTestId('password-modal')).toBeTruthy();
      expect(screen.getByPlaceholderText(/password/i)).toBeTruthy();
    });

    // Enter password and submit
    act(() => {
      const passwordInput = screen.getByPlaceholderText(/password/i);
      fireEvent.changeText(passwordInput, 'mypassword');

      const verifyButton = screen.getByTestId('password-verify-button');
      fireEvent.press(verifyButton);
    });

    await waitFor(() => {
      expect(fileService.verifyPassword).toHaveBeenCalledWith('file-2', 'mypassword');
    });

    // Should start download after verification
    await waitFor(() => {
      expect(fileService.downloadFile).toHaveBeenCalledWith(
        'file-2',
        'verification-token',
        expect.any(Function)
      );
    });
  });

  it('should receive real-time file updates via WebSocket', async () => {
    let unsubscribeFn = jest.fn();
    (websocketService.subscribeToDeviceChanges as jest.Mock).mockReturnValue(
      unsubscribeFn
    );

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(websocketService.subscribeToDeviceChanges).toHaveBeenCalledWith(
        'device-123',
        expect.any(Function)
      );
    });

    const callback = (
      websocketService.subscribeToDeviceChanges as jest.Mock
    ).mock.calls[0][1];

    // Simulate file created event
    act(() => {
      callback({
        type: 'file:created',
        data: {
          id: 'file-3',
          name: 'newfile.txt',
          parentId: 'folder-1',
          size: 1000,
          mimeType: 'text/plain',
          modifiedAt: '2026-09-07T15:00:00Z',
          isProtected: false,
        },
      });
    });

    // List should update with new file
    await waitFor(() => {
      expect(screen.getByText('newfile.txt')).toBeTruthy();
    });
  });

  it('should show device offline status', async () => {
    let statusCallback = jest.fn();
    (websocketService.subscribeToDeviceStatus as jest.Mock).mockReturnValue(
      jest.fn()
    );

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(websocketService.subscribeToDeviceStatus).toHaveBeenCalledWith(
        'device-123',
        expect.any(Function)
      );
    });

    const callback = (
      websocketService.subscribeToDeviceStatus as jest.Mock
    ).mock.calls[0][1];

    // Simulate device going offline
    act(() => {
      callback({ online: false });
    });

    await waitFor(() => {
      expect(screen.getByText(/offline/i)).toBeTruthy();
    });

    // Simulate device coming back online
    act(() => {
      callback({ online: true });
    });

    await waitFor(() => {
      expect(screen.queryByText(/offline/i)).toBeNull();
    });
  });

  it('should show loading state while fetching', async () => {
    (fileService.getDrives as jest.Mock).mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve([mockDrive]), 500))
    );

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    // Should show loading indicator initially
    expect(screen.getByTestId('loading-indicator')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('C:')).toBeTruthy();
    });

    // Loading indicator should disappear
    expect(screen.queryByTestId('loading-indicator')).toBeNull();
  });

  it('should display error message on API failure', async () => {
    (fileService.getDrives as jest.Mock).mockRejectedValue(
      new Error('Network error')
    );

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(screen.getByText(/failed to load/i)).toBeTruthy();
    });

    // Should have retry button
    expect(screen.getByTestId('retry-button')).toBeTruthy();
  });

  it('should allow retrying failed request', async () => {
    (fileService.getDrives as jest.Mock)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce([mockDrive]);

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(screen.getByText(/failed to load/i)).toBeTruthy();
    });

    // Click retry
    act(() => {
      const retryButton = screen.getByTestId('retry-button');
      fireEvent.press(retryButton);
    });

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalledTimes(2);
    });

    await waitFor(() => {
      expect(screen.getByText('C:')).toBeTruthy();
    });
  });

  it('should show empty state when no files in folder', async () => {
    (fileService.getFolders as jest.Mock).mockResolvedValue({
      folders: [],
      files: [],
    });

    render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(fileService.getDrives).toHaveBeenCalled();
    });

    // Navigate into empty folder
    act(() => {
      const folderButton = screen.getByTestId('folder-button-folder-1');
      fireEvent.press(folderButton);
    });

    await waitFor(() => {
      expect(screen.getByText(/no files/i)).toBeTruthy();
    });
  });

  it('should unsubscribe from WebSocket on unmount', async () => {
    const unsubscribeChanges = jest.fn();
    const unsubscribeStatus = jest.fn();

    (websocketService.subscribeToDeviceChanges as jest.Mock).mockReturnValue(
      unsubscribeChanges
    );
    (websocketService.subscribeToDeviceStatus as jest.Mock).mockReturnValue(
      unsubscribeStatus
    );

    const { unmount } = render(
      <NavigationContainer>
        <FileBrowserScreen navigation={mockNavigation} route={mockRoute} />
      </NavigationContainer>
    );

    await waitFor(() => {
      expect(websocketService.subscribeToDeviceChanges).toHaveBeenCalled();
    });

    unmount();

    expect(unsubscribeChanges).toHaveBeenCalled();
    expect(unsubscribeStatus).toHaveBeenCalled();
  });
});
