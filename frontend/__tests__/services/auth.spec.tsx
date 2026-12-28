/**
 * Sign-in sessions in the app: phone apps renew expired tokens; the web signs out
 * after its hour and says why; signing out ends the session on the server.
 * Jest runs as iOS; the web case loads the modules as web.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen } from '@testing-library/react-native';

function memoryStorage() {
  const store = new Map<string, string>();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => store.get(k) ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => void store.set(k, v));
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (k: string) => void store.delete(k));
  return store;
}

beforeEach(() => {
  jest.restoreAllMocks();
  memoryStorage();
});

describe('phone app', () => {
  const { api } = require('../../src/services/api');
  const { authService } = require('../../src/services/auth.service');

  it('signs in as an app and keeps the refresh token', async () => {
    const post = jest.spyOn(api, 'post').mockResolvedValue({ data: { token: 't1', refreshToken: 'r1', expiresIn: 86400 } });
    await authService.login('me@example.com', 'secret123');
    expect(post).toHaveBeenCalledWith('/v1/auth/login', { email: 'me@example.com', password: 'secret123', client: 'app' });
    expect(await AsyncStorage.getItem('refreshToken')).toBe('r1');
  });

  it('renews an expired access token once and repeats the request', async () => {
    await AsyncStorage.setItem('authToken', 'old');
    await AsyncStorage.setItem('refreshToken', 'r1');
    const seen: string[] = [];
    api.defaults.adapter = async (config: any) => {
      const auth = String(config.headers?.Authorization || '');
      seen.push(`${config.url} ${auth}`);
      if (config.url === '/v1/auth/refresh') return { data: { token: 'new', expiresIn: 86400 }, status: 200, statusText: 'OK', headers: {}, config };
      if (auth === 'Bearer old') {
        const error: any = new Error('expired');
        error.config = config;
        error.response = { status: 401, data: { code: 'TOKEN_EXPIRED' } };
        throw error;
      }
      return { data: ['device'], status: 200, statusText: 'OK', headers: {}, config };
    };
    try {
      const res = await api.get('/v1/devices');
      expect(res.data).toEqual(['device']);
      expect(seen).toEqual(['/v1/devices Bearer old', '/v1/auth/refresh Bearer old', '/v1/devices Bearer new']);
    } finally {
      delete api.defaults.adapter;
    }
  });

  it('tells the user on the sign-in screen when the session ended', async () => {
    const LoginScreen = require('../../src/screens/LoginScreen').default;
    await AsyncStorage.setItem('authToken', 't1');
    await authService.logout('expired');
    render(<LoginScreen />);
    expect(screen.getByText('Your session ended. Sign in again.')).toBeTruthy();
  });

  it('ends the session on the server when the user signs out', async () => {
    await AsyncStorage.setItem('authToken', 't1');
    const post = jest.spyOn(api, 'post').mockResolvedValue({ data: { success: true } });
    const listener = jest.fn();
    const unsubscribe = authService.onSessionChange(listener);
    await authService.signOut();
    unsubscribe();
    expect(post).toHaveBeenCalledWith('/v1/auth/logout', {}, expect.objectContaining({ headers: { Authorization: 'Bearer t1' } }));
    expect(await AsyncStorage.getItem('authToken')).toBeNull();
    expect(listener).toHaveBeenCalledWith(null);
  });

  it('signs out right away even when the server never answers (another network)', async () => {
    await AsyncStorage.setItem('authToken', 't1');
    jest.spyOn(api, 'post').mockReturnValue(new Promise(() => {})); // unreachable: no answer
    await authService.signOut();
    expect(await AsyncStorage.getItem('authToken')).toBeNull();
  });
});

describe('web', () => {
  it('signs out when the hour is up, and remembers why', async () => {
    jest.useFakeTimers();
    const { Platform } = require('react-native');
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
    try {
      let auth: any;
      let apiModule: any;
      jest.isolateModules(() => {
        const isolated = require('react-native').Platform; // this registry's copy
        Object.defineProperty(isolated, 'OS', { get: () => 'web', configurable: true });
        apiModule = require('../../src/services/api');
        auth = require('../../src/services/auth.service').authService;
      });
      const post = jest.spyOn(apiModule.api, 'post').mockResolvedValue({ data: { token: 'w1', expiresIn: 3600 } });
      const listener = jest.fn();
      auth.onSessionChange(listener);

      await auth.login('me@example.com', 'secret123');
      expect(post).toHaveBeenCalledWith('/v1/auth/login', expect.objectContaining({ client: 'web' }));
      expect(await AsyncStorage.getItem('refreshToken')).toBeNull();

      await jest.advanceTimersByTimeAsync(3600 * 1000 + 10);
      expect(listener).toHaveBeenLastCalledWith(null);
      expect(await AsyncStorage.getItem('authToken')).toBeNull();

      expect(auth.takeSignOutReason()).toBe('expired'); // shown once on the sign-in screen
      expect(auth.takeSignOutReason()).toBeNull();
    } finally {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
      jest.useRealTimers();
    }
  });
});
