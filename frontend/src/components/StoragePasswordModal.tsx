import React, { useLayoutEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AffectedShare } from '../services/storage.service';
import { sharingService } from '../services/sharing.service';
import { errorMessage } from '../services/api';
import { Button } from './ui/Button';
import { TextField } from './ui/TextField';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';

const MIN_LENGTH = 4;

interface StoragePasswordModalProps {
  visible: boolean;
  storageName: string;
  isProtected: boolean;
  /** password '' removes it; returns links that were shared before (they keep working until stopped) */
  onSubmit: (password: string, currentPassword?: string) => Promise<AffectedShare[]>;
  onClose: (changed: boolean) => void;
}

/** Set, change or remove a storage password. */
export const StoragePasswordModal: React.FC<StoragePasswordModalProps> = ({ visible, storageName, isProtected, onSubmit, onClose }) => {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [affected, setAffected] = useState<AffectedShare[] | null>(null);
  const [revoked, setRevoked] = useState(false);

  useLayoutEffect(() => {
    if (!visible) return;
    setCurrent('');
    setPassword('');
    setConfirm('');
    setError('');
    setAffected(null);
    setRevoked(false);
  }, [visible]);

  const submit = async (remove = false) => {
    if (!remove) {
      if (password.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters`);
      if (password !== confirm) return setError('The passwords don’t match');
    }
    if (isProtected && !current) return setError('Enter the current password');
    setBusy(true);
    setError('');
    try {
      const shares = await onSubmit(remove ? '' : password, isProtected ? current : undefined);
      if (shares.length) setAffected(shares);
      else onClose(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not change the password'));
    } finally {
      setBusy(false);
    }
  };

  const revokeAll = async () => {
    setBusy(true);
    try {
      await Promise.all((affected || []).map((s) => sharingService.revoke(s.id)));
      setRevoked(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not stop sharing'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={() => onClose(!!affected)} testID="storage-password-modal">
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <View style={styles.icon}>
            <Ionicons name="lock-closed" size={24} color={colors.primary} />
          </View>

          {affected ? (
            <>
              <Text style={styles.title}>Password set</Text>
              <Text style={styles.message}>
                {revoked
                  ? 'Those links no longer work.'
                  : `${affected.length} link${affected.length > 1 ? 's' : ''} shared from ${storageName} still work${affected.length > 1 ? '' : 's'} without the password:`}
              </Text>
              {!revoked &&
                affected.slice(0, 5).map((s) => (
                  <Text key={s.id} style={styles.shareRow} numberOfLines={1}>
                    • {s.title} ({s.access === 'anyone' ? 'anyone with the link' : 'invited people'})
                  </Text>
                ))}
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.buttons}>
                {!revoked && (
                  <Button title="Stop sharing them" variant="danger" onPress={revokeAll} loading={busy} style={styles.button} testID="revoke-affected" />
                )}
                <Button title={revoked ? 'Done' : 'Keep them'} variant="secondary" onPress={() => onClose(true)} disabled={busy} style={styles.button} />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>{isProtected ? 'Change password' : 'Protect with a password'}</Text>
              <Text style={styles.message}>
                {isProtected
                  ? `Change or remove the password of ${storageName}.`
                  : `${storageName} will ask for this password before its files can be opened, on every device.`}
              </Text>
              {isProtected && (
                <TextField label="Current password" icon="key-outline" secureTextEntry value={current} onChangeText={setCurrent} editable={!busy} testID="storage-current-password" />
              )}
              <TextField label={isProtected ? 'New password' : 'Password'} icon="lock-closed-outline" secureTextEntry value={password} onChangeText={setPassword} editable={!busy} autoFocus={!isProtected} testID="storage-new-password" />
              <TextField label="Confirm password" icon="lock-closed-outline" secureTextEntry value={confirm} onChangeText={setConfirm} editable={!busy} onSubmitEditing={() => submit()} testID="storage-confirm-password" />
              {error ? <Text style={styles.error} testID="storage-password-error">{error}</Text> : null}
              <View style={styles.buttons}>
                <Button title="Cancel" variant="secondary" onPress={() => onClose(false)} disabled={busy} style={styles.button} />
                <Button title="Save" loadingTitle="Saving…" onPress={() => submit()} loading={busy} style={styles.button} testID="storage-password-save" />
              </View>
              {isProtected && (
                <Button title="Remove password" variant="ghost" icon="lock-open-outline" onPress={() => submit(true)} disabled={busy} testID="storage-password-remove" />
              )}
            </>
          )}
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
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
    marginBottom: spacing.lg,
  },
  shareRow: {
    fontSize: 14,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  button: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
});
