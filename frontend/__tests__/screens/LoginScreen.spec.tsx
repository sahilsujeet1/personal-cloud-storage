import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import LoginScreen from '../../src/screens/LoginScreen';
import { authService } from '../../src/services/auth.service';

/**
 * SPEC 8.1: LoginScreen — sign in and sign up
 * On success the session listener in App switches screens, so the
 * screen itself only has to call authService.
 */
describe('LoginScreen', () => {
  const validEmail = 'user@example.com';
  const validPassword = 'SecurePass123!';

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  const fill = (email: string, password: string) => {
    fireEvent.changeText(screen.getByPlaceholderText('Email'), email);
    fireEvent.changeText(screen.getByPlaceholderText('Password'), password);
  };

  it('requires email and password', () => {
    render(<LoginScreen />);
    fireEvent.press(screen.getByText('Sign In'));
    expect(screen.getByText('Email and password required')).toBeTruthy();
  });

  it('validates email format', () => {
    render(<LoginScreen />);
    fill('invalid', validPassword);
    fireEvent.press(screen.getByText('Sign In'));
    expect(screen.getByText('Invalid email format')).toBeTruthy();
  });

  it('validates password length', () => {
    render(<LoginScreen />);
    fill(validEmail, 'short');
    fireEvent.press(screen.getByText('Sign In'));
    expect(screen.getByText('Password must be at least 8 characters')).toBeTruthy();
  });

  it('signs in with valid credentials', async () => {
    const login = jest
      .spyOn(authService, 'login')
      .mockResolvedValue({ token: 't', refreshToken: 'r', expiresIn: 60 });

    render(<LoginScreen />);
    fill(validEmail, validPassword);
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() => expect(login).toHaveBeenCalledWith(validEmail, validPassword));
  });

  it('shows the server error when sign in fails', async () => {
    jest.spyOn(authService, 'login').mockRejectedValue({
      response: { status: 401, data: { error: 'Invalid credentials', code: 'INVALID_CREDENTIALS' } },
    });

    render(<LoginScreen />);
    fill(validEmail, validPassword);
    fireEvent.press(screen.getByText('Sign In'));

    expect(await screen.findByText('Invalid credentials')).toBeTruthy();
  });

  it('creates an account in sign-up mode', async () => {
    const register = jest
      .spyOn(authService, 'register')
      .mockResolvedValue({ token: 't', refreshToken: 'r', expiresIn: 60 });

    render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('toggle-signup'));
    fill(validEmail, validPassword);
    fireEvent.press(screen.getByText('Create Account'));
    expect(screen.getByText('Username required')).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText('Username'), 'sahil');
    fireEvent.press(screen.getByText('Create Account'));

    await waitFor(() => expect(register).toHaveBeenCalledWith(validEmail, validPassword, 'sahil'));
  });
});
