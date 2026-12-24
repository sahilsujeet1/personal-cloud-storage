import React, { useLayoutEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { Button } from './ui/Button';
import { TextField } from './ui/TextField';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';

interface TextPromptModalProps {
  visible: boolean;
  title: string;
  label: string;
  initialValue?: string;
  confirmLabel: string;
  loading?: boolean;
  error?: string | null;
  /** Pre-select the name without its extension (rename). */
  selectStem?: boolean;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

/** Cross-platform text prompt (Alert.prompt exists on iOS only). */
export const TextPromptModal: React.FC<TextPromptModalProps> = ({
  visible,
  title,
  label,
  initialValue = '',
  confirmLabel,
  loading = false,
  error,
  selectStem = false,
  onSubmit,
  onCancel,
}) => {
  const [value, setValue] = useState(initialValue);

  // Reset before paint, so text typed right after opening is never wiped
  useLayoutEffect(() => {
    if (visible) setValue(initialValue);
  }, [visible, initialValue]);

  const dot = initialValue.lastIndexOf('.');
  const selection = selectStem && dot > 0 ? { start: 0, end: dot } : undefined;
  const submit = () => value.trim() && onSubmit(value.trim());

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onCancel} testID="text-prompt">
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <Text style={styles.title}>{title}</Text>
          <TextField
            label={label}
            value={value}
            onChangeText={setValue}
            autoFocus
            selectTextOnFocus={!selection}
            selection={selection && value === initialValue ? selection : undefined}
            onSubmitEditing={submit}
            editable={!loading}
            testID="text-prompt-input"
          />
          {error ? (
            <Text style={styles.error} testID="text-prompt-error">
              {error}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            <Button title="Cancel" variant="secondary" onPress={onCancel} disabled={loading} style={styles.button} />
            <Button
              title={confirmLabel}
              onPress={submit}
              loading={loading}
              disabled={!value.trim()}
              testID="text-prompt-confirm"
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
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.lg,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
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
