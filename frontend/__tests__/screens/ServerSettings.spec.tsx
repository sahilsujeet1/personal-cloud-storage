/**
 * Phone apps: choosing the PCS server on the sign-in screen (standalone iOS/Android
 * builds have no dev server to learn the address from). Jest runs as iOS.
 * The saved address is module state, reset before each test.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import * as api from '../../src/services/api';
import { ServerSettings } from '../../src/components/ServerSettings';

beforeEach(() => {
  jest.restoreAllMocks();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  (AsyncStorage.setItem as jest.Mock).mockClear();
  api.resetServerUrlForTests();
});

describe('server address', () => {
  it('accepts a bare LAN address or a full URL', () => {
    expect(api.normalizeServerUrl('192.168.1.20:3001')).toBe('http://192.168.1.20:3001/api');
    expect(api.normalizeServerUrl(' https://pcs.example.com/ ')).toBe('https://pcs.example.com/api');
    expect(api.normalizeServerUrl('http://pc:3001/api')).toBe('http://pc:3001/api');
    expect(api.normalizeServerUrl('')).toBeNull();
    expect(api.normalizeServerUrl('http://')).toBeNull();
  });

  it('recognises a PCS server by its health check (no sign-in needed)', async () => {
    const get = jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200, data: { status: 'ok', serverId: 's' } });
    expect(await api.checkServer('http://pc:3001/api')).toBe(true);
    expect(get).toHaveBeenCalledWith('http://pc:3001/api/v1/health', expect.any(Object));

    get.mockResolvedValueOnce({ status: 200, data: '<html>some other site</html>' });
    expect(await api.checkServer('http://pc:3001/api')).toBe(false);
    get.mockRejectedValueOnce(new Error('timeout'));
    expect(await api.checkServer('http://pc:3001/api')).toBe(false);
  });

  it('still recognises servers from before the health check', async () => {
    const get = jest.spyOn(axios, 'get').mockResolvedValueOnce({ status: 404 }).mockResolvedValueOnce({ status: 401 });
    expect(await api.checkServer('http://pc:3001/api')).toBe(true);
    expect(get).toHaveBeenLastCalledWith('http://pc:3001/api/v1/auth/me', expect.any(Object));
  });

  it('restores the saved address on start', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('http://192.168.1.20:3001/api');
    await api.loadServerUrl();
    expect(api.getApiUrl()).toBe('http://192.168.1.20:3001/api');
    expect(api.api.defaults.baseURL).toBe('http://192.168.1.20:3001/api');
    expect(api.isServerConfigured()).toBe(true);
  });
});

describe('ServerSettings', () => {
  it('asks for the server until one is set, then saves it after checking', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ status: 200, data: { status: 'ok' } });
    const onChanged = jest.fn();
    render(<ServerSettings onChanged={onChanged} />);

    fireEvent.changeText(screen.getByTestId('server-input'), '192.168.1.20:3001');
    fireEvent.press(screen.getByTestId('server-connect'));

    expect(await screen.findByTestId('server-summary')).toBeTruthy();
    expect(screen.getByText(/192\.168\.1\.20:3001/)).toBeTruthy();
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.serverUrl', 'http://192.168.1.20:3001/api');
    expect(api.getApiUrl()).toBe('http://192.168.1.20:3001/api');
    expect(onChanged).toHaveBeenCalled();
  });

  it('explains when no PCS server answers, and keeps the old address', async () => {
    const before = api.getApiUrl();
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('Network Error'));
    render(<ServerSettings />);

    fireEvent.changeText(screen.getByTestId('server-input'), '10.0.0.9:3001');
    fireEvent.press(screen.getByTestId('server-connect'));

    expect(await screen.findByText(/No PCS server answered at http:\/\/10\.0\.0\.9:3001/)).toBeTruthy();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(api.getApiUrl()).toBe(before);
  });

  it('rejects an empty address without calling the network', () => {
    const get = jest.spyOn(axios, 'get');
    render(<ServerSettings />);
    fireEvent.press(screen.getByTestId('server-connect'));
    expect(screen.getByText(/Enter an address like/)).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it('shows the saved server with a way to change it', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('http://192.168.1.20:3001/api');
    await api.loadServerUrl();
    render(<ServerSettings />);

    expect(screen.getByText('Server: http://192.168.1.20:3001')).toBeTruthy();
    fireEvent.press(screen.getByTestId('server-change'));
    await waitFor(() => expect(screen.getByTestId('server-input').props.value).toBe('http://192.168.1.20:3001'));
  });
});

describe('ServerSettings on an https web page', () => {
  const { Platform } = require('react-native');
  const originalOS = Platform.OS;
  const originalLocation = (global as any).window?.location;
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
    (global as any).window.location = originalLocation;
  });

  it('explains that the browser blocks http addresses, without trying', () => {
    Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
    (global as any).window.location = { protocol: 'https:', hostname: 'pcs.example.com' };
    const get = jest.spyOn(axios, 'get');
    render(<ServerSettings />);
    fireEvent.press(screen.getByTestId('server-change'));
    fireEvent.changeText(screen.getByTestId('server-input'), '192.168.1.20:3001');
    fireEvent.press(screen.getByTestId('server-connect'));
    expect(screen.getByText(/browser blocks http addresses/)).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });
});

describe('ServerSettings: local https address on the web', () => {
  const { Platform, Linking } = require('react-native');
  const originalOS = Platform.OS;
  afterEach(() => Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true }));

  it('explains how to trust the computer’s certificate when its https address does not answer', async () => {
    Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('Network Error')); // what an untrusted certificate looks like
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    render(<ServerSettings />);
    fireEvent.press(screen.getByTestId('server-change'));
    fireEvent.changeText(screen.getByTestId('server-input'), 'https://192.168.2.184:3443');
    fireEvent.press(screen.getByTestId('server-connect'));

    expect(await screen.findByTestId('server-certificate-help')).toBeTruthy();
    fireEvent.press(screen.getByTestId('server-certificate-open'));
    expect(open).toHaveBeenCalledWith('https://192.168.2.184:3443/api/v1/health');
    fireEvent.press(screen.getByTestId('server-certificate-download'));
    expect(open).toHaveBeenCalledWith('https://192.168.2.184:3443/api/v1/server/certificate');
  });
});
