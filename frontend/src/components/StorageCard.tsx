import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Storage } from '../services/storage.service';
import { sizeSummary } from '../utils/storageSize';
import { colors, radius, shadow, spacing } from '../theme';
import { tvFocus, tvFocusWide } from '../tv';

interface StorageCardProps {
  storage: Storage;
  onPress: () => void;
  onMenu: () => void;
}

const STATUS: Record<Storage['status'], { label: string; tone: 'success' | 'muted' | 'warning' }> = {
  available: { label: 'Connected', tone: 'success' },
  detached: { label: 'Not connected', tone: 'muted' },
  missing: { label: 'Not shared any more', tone: 'warning' },
  offline: { label: 'Computer offline', tone: 'muted' },
};

export function storageIcon(storage: Pick<Storage, 'kind' | 'removable'>): keyof typeof Ionicons.glyphMap {
  if (storage.kind === 'folder') return 'folder-outline';
  return storage.removable ? 'save-outline' : 'server-outline';
}

/** A disk or shared folder on one of the user's computers. */
const StorageCard: React.FC<StorageCardProps> = ({ storage, onPress, onMenu }) => {
  const status = storage.deviceOnline ? STATUS[storage.status] : STATUS.offline;
  const usable = storage.deviceOnline && storage.status === 'available';
  const size = sizeSummary(storage);
  const used = size.usedFraction ?? 0;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onMenu}
      disabled={!usable}
      testID={`storage-card-${storage.rootId}`}
      style={({ pressed, focused }) => [styles.card, pressed && styles.pressed, !usable && styles.dimmed, tvFocusWide(focused)]}
    >
      <View style={[styles.icon, usable ? styles.iconOn : styles.iconOff]}>
        <Ionicons name={storageIcon(storage)} size={24} color={usable ? colors.primary : colors.textFaint} />
      </View>

      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {storage.name}
          </Text>
          {storage.isPasswordProtected && <Ionicons name="lock-closed" size={14} color={colors.textMuted} />}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          on {storage.deviceName}
          {storage.source === 'env' ? ' · set in agent settings' : ''}
        </Text>
        {usable && (
          <>
            {size.usedFraction !== null && (
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.round(used * 100)}%`, backgroundColor: used > 0.9 ? colors.danger : colors.primary }]} />
              </View>
            )}
            <Text style={styles.meta} testID={`storage-size-${storage.rootId}`}>
              {size.text}
            </Text>
          </>
        )}
        {!usable && (
          <Text style={[styles.status, status.tone === 'warning' && { color: colors.warning }]}>{status.label}</Text>
        )}
      </View>

      <Pressable onPress={onMenu} hitSlop={10} style={({ focused }) => [styles.menu, tvFocus(focused)]} testID={`storage-menu-${storage.rootId}`} accessibilityLabel="Storage options">
        <Ionicons name="ellipsis-vertical" size={18} color={colors.textMuted} />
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
  dimmed: {
    opacity: 0.75,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconOn: {
    backgroundColor: colors.primarySoft,
  },
  iconOff: {
    backgroundColor: colors.surfaceMuted,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  meta: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  status: {
    fontSize: 13,
    color: colors.textFaint,
    marginTop: 4,
    fontWeight: '500',
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  menu: {
    padding: spacing.xs,
  },
});

export default StorageCard;
