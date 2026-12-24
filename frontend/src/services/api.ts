import axios, { AxiosInstance } from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Shared API client.
 * Base URL: EXPO_PUBLIC_API_URL (e.g. https://pcs.example.com/api); required for
 * release Android/iOS builds. Otherwise:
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

export const API_URL: string = (process.env.EXPO_PUBLIC_API_URL || defaultApiUrl()).replace(/\/+$/, '');

export const TOKEN_KEY = 'authToken';

type UnauthorizedListener = () => void;
let onUnauthorized: UnauthorizedListener | null = null;

export function setUnauthorizedListener(listener: UnauthorizedListener | null): void {
  onUnauthorized = listener;
}

export const api: AxiosInstance = axios.create({ baseURL: API_URL, timeout: 30000 });

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthCall = String(error.config?.url || '').startsWith('/v1/auth/');
    // Only a request that carried a token can mean "session expired". Anonymous
    // requests (e.g. opening an invite-only share link signed out) also get 401,
    // and treating those as a logout caused an endless sign-out/reload loop.
    const sentToken = !!error.config?.headers?.Authorization;
    if (error.response?.status === 401 && !isAuthCall && sentToken) {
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
