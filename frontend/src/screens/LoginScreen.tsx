import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { authService } from '../services/auth.service';
import { errorMessage, isServerConfigured } from '../services/api';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { ServerSettings } from '../components/ServerSettings';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

const LoginScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [serverEditing, setServerEditing] = useState(!isServerConfigured()); // TV focus: the server form first, else Sign in
  const [loading, setLoading] = useState(false);
  // Signed out because the session ended: say why
  const [error, setError] = useState(() =>
    authService.takeSignOutReason() === 'expired'
      ? Platform.OS === 'web'
        ? 'For your security you were signed out after 1 hour. Sign in again.'
        : 'Your session ended. Sign in again.'
      : ''
  );

  const validateEmail = (emailStr: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStr);

  const handleSubmit = async (): Promise<void> => {
    setError('');

    if (!email.trim() || !password.trim()) {
      setError('Email and password required');
      return;
    }
    if (!validateEmail(email.trim())) {
      setError('Invalid email format');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (isSignUp && !username.trim()) {
      setError('Username required');
      return;
    }

    // On success App switches to the signed-in screens via authService.onSessionChange
    try {
      setLoading(true);
      if (isSignUp) {
        await authService.register(email.trim(), password, username.trim());
      } else {
        await authService.login(email.trim(), password);
      }
    } catch (err: any) {
      const message = errorMessage(err, isSignUp ? 'Could not create account' : 'Invalid credentials');
      setError(message);
      if (Platform.OS !== 'web') {
        Alert.alert(isSignUp ? 'Sign Up Failed' : 'Login Failed', message);
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setIsSignUp(!isSignUp);
    setError('');
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.page, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <Image source={require('../../assets/icon.png')} style={styles.logoImage} accessibilityLabel="PCS logo" />
          <Text style={styles.appName}>PCS</Text>
          <Text style={styles.tagline}>Personal Cloud Storage</Text>
        </View>

        {/* Phone apps choose their server; the web app always uses the one it was opened from */}
        <ServerSettings onChanged={() => setError('')} onEditing={setServerEditing} />

        <View style={styles.card}>
          <Text style={styles.heading}>{isSignUp ? 'Create your account' : 'Welcome back'}</Text>
          <Text style={styles.subheading}>
            {isSignUp ? 'Reach the drives on your computers from anywhere.' : 'Sign in to reach your computers.'}
          </Text>

          {error ? (
            <View style={styles.error} accessibilityRole="alert">
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <TextField
            label="Email"
            icon="mail-outline"
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            editable={!loading}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
          />

          {isSignUp && (
            <TextField
              label="Username"
              icon="person-outline"
              placeholder="Username"
              value={username}
              onChangeText={setUsername}
              editable={!loading}
              autoCapitalize="none"
              autoCorrect={false}
            />
          )}

          <TextField
            label="Password"
            icon="lock-closed-outline"
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            editable={!loading}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={handleSubmit}
            hint={isSignUp ? 'At least 8 characters, with upper & lower case, a number and a symbol.' : undefined}
          />

          <Button
            title={isSignUp ? 'Create Account' : 'Sign In'}
            loadingTitle={isSignUp ? 'Creating account…' : 'Signing in…'}
            onPress={handleSubmit}
            loading={loading}
            testID="login-button"
            preferredFocus={!serverEditing}
            style={styles.submit}
          />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {isSignUp ? 'Already have an account? ' : "Don't have an account? "}
          </Text>
          <Pressable style={({ focused }) => tvFocus(focused)} disabled={loading} onPress={toggleMode} testID="toggle-signup" hitSlop={8}>
            <Text style={styles.link}>{isSignUp ? 'Sign In' : 'Sign Up'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  logoImage: {
    width: 68,
    height: 68,
    borderRadius: 18,
  },
  page: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  brand: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  appName: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: 1,
  },
  tagline: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: 2,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    ...shadow,
  },
  heading: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  subheading: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 14,
  },
  submit: {
    marginTop: spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  footerText: {
    fontSize: 14,
    color: colors.textMuted,
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
});

export default LoginScreen;
