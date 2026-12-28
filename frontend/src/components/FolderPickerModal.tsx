import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fileService, LocalFolderListing } from '../services/file.service';
import { errorMessage } from '../services/api';
import { Button } from './ui/Button';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';
import { tvFocus } from '../tv';

interface FolderPickerModalProps {
  visible: boolean;
  deviceId: string;
  onPick: (path: string) => void;
  onCancel: () => void;
}

/** Browse folders on the PC (names only) and pick one to share. */
export const FolderPickerModal: React.FC<FolderPickerModalProps> = ({ visible, deviceId, onPick, onCancel }) => {
  const [listing, setListing] = useState<LocalFolderListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback(
    async (path: string) => {
      setLoading(true);
      setError(null);
      try {
        setListing(await fileService.listLocalFolders(deviceId, path));
      } catch (err) {
        setError(errorMessage(err, 'Could not open this folder'));
      } finally {
        setLoading(false);
      }
    },
    [deviceId]
  );

  useEffect(() => {
    if (visible) open('');
  }, [visible, open]);

  const atStart = !listing || listing.path === '';

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onCancel} testID="folder-picker">
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <View style={styles.header}>
            <Text style={styles.title}>Choose a folder to share</Text>
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={onCancel} hitSlop={8} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <View style={styles.location}>
            <Pressable
              onPress={() => listing && listing.parent !== null && open(listing.parent)}
              disabled={atStart}
              style={({ focused }) => [styles.up, atStart && styles.disabled, tvFocus(focused)]}
              testID="folder-picker-up"
              accessibilityLabel="Up one folder"
            >
              <Ionicons name="arrow-up" size={18} color={colors.primary} />
            </Pressable>
            <Text style={styles.path} numberOfLines={1}>
              {atStart ? 'This computer' : listing?.path}
            </Text>
          </View>

          <View style={styles.listArea}>
            {loading ? (
              <ActivityIndicator style={styles.centered} color={colors.primary} />
            ) : error ? (
              <Text style={styles.error}>{error}</Text>
            ) : (
              <FlatList
                data={listing?.folders || []}
                keyExtractor={(item) => item.path}
                ListEmptyComponent={<Text style={styles.empty}>No sub-folders</Text>}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => open(item.path)}
                    style={({ pressed, focused }) => [styles.row, pressed && styles.rowPressed, tvFocus(focused)]}
                    testID={`picker-folder-${item.name}`}
                  >
                    <Ionicons name={atStart ? 'server-outline' : 'folder'} size={20} color={atStart ? colors.primary : '#d97706'} />
                    <Text style={styles.rowText} numberOfLines={1}>
                      {item.name}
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
              title="Share this folder"
              icon="share-social-outline"
              onPress={() => listing && listing.path && onPick(listing.path)}
              disabled={atStart}
              testID="folder-picker-choose"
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
    maxHeight: '90%',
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
    height: 340,
  },
  centered: {
    marginTop: spacing.xxl,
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
