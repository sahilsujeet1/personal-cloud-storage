/**
 * Android TV: the same app driven by a remote — Refresh buttons instead of
 * pull-to-refresh, ← / → between photos in the viewer, no gallery picker, and
 * the remote starting on the first item. (src/tv is mocked as a TV here.)
 */

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import DeviceListScreen from '../../src/screens/DeviceListScreen';
import FileViewerScreen from '../../src/screens/FileViewerScreen';
import UploadsScreen from '../../src/screens/UploadsScreen';
import { deviceService, Device } from '../../src/services/device.service';
import { fileService } from '../../src/services/file.service';
import { uploadService } from '../../src/services/upload.service';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { resetUploadsForTests } from '../../src/state/uploads';
import { pickUploads } from '../../src/utils/pickUploads';
import { renderBrowser } from '../../test-utils/browserStack';

let mockRemote: ((key: string) => void) | null = null;
jest.mock('../../src/tv', () => ({
  ...jest.requireActual('../../src/tv'),
  isTV: true,
  useTVRemote: (onKey: (key: string) => void) => {
    mockRemote = onKey;
  },
}));

const devices: Device[] = [
  { id: 'd1', name: 'Office PC', type: 'WINDOWS', status: 'online', isPasswordProtected: false, lastSeenAt: new Date().toISOString() },
  { id: 'd2', name: 'Old Mac', type: 'MACOS', status: 'offline', isPasswordProtected: true },
];

beforeEach(() => {
  jest.restoreAllMocks();
  mockRemote = null;
  resetPreferencesForTests();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  (useNavigation as jest.Mock).mockReturnValue({ navigate: jest.fn(), setOptions: jest.fn() });
});

describe('My Devices', () => {
  it('has a Refresh button (no pull-to-refresh with a remote)', async () => {
    const getDevices = jest.spyOn(deviceService, 'getDevices').mockResolvedValue(devices);
    render(<DeviceListScreen />);
    fireEvent.press(await screen.findByTestId('devices-refresh-button'));
    await waitFor(() => expect(getDevices).toHaveBeenCalledTimes(2));
  });

  it('starts the remote on the first computer', async () => {
    jest.spyOn(deviceService, 'getDevices').mockResolvedValue(devices);
    render(<DeviceListScreen />);
    expect((await screen.findByTestId('device-button-d1')).props.hasTVPreferredFocus).toBe(true);
    expect(screen.getByTestId('device-button-d2').props.hasTVPreferredFocus).toBeFalsy();
  });
});

describe('file browser', () => {
  const params = { deviceId: 'd1', deviceName: 'PC', isPasswordProtected: false, initialDrive: { id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 }, initialPath: [] };

  beforeEach(() => {
    jest.spyOn(fileService, 'list').mockResolvedValue({
      path: '',
      truncated: false,
      entries: [
        { name: 'Album', type: 'dir', size: 0, modifiedAt: '2026-01-01T00:00:00Z' },
        { name: 'beach.jpg', type: 'file', size: 10, modifiedAt: '2026-01-01T00:00:00Z' },
      ],
    });
  });

  it('has a Refresh button in the toolbar', async () => {
    renderBrowser(params);
    fireEvent.press(await screen.findByTestId('refresh-button'));
    await waitFor(() => expect(fileService.list).toHaveBeenCalledTimes(2));
  });

  it('starts the remote on the first item', async () => {
    renderBrowser(params);
    expect((await screen.findByTestId('folder-button-Album')).props.hasTVPreferredFocus).toBe(true);
  });

  it('offers files only for upload (no photo gallery on a TV)', async () => {
    renderBrowser(params);
    fireEvent.press(await screen.findByTestId('upload-button'));
    expect(screen.getByTestId('upload-pick-files')).toBeTruthy();
    expect(screen.queryByTestId('upload-pick-media')).toBeNull();
  });
});

describe('viewer', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn() };
  const files = [
    { name: 'a.jpg', size: 1 },
    { name: 'b.jpg', size: 2 },
    { name: 'c.mp4', size: 3 },
  ];
  const open = (index: number) =>
    render(<FileViewerScreen navigation={navigation} route={{ params: { deviceId: 'd1', root: 'r1', folder: 'Trip', files, index } }} />);

  beforeEach(() => {
    jest.spyOn(fileService, 'getStreamUrl').mockResolvedValue('http://pc/api/v1/files/stream/t/f');
  });

  it('changes photo with ← / → while the photo has focus', async () => {
    open(0);
    const stage = await screen.findByTestId('viewer-stage');
    expect(stage.props.hasTVPreferredFocus).toBe(true);
    expect(screen.queryByTestId('viewer-next-button')).toBeNull(); // the remote's arrows do it

    fireEvent(stage, 'focus');
    act(() => mockRemote!('right'));
    await waitFor(() => expect(screen.getByTestId('viewer-position').props.children.join('')).toContain('2 of 3'));
    act(() => mockRemote!('left'));
    await waitFor(() => expect(screen.getByTestId('viewer-position').props.children.join('')).toContain('1 of 3'));
  });

  it('leaves ← / → to the buttons when focus is elsewhere', async () => {
    open(0);
    const stage = await screen.findByTestId('viewer-stage');
    fireEvent(stage, 'focus');
    fireEvent(stage, 'blur');
    act(() => mockRemote!('right'));
    expect(screen.getByTestId('viewer-position').props.children.join('')).toContain('1 of 3');
  });

  it('keeps the on-screen arrows for videos (the player has focus)', async () => {
    open(2);
    await screen.findByTestId('video-player');
    expect(screen.queryByTestId('viewer-stage')).toBeNull();
    expect(screen.getByTestId('viewer-prev-button')).toBeTruthy();
  });
});

