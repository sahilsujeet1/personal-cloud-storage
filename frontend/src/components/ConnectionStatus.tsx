import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getApiUrl } from '../services/api';
import { getRouteMode, onRouteChange, RouteMode } from '../services/serverRoute';
import { colors, spacing } from '../theme';

const host = (url: string) => url.replace(/^https?:\/\//i, '').replace(/\/api$/i, '');

/** Phones: how the app reaches the server — directly on the Wi-Fi, or through the chosen address. */
export const ConnectionStatus = () => {
  const [mode, setMode] = useState<RouteMode>(getRouteMode());
  useEffect(() => onRouteChange(setMode), []);
  if (Platform.OS === 'web') return null;

  const direct = mode === 'direct';
  return (
    <View style={styles.row} testID={`connection-${mode}`}>
      <Ionicons name={direct ? 'flash-outline' : 'globe-outline'} size={14} color={direct ? colors.success : colors.textMuted} />
      <Text style={styles.text} numberOfLines={1}>
        {direct ? `Fast connection on this Wi-Fi (${host(getApiUrl())})` : `Connected through ${host(getApiUrl())}`}
      </Text>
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
});
