import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fileService, Drive, joinPath } from '../services/file.service';
import { errorMessage } from '../services/api';
import { Button } from './ui/Button';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';
import { tvFocus } from '../tv';

export interface Destination {
  root: string;
  path: string;
  label: string;
}

interface DestinationPickerModalProps {
  visible: boolean;
  deviceId: string;
  mode: 'copy' | 'move';
  itemCount: number;
  initialRoot?: Drive | null;
  initialSegments?: string[];
  onPick: (destination: Destination) => void;
  onCancel: () => void;
}

/** Choose a destination folder on the same computer for Copy / Move. */
export const DestinationPickerModal: React.FC<DestinationPickerModalProps> = ({
  visible,
  deviceId,
  mode,
  itemCount,
  initialRoot = null,
  initialSegments = [],
  onPick,
  onCancel,
}) => {
  const [drives, setDrives] = useState<Drive[]>([]);
  const [drive, setDrive] = useState<Drive | null>(null);
  const [segments, setSegments] = useState<string[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback(
    async (target: Drive | null, targetSegments: string[]) => {
      setLoading(true);
      setError(null);
      try {
        if (!target) {
          setDrives(await fileService.getDrives(deviceId));
        } else {
          const listing = await fileService.list(deviceId, target.id, joinPath(targetSegments));
          setFolders(listing.entries.filter((e) => e.type === 'dir').map((e) => e.name));
        }
        setDrive(target);
        setSegments(targetSegments);
      } catch (err) {
        setError(errorMessage(err, 'Could not open this folder'));
      } finally {
        setLoading(false);
      }
    },
    [deviceId]
  );

  useEffect(() => {
    if (visible) open(initialRoot, initialRoot ? initialSegments : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const goUp = () => (segments.length ? open(drive, segments.slice(0, -1)) : open(null, []));
  const label = drive ? [drive.name, ...segments].join(' › ') : 'Drives & shared folders';
  const verb = mode === 'copy' ? 'Copy' : 'Move';

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onCancel} testID="destination-picker">
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {verb} {itemCount} item{itemCount !== 1 ? 's' : ''} to…
            </Text>
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={onCancel} hitSlop={8} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <View style={styles.location}>
            <Pressable
              onPress={goUp}
              disabled={!drive}
              style={({ focused }) => [styles.up, !drive && styles.disabled, tvFocus(focused)]}
              testID="destination-up"
              accessibilityLabel="Up one folder"
            >
              <Ionicons name="arrow-up" size={18} color={colors.primary} />
            </Pressable>
            <Text style={styles.path} numberOfLines={1}>
              {label}
            </Text>
          </View>

          <View style={styles.listArea}>
            {loading ? (
              <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
            ) : error ? (
              <Text style={styles.error}>{error}</Text>
            ) : !drive ? (
              <FlatList
                data={drives}
                keyExtractor={(d) => d.id}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => open(item, [])}
                    style={({ pressed, focused }) => [styles.row, pressed && styles.rowPressed, tvFocus(focused)]}
                    testID={`destination-drive-${item.name}`}
                  >
                    <Ionicons name="server-outline" size={20} color={colors.primary} />
                    <Text style={styles.rowText}>{item.name}</Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </Pressable>
                )}
              />
            ) : (
              <FlatList
                data={folders}
                keyExtractor={(f) => f}
                ListEmptyComponent={<Text style={styles.empty}>No sub-folders</Text>}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => open(drive, [...segments, item])}
                    style={({ pressed, focused }) => [styles.row, pressed && styles.rowPressed, tvFocus(focused)]}
                    testID={`destination-folder-${item}`}
                  >
                    <Ionicons name="folder" size={20} color="#d97706" />
                    <Text style={styles.rowText} numberOfLines={1}>
                      {item}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </Pressable>
                )}
              />
            )}
          </View>

          <View style={styles.footer}>
            <Button title="Cancel" variant="secondary" onPress={onCancel} style={styles.footerButton} />
            <Button
              title={`${verb} here`}
              icon={mode === 'copy' ? 'copy-outline' : 'arrow-redo-outline'}
              onPress={() => drive && onPick({ root: drive.id, path: joinPath(segments), label })}
              disabled={!drive}
              testID="destination-confirm"
              style={styles.footerButton}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceMuted,
  },
  up: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
  },
  disabled: {
    opacity: 0.4,
  },
  path: {
    flex: 1,
    fontSize: 13,
    color: colors.textMuted,
  },
  listArea: {
    height: 320,
  },
  error: {
    color: colors.danger,
    padding: spacing.lg,
  },
  empty: {
    color: colors.textMuted,
    padding: spacing.lg,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  rowText: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerButton: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
});
