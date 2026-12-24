import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, setUnauthorizedListener, TOKEN_KEY } from './api';

export interface AuthResponse {
  token: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

type SessionListener = (token: string | null) => void;

const DEFAULT_EXPIRES_IN = 86400;

export class AuthService {
  private listeners = new Set<SessionListener>();

  constructor() {
    setUnauthorizedListener(() => {
      void this.logout();
    });
  }

  /** Subscribe to sign-in / sign-out. Returns an unsubscribe function. */
  onSessionChange(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/v1/auth/login', { email, password });
    await this.storeSession(response.data);
    return response.data;
  }

  async register(email: string, password: string, username: string): Promise<AuthResponse> {
    const response = await api.post<{ token: string; refreshToken: string }>('/v1/auth/register', {
      email,
      password,
      username,
    });
    const session = { ...response.data, expiresIn: DEFAULT_EXPIRES_IN };
    await this.storeSession(session);
    return session;
  }

  async refreshToken(): Promise<string> {
    const refreshToken = await AsyncStorage.getItem('refreshToken');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await api.post<AuthResponse>('/v1/auth/refresh', { refreshToken });
    const { token, expiresIn } = response.data;

    await AsyncStorage.setItem(TOKEN_KEY, token);
    await AsyncStorage.setItem('tokenExpiresAt', (Date.now() + expiresIn * 1000).toString());

    return token;
  }

  async logout(): Promise<void> {
    await AsyncStorage.removeItem(TOKEN_KEY);
    await AsyncStorage.removeItem('refreshToken');
    await AsyncStorage.removeItem('tokenExpiresAt');
    this.notify(null);
  }

  async getStoredToken(): Promise<string | null> {
    return await AsyncStorage.getItem(TOKEN_KEY);
  }

  async isTokenValid(): Promise<boolean> {
    const expiresAt = await AsyncStorage.getItem('tokenExpiresAt');
    if (!expiresAt) return false;
    return Date.now() < parseInt(expiresAt, 10);
  }

  private async storeSession({ token, refreshToken, expiresIn }: AuthResponse): Promise<void> {
    await AsyncStorage.setItem(TOKEN_KEY, token);
    await AsyncStorage.setItem('refreshToken', refreshToken);
    await AsyncStorage.setItem('tokenExpiresAt', (Date.now() + expiresIn * 1000).toString());
    this.notify(token);
  }

  private notify(token: string | null): void {
    this.listeners.forEach((listener) => listener(token));
  }
}

export const authService = new AuthService();
