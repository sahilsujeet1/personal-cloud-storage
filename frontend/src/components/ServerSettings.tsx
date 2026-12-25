import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { blockedByPage, checkServer, getHomeUrl, isServerConfigured, normalizeServerUrl, setServerUrl } from '../services/api';
import { checkRoute } from '../services/serverRoute';
import { Button } from './ui/Button';
import { TextField } from './ui/TextField';
import { colors, radius, spacing } from '../theme';

const display = (apiUrl: string) => apiUrl.replace(/\/api$/i, '');

/**
 * Which PCS server to use (phones and web) — the computer running the backend on the
 * Wi-Fi (e.g. 192.168.1.20:3001) or its internet address (e.g. a Cloudflare URL).
 * Open until a server is set; then a summary with "Change".
 */
export const ServerSettings = ({ onChanged }: { onChanged?: () => void }) => {
  const [editing, setEditing] = useState(!isServerConfigured());
  const [value, setValue] = useState(isServerConfigured() ? display(getHomeUrl()) : '');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  const connect = async () => {
    const url = normalizeServerUrl(value);
    if (!url) {
      setError('Enter an address like 192.168.1.20:3001 or https://pcs.example.com');
      return;
    }
    if (blockedByPage(url)) {
      setError('This page was opened over https, so the browser blocks http addresses. Enter the server’s https address (e.g. its Cloudflare address).');
      return;
    }
    setChecking(true);
    setError('');
    try {
      if (!(await checkServer(url))) {
        setError(`No PCS server answered at ${display(url)}. Check the address, that the backend is running, and that the phone is on the same Wi-Fi.`);
        return;
      }
      await setServerUrl(url);
      void checkRoute(); // a direct Wi-Fi address belongs to the previous server
      setEditing(false);
      onChanged?.();
    } finally {
      setChecking(false);
    }
  };

  if (!editing) {
    return (
      <View style={styles.summary} testID="server-summary">
        <Ionicons name="server-outline" size={16} color={colors.textMuted} />
        <Text style={styles.summaryText} numberOfLines={1}>
          Server: {display(getHomeUrl())}
        </Text>
        <Pressable onPress={() => setEditing(true)} hitSlop={8} testID="server-change">
          <Text style={styles.link}>Change</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card} testID="server-settings">
      <Text style={styles.title}>Connect to your PCS server</Text>
      <Text style={styles.help}>
        The address of the computer running the PCS backend — on the same Wi-Fi, e.g. 192.168.1.20:3001 — or its internet address.
      </Text>
      <TextField
        label="Server address"
        icon="server-outline"
        value={value}
        onChangeText={(text) => {
          setValue(text);
          setError('');
        }}
        placeholder="192.168.1.20:3001"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        onSubmitEditing={connect}
        testID="server-input"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Connect" loadingTitle="Checking…" icon="link" onPress={connect} loading={checking} testID="server-connect" />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  help: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  summaryText: {
    flex: 1,
    fontSize: 13,
    color: colors.textMuted,
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
});
