import React, { useState } from 'react';
import {
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { deviceService } from '../services/device.service';
import { errorMessage } from '../services/api';

const CODE_PATTERN = /^[BCDFGHJKMNPQRSTVWXYZ23456789]{6}$/;

/**
 * Pair a PC: the PCS agent running on it prints a 6-character code.
 */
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
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Add a computer</Text>
      <Text style={styles.help}>
        1. Install and start the PCS agent on the computer whose drives you want online.{'\n'}
        2. It shows a pairing code. Enter it below.
      </Text>

      {error ? <Text style={styles.error} testID="add-device-error">{error}</Text> : null}

      <Text style={styles.label}>Pairing code</Text>
      <TextInput
        style={[styles.input, styles.codeInput]}
        value={code}
        onChangeText={(text) => setCode(text.toUpperCase())}
        placeholder="e.g. X7K9M2"
        placeholderTextColor="#bbb"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
        editable={!loading}
        testID="pairing-code-input"
      />

      <Text style={styles.label}>Name (optional)</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="Defaults to the computer's name"
        placeholderTextColor="#bbb"
        editable={!loading}
      />

      <Text style={styles.label}>Device password (optional)</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        placeholder="Required each session to open its files"
        placeholderTextColor="#bbb"
        secureTextEntry
        editable={!loading}
      />

      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleConfirm}
        disabled={loading}
        testID="confirm-pairing-button"
      >
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Add device</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: '#f5f5f5',
    flexGrow: 1,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#333',
    marginBottom: 8,
  },
  help: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginBottom: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#555',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    marginBottom: 16,
  },
  codeInput: {
    fontSize: 24,
    letterSpacing: 6,
    textAlign: 'center',
    fontWeight: '700',
  },
  error: {
    color: '#d32f2f',
    marginBottom: 12,
  },
  button: {
    backgroundColor: '#1976d2',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default AddDeviceScreen;
