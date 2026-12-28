import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { api, setTokenRefresher, setUnauthorizedListener, TOKEN_KEY } from './api';

/**
 * Sign-in sessions.
 * - Web: a session lasts one hour (no refresh token). The app signs out when it
 *   ends — at the deadline, or as soon as the tab is back in front — and the
 *   sign-in screen says why.
 * - Phone apps: a 24-hour access token renewed with the refresh token (7 days).
 * - Signing out ends the session on the server too (its tokens stop working).
 */

export interface AuthResponse {
  token: string;
  refreshToken?: string; // phone apps only
  expiresIn: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

type SessionListener = (token: string | null) => void;
export type SignOutReason = 'expired' | null;

const REFRESH_KEY = 'refreshToken';
const EXPIRES_KEY = 'tokenExpiresAt';
const DEFAULT_EXPIRES_IN = 3600;
/** The web app gets short sessions; phone apps long ones with a refresh token. */
const CLIENT = Platform.OS === 'web' ? 'web' : 'app';
const MAX_TIMER_MS = 2_147_483_647; // setTimeout's limit (~24.8 days)

export class AuthService {
  private listeners = new Set<SessionListener>();
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private signOutReason: SignOutReason = null;

  constructor() {
    // A request with our token was refused: the session expired or was ended
    setUnauthorizedListener(() => {
      void this.logout('expired');
    });
    // Phone apps renew an expired access token once before giving up
    setTokenRefresher(() => this.refreshToken().catch(() => null));
  }

  /** Subscribe to sign-in / sign-out. Returns an unsubscribe function. */
  onSessionChange(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/v1/auth/login', { email, password, client: CLIENT });
    await this.storeSession(response.data);
    return response.data;
  }

  async register(email: string, password: string, username: string): Promise<AuthResponse> {
    const response = await api.post<{ token: string; refreshToken?: string; expiresIn?: number }>('/v1/auth/register', {
      email,
      password,
      username,
      client: CLIENT,
    });
    const session = { ...response.data, expiresIn: response.data.expiresIn ?? DEFAULT_EXPIRES_IN };
    await this.storeSession(session);
    return session;
  }

  /** A new access token for the same session (phone apps). @returns null without a refresh token */
  async refreshToken(): Promise<string | null> {
    const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return null;
    const response = await api.post<AuthResponse>('/v1/auth/refresh', { refreshToken });
    const { token, expiresIn } = response.data;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    await AsyncStorage.setItem(EXPIRES_KEY, (Date.now() + expiresIn * 1000).toString());
    this.watchExpiry();
    return token;
  }

  /** The user signs out: end the session on the server too, then forget it here. */
  async signOut(): Promise<void> {
    // Tell the server in the background (briefly): signing out must work right away even
    // when the server can't be reached (e.g. after switching to another network)
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) {
      api.post('/v1/auth/logout', {}, { timeout: 5000, headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    await this.logout();
  }

  /** Forgets the session on this device (`reason`: shown on the sign-in screen). */
  async logout(reason: SignOutReason = null): Promise<void> {
    clearTimeout(this.expiryTimer);
    const hadSession = !!(await AsyncStorage.getItem(TOKEN_KEY));
    await AsyncStorage.removeItem(TOKEN_KEY);
    await AsyncStorage.removeItem(REFRESH_KEY);
    await AsyncStorage.removeItem(EXPIRES_KEY);
    if (hadSession || !reason) this.signOutReason = reason;
    this.notify(null);
  }

  /** Why the last sign-out happened (read once by the sign-in screen). */
  takeSignOutReason(): SignOutReason {
    const reason = this.signOutReason;
    this.signOutReason = null;
    return reason;
  }

  async getStoredToken(): Promise<string | null> {
    return await AsyncStorage.getItem(TOKEN_KEY);
  }

  async isTokenValid(): Promise<boolean> {
    const expiresAt = await AsyncStorage.getItem(EXPIRES_KEY);
    if (!expiresAt) return false;
    return Date.now() < parseInt(expiresAt, 10);
  }

  /**
   * Signs out when the web session ends (phone apps renew instead). Call after
   * restoring a session; runs by itself after signing in.
   */
  watchExpiry(): void {
    clearTimeout(this.expiryTimer);
    void AsyncStorage.getItem(EXPIRES_KEY).then((value) => {
      if (!value || CLIENT !== 'web') return;
      const left = parseInt(value, 10) - Date.now();
      this.expiryTimer = setTimeout(() => void this.checkExpiry(), Math.min(Math.max(left, 0), MAX_TIMER_MS));
    });
  }

  /** Web: sign out if the session has ended (background tabs may have delayed the timer). */
  async checkExpiry(): Promise<void> {
    if (CLIENT !== 'web' || !(await this.getStoredToken())) return;
    if (!(await this.isTokenValid())) await this.logout('expired');
    else this.watchExpiry();
  }

  private async storeSession({ token, refreshToken, expiresIn }: AuthResponse): Promise<void> {
    await AsyncStorage.setItem(TOKEN_KEY, token);
    if (refreshToken) await AsyncStorage.setItem(REFRESH_KEY, refreshToken);
    else await AsyncStorage.removeItem(REFRESH_KEY);
    await AsyncStorage.setItem(EXPIRES_KEY, (Date.now() + expiresIn * 1000).toString());
    this.signOutReason = null;
    this.watchExpiry();
    this.notify(token);
  }

  private notify(token: string | null): void {
    this.listeners.forEach((listener) => listener(token));
  }
}

export const authService = new AuthService();