describe('uploads', () => {
  beforeEach(() => resetUploadsForTests());

  it('has a Refresh button on the Uploads page', async () => {
    const history = jest.spyOn(uploadService, 'history').mockResolvedValue([]);
    render(<UploadsScreen />);
    fireEvent.press(await screen.findByTestId('uploads-refresh-button'));
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2));
  });

  it('explains when the TV has no app for choosing files', async () => {
    jest.spyOn(DocumentPicker, 'getDocumentAsync').mockRejectedValue(new Error('No Activity found to handle Intent'));
    await expect(pickUploads('files')).rejects.toThrow('This TV has no app for choosing files');
  });
});

describe('preview sizes for the screen', () => {
  const { PixelRatio } = jest.requireActual('react-native');
  const { previewSize } = jest.requireActual('../../src/services/file.service');

  it('asks for 640 px tiles and 2560 px viewer previews on a 4K TV (960 dp across 3840 px)', () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(4);
    expect(previewSize('tile', 150)).toBe(640);
    expect(previewSize('viewer', 960)).toBe(2560);
  });

  it('keeps 320 / 1600 px on a 1080p TV and on phones', () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(2); // 1080p TV
    expect(previewSize('tile', 150)).toBe(320);
    expect(previewSize('viewer', 960)).toBe(1600);
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3); // phone, 120 dp tiles
    expect(previewSize('tile', 120)).toBe(320);
    expect(previewSize('viewer', 412)).toBe(1600);
  });
});

describe('sign-in screen', () => {
  const api = jest.requireActual('../../src/services/api');
  const LoginScreen = jest.requireActual('../../src/screens/LoginScreen').default;
  afterEach(() => api.resetServerUrlForTests());

  it('starts the remote on Connect while no server is set', () => {
    jest.spyOn(api, 'isServerConfigured').mockReturnValue(false);
    render(<LoginScreen />);
    expect(screen.getByTestId('server-connect').props.hasTVPreferredFocus).toBe(true);
    expect(screen.getByTestId('login-button').props.hasTVPreferredFocus).toBeFalsy();
  });

  it('starts the remote on Sign in once the server is known', () => {
    jest.spyOn(api, 'isServerConfigured').mockReturnValue(true);
    render(<LoginScreen />);
    expect(screen.getByTestId('login-button').props.hasTVPreferredFocus).toBe(true);
  });
});

describe('Back while selecting', () => {
  const { BackHandler } = jest.requireActual('react-native');
  const params = { deviceId: 'd1', deviceName: 'PC', isPasswordProtected: false, initialDrive: { id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 }, initialPath: [] };

  it('leaves selection mode first (the folder stays open)', async () => {
    jest.spyOn(fileService, 'list').mockResolvedValue({
      path: '',
      truncated: false,
      entries: [{ name: 'beach.jpg', type: 'file', size: 10, modifiedAt: '2026-01-01T00:00:00Z' }],
    });
    // The screen is focused: run focus effects like effects (jest.setup mocks them out)
    const React = jest.requireActual('react');
    (useFocusEffect as jest.Mock).mockImplementation((effect: () => void | (() => void)) => React.useEffect(effect, [effect]));
    const handlers: (() => boolean)[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_event: string, handler: () => boolean) => {
      handlers.push(handler);
      return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
    }) as any);
    renderBrowser(params);
    fireEvent(await screen.findByTestId('file-button-beach.jpg'), 'longPress');
    expect(await screen.findByText('1 selected')).toBeTruthy();

    let handled = false;
    act(() => {
      handled = handlers[handlers.length - 1]();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(screen.queryByText('1 selected')).toBeNull());
    expect(handlers).toHaveLength(0); // the next Back leaves the folder as usual
    (useFocusEffect as jest.Mock).mockImplementation(() => {});
  });
});

describe('Sign out', () => {
  const { Alert } = jest.requireActual('react-native');
  const { HeaderActions } = jest.requireActual('../../src/components/HeaderActions');
  const { authService } = jest.requireActual('../../src/services/auth.service');

  it('asks first on a TV, so an OK pressed by mistake does not sign out', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const signOut = jest.spyOn(authService, 'signOut').mockResolvedValue(undefined);
    render(<HeaderActions navigation={{ navigate: jest.fn() }} routeName="DeviceList" />);
    fireEvent.press(screen.getByTestId('header-logout'));
    expect(signOut).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === 'Sign out')!.onPress!();
    expect(signOut).toHaveBeenCalled();
  });
});
