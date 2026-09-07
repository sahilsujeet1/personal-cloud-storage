/**
 * Auth Module Types
 * TypeScript interfaces for authentication module
 */

export interface User {
  id: string;
  email: string;
  username: string;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
}

export interface UserWithPassword extends User {
  password_hash: string;
}

export interface Session {
  id: string;
  user_id: string;
  device_id?: string;
  session_data: Record<string, any>;
  ip_address: string;
  user_agent?: string;
  created_at: Date;
  expires_at: Date;
}

export interface TokenPayload {
  sub: string; // subject (user ID)
  email?: string;
  iat: number; // issued at
  exp: number; // expiration
}

export interface RegisterRequest {
  email: string;
  password: string;
  username: string;
}

export interface RegisterResponse {
  userId: string;
  email: string;
  username: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface RefreshTokenResponse {
  token: string;
  expiresIn: number;
}

export interface PasswordResetRequest {
  email: string;
}

export interface PasswordResetConfirmRequest {
  resetToken: string;
  newPassword: string;
}
