import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import userEvent from '@testing-library/user-event';
import LoginScreen from '../../src/screens/LoginScreen';
import * as authService from '../../src/services/auth.service';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../src/services/auth.service');
jest.mock('@react-navigation/native');
jest.mock('@react-native-async-storage/async-storage');

describe('LoginScreen', () => {
  const mockNavigate = jest.fn();
  const mockLoginService = authService.authService.login as jest.MockedFunction<typeof authService.authService.login>;

  beforeEach(() => {
    jest.clearAllMocks();
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      reset: jest.fn(),
    });
  });

  it('should validate email format before submit', async () => {
    render(<LoginScreen />);

    const emailInput = screen.getByPlaceholderText(/email/i);
    const submitButton = screen.getByRole('button', { name: /sign in|login/i });

    await userEvent.typeText(emailInput, 'invalid');
    fireEvent.press(submitButton);

    const errorMessage = screen.getByText(/invalid email/i);
    expect(errorMessage).toBeDefined();
    expect(mockLoginService).not.toHaveBeenCalled();
  });

  it('should call authService.login on valid input', async () => {
    const validEmail = 'test@example.com';
    const validPassword = 'Password123!';

    mockLoginService.mockResolvedValueOnce({
      token: 'jwt-token',
      refreshToken: 'refresh-token',
      expiresIn: 86400,
    });

    render(<LoginScreen />);

    const emailInput = screen.getByPlaceholderText(/email/i);
    const passwordInput = screen.getByPlaceholderText(/password/i);
    const submitButton = screen.getByRole('button', { name: /sign in|login/i });

    await userEvent.typeText(emailInput, validEmail);
    await userEvent.typeText(passwordInput, validPassword);
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(mockLoginService).toHaveBeenCalledWith(validEmail, validPassword);
    });
  });

  it('should store JWT in AsyncStorage on success', async () => {
    const validEmail = 'test@example.com';
    const validPassword = 'Password123!';
    const mockToken = 'jwt-token-12345';
    const mockRefreshToken = 'refresh-token-12345';

    mockLoginService.mockResolvedValueOnce({
      token: mockToken,
      refreshToken: mockRefreshToken,
      expiresIn: 86400,
    });

    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);

    render(<LoginScreen />);

    const emailInput = screen.getByPlaceholderText(/email/i);
    const passwordInput = screen.getByPlaceholderText(/password/i);
    const submitButton = screen.getByRole('button', { name: /sign in|login/i });

    await userEvent.typeText(emailInput, validEmail);
    await userEvent.typeText(passwordInput, validPassword);
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('authToken', mockToken);
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('refreshToken', mockRefreshToken);
    });
  });

  it('should navigate to DeviceList on success', async () => {
    const validEmail = 'test@example.com';
    const validPassword = 'Password123!';

    mockLoginService.mockResolvedValueOnce({
      token: 'jwt-token',
      refreshToken: 'refresh-token',
      expiresIn: 86400,
    });

    render(<LoginScreen />);

    const emailInput = screen.getByPlaceholderText(/email/i);
    const passwordInput = screen.getByPlaceholderText(/password/i);
    const submitButton = screen.getByRole('button', { name: /sign in|login/i });

    await userEvent.typeText(emailInput, validEmail);
    await userEvent.typeText(passwordInput, validPassword);
    fireEvent.press(submitButton);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('DeviceList');
    });
  });

  it('should display error message on login failure', async () => {
    const validEmail = 'test@example.com';
    const validPassword = 'WrongPassword123!';

    mockLoginService.mockRejectedValueOnce(new Error('Invalid credentials'));

    render(<LoginScreen />);

    const emailInput = screen.getByPlaceholderText(/email/i);
    const passwordInput = screen.getByPlaceholderText(/password/i);
    const submitButton = screen.getByRole('button', { name: /sign in|login/i });

    await userEvent.typeText(emailInput, validEmail);
    await userEvent.typeText(passwordInput, validPassword);
    fireEvent.press(submitButton);

    await waitFor(() => {
      const errorText = screen.getByText(/invalid credentials|login failed/i);
      expect(errorText).toBeDefined();
    });
  });

  it('should show loading state while submitting', async () => {
    const validEmail = 'test@example.com';
    const validPassword = 'Password123!';

    mockLoginService.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({
        token: 'jwt-token',
        refreshToken: 'refresh-token',
        expiresIn: 86400,
      }), 100))
    );

    render(<LoginScreen />);

    const emailInput = screen.getByPlaceholderText(/email/i);
    const passwordInput = screen.getByPlaceholderText(/password/i);
    const submitButton = screen.getByRole('button', { name: /sign in|login/i });

    await userEvent.typeText(emailInput, validEmail);
    await userEvent.typeText(passwordInput, validPassword);
    fireEvent.press(submitButton);

    const loadingIndicator = screen.getByTestId('login-loading-indicator');
    expect(loadingIndicator).toBeDefined();
  });

  it('should require both email and password to submit', async () => {
    render(<LoginScreen />);

    const submitButton = screen.getByRole('button', { name: /sign in|login/i });
    fireEvent.press(submitButton);

    const errorMessage = screen.getByText(/email and password required|both fields required/i);
    expect(errorMessage).toBeDefined();
    expect(mockLoginService).not.toHaveBeenCalled();
  });

  it('should mask password input', () => {
    render(<LoginScreen />);

    const passwordInput = screen.getByPlaceholderText(/password/i);
    expect(passwordInput.props.secureTextEntry).toBe(true);
  });
});
