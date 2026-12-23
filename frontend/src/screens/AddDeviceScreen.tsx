import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { deviceService } from '../services/device.service';
import { errorMessage } from '../services/api';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { colors, radius, shadow, spacing } from '../theme';

const CODE_PATTERN = /^[BCDFGHJKMNPQRSTVWXYZ23456789]{6}$/;

const STEPS = [
  { title: 'Start the PCS agent', detail: 'On the computer whose drives you want online, run: npm run agent' },
  { title: 'Find the pairing code', detail: 'The agent shows a 6-character code, valid for 60 minutes.' },
  { title: 'Enter it below', detail: 'The computer appears in My Devices as soon as you confirm.' },
];

/** Pair a PC using the code printed by its PCS agent. */
const AddDeviceScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async (): Promise<void> => {
    const normalized = code.trim().toUpperCase();
    if (!CODE_PATTERN.test(normalized)) {
      setError('Enter the 6-character code shown by the PCS agent');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await deviceService.confirmPairing(normalized, name, password);
      navigation.goBack();
    } catch (err: any) {
      setError(errorMessage(err, 'Could not add the device'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.column}>
        <Text style={styles.title}>Add a computer</Text>
        <Text style={styles.subtitle}>Pair a Windows, macOS or Linux computer to reach its drives from anywhere.</Text>

        <View style={styles.card}>
          {STEPS.map((step, index) => (
            <View key={step.title} style={[styles.step, index < STEPS.length - 1 && styles.stepDivider]}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>{index + 1}</Text>
              </View>
              <View style={styles.stepText}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepDetail}>{step.detail}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Pairing code</Text>
          <TextInput
            style={[styles.codeInput, error ? styles.codeInputError : null]}
            value={code}
            onChangeText={(text) => {
              setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, ''));
              setError('');
            }}
            placeholder="X7K9M2"
            placeholderTextColor={colors.border}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            editable={!loading}
            onSubmitEditing={handleConfirm}
            testID="pairing-code-input"
          />
          {error ? (
            <View style={styles.error} testID="add-device-error">
              <Ionicons name="alert-circle" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.optional}>
            <TextField
              label="Name (optional)"
              icon="desktop-outline"
              value={name}
              onChangeText={setName}
              placeholder="Defaults to the computer's name"
              editable={!loading}
            />
            <TextField
              label="Device password (optional)"
              icon="key-outline"
              value={password}
              onChangeText={setPassword}
              placeholder="Asked each session before opening files"
              secureTextEntry
              editable={!loading}
            />
          </View>

          <Button
            title="Add device"
            loadingTitle="Adding…"
            icon="link"
            onPress={handleConfirm}
            loading={loading}
            disabled={code.length === 0}
            testID="confirm-pairing-button"
          />
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  column: {
    width: '100%',
    maxWidth: 520,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow,
  },
  step: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  stepDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepNumberText: {
    color: colors.primary,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  stepDetail: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.sm,
  },
  codeInput: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  codeInputError: {
    borderColor: colors.danger,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    flex: 1,
  },
  optional: {
    marginTop: spacing.xl,
  },
});

export default AddDeviceScreen;
