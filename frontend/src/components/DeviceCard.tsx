import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Device } from '../services/device.service';
import { colors, radius, shadow, spacing } from '../theme';
import { isTV, tvFocus, tvFocusWide } from '../tv';

interface DeviceCardProps {
  device: Device;
  onPress: () => void;
  onRemove: () => void;
  /** TV: the remote starts here when the screen opens (the first item). */
  preferredFocus?: boolean;
}

const OS: Record<Device['type'], { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  WINDOWS: { label: 'Windows', icon: 'logo-windows' },
  MACOS: { label: 'macOS', icon: 'logo-apple' },
  LINUX: { label: 'Linux', icon: 'logo-tux' },
};

function formatLastSeen(lastSeenAt: string): string {
  const diffMins = Math.floor((Date.now() - new Date(lastSeenAt).getTime()) / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(lastSeenAt).toLocaleDateString();
}

const DeviceCard: React.FC<DeviceCardProps> = ({ device, onPress, onRemove, preferredFocus }) => {
  const isOnline = device.status === 'online';
  const os = OS[device.type] || OS.WINDOWS;

  return (
    <Pressable
      hasTVPreferredFocus={isTV && preferredFocus}
      onPress={onPress}
      onLongPress={onRemove}
      testID={`device-button-${device.id}`}
      style={({ pressed, focused }) => [styles.card, pressed && styles.pressed, tvFocusWide(focused)]}
    >
      <View style={[styles.osTile, isOnline ? styles.osTileOnline : styles.osTileOffline]}>
        <Ionicons name={os.icon} size={26} color={isOnline ? colors.primary : colors.textFaint} />
      </View>

      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {device.name}
          </Text>
          {device.isPasswordProtected && (
            <Ionicons name="lock-closed" size={14} color={colors.textMuted} style={styles.lock} />
          )}

        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {os.label} ·{' '}
          {device.isHost && (
            <Text style={styles.hostText} testID={`device-host-${device.id}`}>
              This server ·{' '}
            </Text>
          )}
          {isOnline ? 'Connected now' : device.lastSeenAt ? `Last seen ${formatLastSeen(device.lastSeenAt)}` : 'Never connected'}
        </Text>
      </View>

      <View
        style={[styles.badge, isOnline ? styles.badgeOnline : styles.badgeOffline]}
        testID={`device-status-${device.id}`}
      >
        <View style={[styles.dot, { backgroundColor: isOnline ? colors.success : colors.textFaint }]} />
        <Text style={[styles.badgeText, { color: isOnline ? colors.success : colors.textMuted }]}>
          {isOnline ? 'Online' : 'Offline'}
        </Text>
      </View>

      <Pressable onPress={onRemove} hitSlop={10} style={({ focused }) => [styles.menu, tvFocus(focused)]} testID={`device-menu-${device.id}`} accessibilityLabel={`Remove ${device.name}`}>
        <Ionicons name="trash-outline" size={18} color={colors.textFaint} />
      </Pressable>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadow,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  hostText: {
    color: colors.primary,
    fontWeight: '600',
  },
  osTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  osTileOnline: {
    backgroundColor: colors.primarySoft,
  },
  osTileOffline: {
    backgroundColor: colors.surfaceMuted,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  lock: {
    marginLeft: spacing.xs + 2,
  },
  meta: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  badgeOnline: {
    backgroundColor: colors.successSoft,
  },
  badgeOffline: {
    backgroundColor: colors.surfaceMuted,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  menu: {
    padding: spacing.xs,
  },
});

export default DeviceCard;
