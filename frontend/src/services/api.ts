import axios, { AxiosInstance } from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Shared API client.
 * Base URL: on phones, the server address saved on the sign-in screen (standalone
 * apps have no dev server to learn it from); else EXPO_PUBLIC_API_URL
 * (e.g. https://pcs.example.com/api). Otherwise:
 * - web: the backend on the host the page was opened from (port 3001), so
 *   http://<PC-IP>:19006 on another device on the Wi-Fi reaches http://<PC-IP>:3001
 * - Android/iOS dev (Expo Go / dev client): the dev machine's address from Expo
 */
function defaultApiUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:3001/api`;
  }
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (devHost) {
    return `http://${devHost}:3001/api`;
  }
  return 'http://localhost:3001/api';
}

const BUILT_IN_URL: string = (process.env.EXPO_PUBLIC_API_URL || defaultApiUrl()).replace(/\/+$/, '');
const SERVER_KEY = 'pcs.serverUrl';
let homeUrl = BUILT_IN_URL; // the address chosen (or built in)
let currentUrl = BUILT_IN_URL; // the address in use: home, or the same server on the local network
let savedServer = false;

/** The API base URL in use, e.g. http://192.168.1.20:3001/api (it can change on phones). */
export function getApiUrl(): string {
  return currentUrl;
}

/** The server address chosen on the sign-in screen (or built in), e.g. an internet address. */
export function getHomeUrl(): string {
  return homeUrl;
}

/** Sends requests to another address of the same server (see serverRoute.ts). */
export function setActiveApiUrl(url: string): void {
  applyServerUrl(url);
}

/** "192.168.1.20:3001" → "http://192.168.1.20:3001/api"; "https://pcs.example.com" → ".../api". */
export function normalizeServerUrl(input: string): string | null {
  let value = (input || '').trim().replace(/\/+$/, '');
  if (!value || /^[a-z]+:\/*$/i.test(value)) return null; // empty, or just "http://"
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  if (!/\/api$/i.test(value)) value = `${value}/api`;
  try {
    const parsed = new URL(value);
    return parsed.hostname ? value : null;
  } catch {
    return null;
  }
}

function applyServerUrl(url: string): void {
  currentUrl = url;
  api.defaults.baseURL = url;
}

/** Whether a server address is known (web: always, its own host; phones: saved, built in, or from the dev server). */
export function isServerConfigured(): boolean {
  return Platform.OS === 'web' || savedServer || !!process.env.EXPO_PUBLIC_API_URL || !!Constants.expoConfig?.hostUri;
}

/** Restores the server address saved on the sign-in screen (otherwise the built-in one). */
export async function loadServerUrl(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(SERVER_KEY);
    if (saved) {
      savedServer = true;
      homeUrl = saved;
      applyServerUrl(saved);
    }
  } catch {
    // keep the built-in address
  }
}

/** Web pages opened over https can't call http addresses (the browser blocks "mixed content"). */
export function blockedByPage(url: string): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.protocol === 'https:' && /^http:\/\//i.test(url);
}

/** Addresses on a local network (LAN, this computer). */
export function isLocalAddress(url: string): boolean {
  return /^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost[:/])/i.test(url);
}

/** Is there a PCS server at this address? (its public health check, GET /v1/health) */
export async function checkServer(url: string): Promise<boolean> {
  try {
    const res = await axios.get(`${url}/v1/health`, { timeout: 8000, validateStatus: () => true });
    if (res.status === 200) return res.data?.status === 'ok';
    if (res.status !== 404) return false;
    // Servers from before the health check: an unauthenticated call that must answer 401
    const old = await axios.get(`${url}/v1/auth/me`, { timeout: 8000, validateStatus: () => true });
    return old.status === 401 || old.status === 200;
  } catch {
    return false;
  }
}

/** Saves and uses a server address. @throws Error when it isn't a valid address */
export async function setServerUrl(input: string): Promise<string> {
  const url = normalizeServerUrl(input);
  if (!url) throw new Error('Enter an address like 192.168.1.20:3001 or https://pcs.example.com');
  homeUrl = url;
  applyServerUrl(url);
  savedServer = true;
  try {
    await AsyncStorage.setItem(SERVER_KEY, url);
  } catch {
    // used for this session even if it can't be saved
  }
  return url;
}

export function resetServerUrlForTests(): void {
  savedServer = false;
  homeUrl = BUILT_IN_URL;
  applyServerUrl(BUILT_IN_URL);
  networkErrorHandler = null;
}

export const TOKEN_KEY = 'authToken';

type UnauthorizedListener = () => void;
let onUnauthorized: UnauthorizedListener | null = null;

export function setUnauthorizedListener(listener: UnauthorizedListener | null): void {
  onUnauthorized = listener;
}

/** Renews an expired access token (phone apps); resolves null when it can't. */
type TokenRefresher = () => Promise<string | null>;
let tokenRefresher: TokenRefresher | null = null;
let refreshing: Promise<string | null> | null = null;

export function setTokenRefresher(refresher: TokenRefresher | null): void {
  tokenRefresher = refresher;
}

/** Gets a request that got no response (unreachable address); may retry it elsewhere. */
type NetworkErrorHandler = (error: any) => Promise<any | null>;
let networkErrorHandler: NetworkErrorHandler | null = null;

export function setNetworkErrorHandler(handler: NetworkErrorHandler | null): void {
  networkErrorHandler = handler;
}

export const api: AxiosInstance = axios.create({ baseURL: BUILT_IN_URL, timeout: 30000 });

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // No response at all (not a cancel): the address may be unreachable, e.g. the
    // phone left the Wi-Fi of a direct connection
    if (!error.response && !axios.isCancel(error) && networkErrorHandler) {
      const retried = await networkErrorHandler(error);
      if (retried) return retried;
    }
    const isAuthCall = String(error.config?.url || '').startsWith('/v1/auth/');
    // Only a request that carried a token can mean "session expired". Anonymous
    // requests (e.g. opening an invite-only share link signed out) also get 401,
    // and treating those as a logout caused an endless sign-out/reload loop.
    const sentToken = !!error.config?.headers?.Authorization;
    if (error.response?.status === 401 && !isAuthCall && sentToken) {
      // An expired access token: renew it once (requests failing together share one renewal)
      if (errorCode(error) === 'TOKEN_EXPIRED' && tokenRefresher && !error.config.__pcsRenewed) {
        refreshing = refreshing || tokenRefresher().finally(() => (refreshing = null));
        if (await refreshing) return api.request({ ...error.config, __pcsRenewed: true });
      }
      onUnauthorized?.();
    }
    return Promise.reject(error);
  }
);

/** Human-readable message from an API error. */
export function errorMessage(err: any, fallback: string): string {
  const data = err?.response?.data;
  const message = data?.error || data?.message;
  if (Array.isArray(message)) return message.join(', ');
  if (typeof message === 'string') return message;
  if (err?.code === 'ERR_NETWORK') return 'Cannot reach the server';
  return fallback;
}

/** Machine-readable error code from an API error, e.g. DEVICE_OFFLINE. */
export function errorCode(err: any): string | undefined {
  return err?.response?.data?.code;
}
