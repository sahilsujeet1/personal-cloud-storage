import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';

interface PasswordModalProps {
  visible: boolean;
  fileName: string;
  onVerify: (password: string) => void;
  onCancel: () => void;
  loading?: boolean;
  error?: string;
}

export const PasswordModal: React.FC<PasswordModalProps> = ({
  visible,
  fileName,
  onVerify,
  onCancel,
  loading = false,
  error,
}) => {
  const [password, setPassword] = useState('');

  const handleVerify = () => {
    if (password.trim()) {
      onVerify(password);
    }
  };

  const handleCancel = () => {
    setPassword('');
    onCancel();
  };

  return (
    <Modal
      testID="password-modal"
      visible={visible}
      transparent
      animationType="fade"
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.overlay}>
          <View style={styles.container}>
            <Text style={styles.title}>Password Required</Text>
            <Text style={styles.message}>
              The file "{fileName}" is password protected. Enter the password to download.
            </Text>

            <TextInput
              testID="password-input"
              placeholder="Enter password"
              placeholderTextColor="#999"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              editable={!loading}
            />

            {error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.buttons}>
              <TouchableOpacity
                onPress={handleCancel}
                style={[styles.button, styles.cancelButton]}
                disabled={loading}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="password-verify-button"
                onPress={handleVerify}
                style={[styles.button, styles.verifyButton]}
                disabled={loading || !password.trim()}
              >
                <Text style={styles.verifyButtonText}>
                  {loading ? 'Verifying...' : 'Verify'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    width: '85%',
    maxWidth: 350,
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  message: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
    lineHeight: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#333',
    marginBottom: 12,
  },
  error: {
    fontSize: 12,
    color: '#d32f2f',
    marginBottom: 12,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 6,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: '#f0f0f0',
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  verifyButton: {
    backgroundColor: '#0066cc',
  },
  verifyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: 'white',
  },
});
