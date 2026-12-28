import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getApiUrl, isLocalAddress } from '../services/api';
import { certificateLink, directBlockedByPage, getRouteMode, onRouteChange, RouteMode } from '../services/serverRoute';
import { colors, spacing } from '../theme';

const host = (url: string) => url.replace(/^https?:\/\//i, '').replace(/\/api$/i, '');

/** How the app reaches the server: directly on the Wi-Fi, or through the chosen address. */
export const ConnectionStatus = () => {
  const [mode, setMode] = useState<RouteMode>(getRouteMode());
  useEffect(() => onRouteChange(setMode), []);

  const url = getApiUrl();
  // The chosen address may itself be on the local network
  const direct = mode === 'direct' || isLocalAddress(url);
  const blocked = !direct && directBlockedByPage();
  const certificate = direct ? null : certificateLink();
  return (
    <View testID={`connection-${direct ? 'direct' : 'home'}`}>
      <View style={styles.row}>
        <Ionicons name={direct ? 'flash-outline' : 'globe-outline'} size={14} color={direct ? colors.success : colors.textMuted} />
        <Text style={styles.text} numberOfLines={1}>
          {!direct
            ? `Connected through ${host(url)}`
            : /^https?:\/\/(localhost|127\.)/i.test(url)
              ? `Direct connection to this computer (${host(url)})`
              : `Fast connection on this Wi-Fi (${host(url)})`}
        </Text>
      </View>
      {certificate && (
        <Text style={styles.note} testID="connection-certificate">
          On the same Wi-Fi as your computer? For the faster direct connection,{' '}
          <Text style={styles.link} onPress={() => Linking.openURL(certificate)} testID="connection-certificate-link">
            open its local address
          </Text>{' '}
          once, accept the certificate warning (the certificate is your computer's own), then come back to this tab.
        </Text>
      )}
      {blocked && (
        <Text style={styles.note} testID="connection-https-note">
          A direct Wi-Fi connection isn't possible from this https page (the browser blocks the computer's http address). Open the app from the computer's address on this network, or use the phone app.
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  text: {
    flex: 1,
    fontSize: 12,
    color: colors.textMuted,
  },
  link: {
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  note: {
    fontSize: 12,
    color: colors.textFaint,
    marginTop: 2,
    marginLeft: 14 + spacing.xs,
  },
});
