/**
 * Phones prefer a direct connection on the same Wi-Fi and fall back to the chosen
 * (internet) address. Jest runs as iOS.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import * as apiModule from '../../src/services/api';
import { checkRoute, getRouteMode, learnLanAddresses, resetServerRouteForTests, startServerRoute } from '../../src/services/serverRoute';

const { api, getApiUrl, setServerUrl, resetServerUrlForTests } = apiModule;
const HOME = 'https://pcs.example.com/api';
const LAN = 'http://192.168.1.20:3001/api';
const VIRTUAL = 'http://172.24.160.1:3001/api';

/** Probes: which local addresses answer, and as which server. */
function mockProbes(answers: Record<string, string>) {
  return jest.spyOn(axios, 'get').mockImplementation(async (url: string) => {
    const base = url.replace('/v1/health', '');
    if (answers[base]) return { status: 200, data: { serverId: answers[base] } };
    throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
  });
}

function mockAddresses(lanUrls: string[], serverId = 'srv-1') {
  return jest.spyOn(api, 'get').mockResolvedValue({ status: 200, data: { serverId, lanUrls } } as any);
}

beforeEach(async () => {
  jest.restoreAllMocks();
  resetServerRouteForTests();
  resetServerUrlForTests();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  await setServerUrl(HOME);
});

it('connects directly when the server answers on the local network', async () => {
  mockAddresses([VIRTUAL, LAN]);
  mockProbes({ [LAN]: 'srv-1' });
  await learnLanAddresses();
  expect(getRouteMode()).toBe('direct');
  expect(getApiUrl()).toBe(LAN);
  expect(api.defaults.baseURL).toBe(LAN);
});

it('stays on the chosen address when another server answers there, or nothing does', async () => {
  mockAddresses([LAN]);
  mockProbes({ [LAN]: 'some-other-server' });
  await learnLanAddresses();
  expect(getRouteMode()).toBe('home');
  expect(getApiUrl()).toBe(HOME);
});

it('goes back to the chosen address when the Wi-Fi address stops answering', async () => {
  mockAddresses([LAN]);
  const probes = mockProbes({ [LAN]: 'srv-1' });
  await learnLanAddresses();
  expect(getApiUrl()).toBe(LAN);

  probes.mockRejectedValue(new Error('timeout'));
  await checkRoute();
  expect(getRouteMode()).toBe('home');
  expect(getApiUrl()).toBe(HOME);
});

it('retries a request at the chosen address when the direct address is unreachable', async () => {
  await startServerRoute();
  mockAddresses([LAN]);
  mockProbes({ [LAN]: 'srv-1' });
  await learnLanAddresses();
  jest.restoreAllMocks();

  const seen: string[] = [];
  api.defaults.adapter = async (config: any) => {
    seen.push(config.baseURL);
    if (config.baseURL === LAN) {
      throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK', isAxiosError: true });
    }
    return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
  };
  try {
    const res = await api.get('/v1/devices');
    expect(res.data).toEqual({ ok: true });
    expect(seen).toEqual([LAN, HOME]);
    expect(getRouteMode()).toBe('home');
  } finally {
    delete (api.defaults as any).adapter;
  }
});

it('remembers the local addresses for the next start', async () => {
  mockAddresses([LAN]);
  mockProbes({ [LAN]: 'srv-1' });
  await learnLanAddresses();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith('pcs.lan', JSON.stringify({ home: HOME, serverId: 'srv-1', lanUrls: [LAN] }));

  resetServerRouteForTests();
  apiModule.setActiveApiUrl(HOME);
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
    key === 'pcs.lan' ? JSON.stringify({ home: HOME, serverId: 'srv-1', lanUrls: [LAN] }) : null
  );
  await startServerRoute();
  expect(getApiUrl()).toBe(LAN);
});

it('ignores local addresses learned for a different server address', async () => {
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
    key === 'pcs.lan' ? JSON.stringify({ home: 'https://old.example.com/api', serverId: 'srv-0', lanUrls: [LAN] }) : null
  );
  const probes = mockProbes({ [LAN]: 'srv-0' });
  await startServerRoute();
  expect(getApiUrl()).toBe(HOME);
  expect(probes).not.toHaveBeenCalled();
});

it('does nothing more when the chosen address is already on the local network', async () => {
  await setServerUrl('192.168.1.20:3001');
  mockAddresses([LAN]);
  const probes = mockProbes({ [LAN]: 'srv-1' });
  await learnLanAddresses();
  expect(probes).not.toHaveBeenCalled();
  expect(getRouteMode()).toBe('home');
});

describe('web', () => {
  const { Platform } = require('react-native');
  const originalOS = Platform.OS;
  const originalLocation = (global as any).window?.location;
  const openedAt = (protocol: string) => {
    Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
    (global as any).window.location = { protocol, hostname: 'pcs.example.com' };
  };
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
    (global as any).window.location = originalLocation;
  });

  it('an https page never tries http local addresses, and says why', async () => {
    openedAt('https:');
    mockAddresses([LAN]);
    const probes = mockProbes({ [LAN]: 'srv-1' });
    await learnLanAddresses();
    expect(probes).not.toHaveBeenCalled();
    expect(getRouteMode()).toBe('home');
    expect(require('../../src/services/serverRoute').directBlockedByPage()).toBe(true);
  });

  it('an https page uses the https local address once the browser trusts it', async () => {
    openedAt('https:');
    const SECURE = 'https://192.168.1.20:3443/api';
    mockAddresses([LAN, SECURE]);
    const probes = mockProbes({}); // certificate not accepted yet: no answer
    await learnLanAddresses();
    expect(probes).toHaveBeenCalledWith(`${SECURE}/v1/health`, expect.any(Object));
    expect(probes).not.toHaveBeenCalledWith(`${LAN}/v1/health`, expect.any(Object));
    const route = require('../../src/services/serverRoute');
    expect(route.certificateLink()).toBe(`${SECURE}/v1/health`);

    mockProbes({ [SECURE]: 'srv-1' }); // accepted
    await checkRoute();
    expect(getApiUrl()).toBe(SECURE);
    expect(route.certificateLink()).toBeNull();
  });

  it('an http page connects directly like the phone apps', async () => {
    openedAt('http:');
    mockAddresses([LAN]);
    mockProbes({ [LAN]: 'srv-1' });
    await learnLanAddresses();
    expect(getRouteMode()).toBe('direct');
    expect(getApiUrl()).toBe(LAN);
  });
});
