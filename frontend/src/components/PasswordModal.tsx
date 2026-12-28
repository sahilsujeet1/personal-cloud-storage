import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './ui/Button';
import { TextField } from './ui/TextField';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';

interface PasswordModalProps {
  visible: boolean;
  fileName: string; // name of the computer being unlocked
  onVerify: (password: string) => void;
  onCancel: () => void;
  loading?: boolean;
  error?: string;
  title?: string;
  message?: string;
  placeholder?: string;
}

/** Asks for a device (or storage) password before its files can be opened. */
export const PasswordModal: React.FC<PasswordModalProps> = ({
  visible,
  fileName,
  onVerify,
  onCancel,
  loading = false,
  error,
  title,
  message = 'This computer is password protected. Enter its device password to see its files.',
  placeholder = 'Device password',
}) => {
  const [password, setPassword] = useState('');

  const handleVerify = () => {
    if (password.trim()) onVerify(password);
  };

  const handleCancel = () => {
    setPassword('');
    onCancel();
  };

  return (
    <Modal testID="password-modal" visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={handleCancel}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <View style={styles.icon}>
            <Ionicons name="lock-closed" size={26} color={colors.primary} />
          </View>
          <Text style={styles.title}>{title || `Unlock ${fileName}`}</Text>
          <Text style={styles.message}>{message}</Text>

          <TextField
            testID="password-input"
            placeholder={placeholder}
            icon="key-outline"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            editable={!loading}
            autoFocus
            onSubmitEditing={handleVerify}
          />

          {error ? (
            <View style={styles.error}>
              <Ionicons name="alert-circle" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.buttons}>
            <Button title="Cancel" variant="secondary" onPress={handleCancel} disabled={loading} style={styles.button} />
            <Button
              title="Unlock"
              loadingTitle="Checking…"
              onPress={handleVerify}
              loading={loading}
              disabled={!password.trim()}
              testID="password-verify-button"
              style={styles.button}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    flex: 1,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  button: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
});
