import axios, { AxiosInstance } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Shared API client.
 * Base URL: EXPO_PUBLIC_API_URL (e.g. https://pcs.example.com/api), default local backend.
 */
export const API_URL: string =
  (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');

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
    if (error.response?.status === 401 && !isAuthCall) {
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
