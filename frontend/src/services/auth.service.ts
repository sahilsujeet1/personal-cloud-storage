import axios, { AxiosInstance } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface AuthResponse {
  token: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export class AuthService {
  private api: AxiosInstance;
  private baseURL = process.env.REACT_APP_API_URL || 'http://localhost:3000';

  constructor() {
    this.api = axios.create({
      baseURL: this.baseURL,
      timeout: 10000,
    });

    this.setupInterceptors();
  }

  private setupInterceptors(): void {
    this.api.interceptors.request.use(async (config) => {
      const token = await this.getStoredToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    this.api.interceptors.response.use(
      (response) => response,
      async (error) => {
        if (error.response?.status === 401) {
          await this.logout();
        }
        return Promise.reject(error);
      }
    );
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    const response = await this.api.post<AuthResponse>('/api/v1/auth/login', {
      email,
      password,
    });

    const { token, refreshToken, expiresIn } = response.data;

    await AsyncStorage.setItem('authToken', token);
    await AsyncStorage.setItem('refreshToken', refreshToken);
    await AsyncStorage.setItem('tokenExpiresAt', (Date.now() + expiresIn * 1000).toString());

    return { token, refreshToken, expiresIn };
  }

  async register(email: string, password: string, username: string): Promise<AuthResponse> {
    const response = await this.api.post<AuthResponse>('/api/v1/auth/register', {
      email,
      password,
      username,
    });

    const { token, refreshToken, expiresIn } = response.data;

    await AsyncStorage.setItem('authToken', token);
    await AsyncStorage.setItem('refreshToken', refreshToken);
    await AsyncStorage.setItem('tokenExpiresAt', (Date.now() + expiresIn * 1000).toString());

    return { token, refreshToken, expiresIn };
  }

  async refreshToken(): Promise<string> {
    const refreshToken = await AsyncStorage.getItem('refreshToken');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await this.api.post<AuthResponse>('/api/v1/auth/refresh', {
      refreshToken,
    });

    const { token, expiresIn } = response.data;

    await AsyncStorage.setItem('authToken', token);
    await AsyncStorage.setItem('tokenExpiresAt', (Date.now() + expiresIn * 1000).toString());

    return token;
  }

  async logout(): Promise<void> {
    await AsyncStorage.removeItem('authToken');
    await AsyncStorage.removeItem('refreshToken');
    await AsyncStorage.removeItem('tokenExpiresAt');
  }

  async getStoredToken(): Promise<string | null> {
    return await AsyncStorage.getItem('authToken');
  }

  async isTokenValid(): Promise<boolean> {
    const expiresAt = await AsyncStorage.getItem('tokenExpiresAt');
    if (!expiresAt) return false;
    return Date.now() < parseInt(expiresAt, 10);
  }
}

export const authService = new AuthService();
