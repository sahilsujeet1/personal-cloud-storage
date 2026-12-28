import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fileService, DetectedLocation, SharedFolder } from '../services/file.service';
import { errorCode, errorMessage } from '../services/api';
import { formatFileSize } from '../utils/format';
import { confirmAction, notify } from '../utils/confirm';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { FolderPickerModal } from '../components/FolderPickerModal';
import { colors, MAX_CONTENT_WIDTH, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

/**
 * Choose which drives and folders of a computer are shared.
 * Route params: { deviceId, deviceName }
 */
const ManageSharesScreen: React.FC<any> = ({ navigation, route }) => {
  const { deviceId, deviceName } = route.params;
  const [shared, setShared] = useState<SharedFolder[]>([]);
  const [detected, setDetected] = useState<DetectedLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fileService.getSharedFolders(deviceId);
      setShared(result.shared);
      setDetected(result.detected);
    } catch (err) {
      setError(
        errorCode(err) === 'DEVICE_OFFLINE'
          ? 'This computer is offline. Start the PCS agent on it to manage its shared folders.'
          : errorMessage(err, 'Could not load shared folders')
      );
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  useEffect(() => {
    navigation.setOptions({ title: `Shared folders · ${deviceName}` });
    load();
  }, [navigation, deviceName, load]);

  const share = useCallback(
    async (path: string, name?: string) => {
      setBusyPath(path);
      try {
        setShared(await fileService.addSharedFolder(deviceId, path, name));
        setDetected((items) => items.map((d) => (d.path === path ? { ...d, shared: true } : d)));
      } catch (err) {
        notify('Could not share folder', errorMessage(err, 'Please try again.'));
      } finally {
        setBusyPath(null);
      }
    },
    [deviceId]
  );

  const handleShareDetected = (location: DetectedLocation) => {
    if (location.isSystem) {
      confirmAction(
        `Share the system drive ${location.name}?`,
        'It contains Windows/macOS system files and private data such as saved passwords and keys. Sharing a specific folder is safer.',
        'Share anyway',
        () => share(location.path, location.name)
      );
      return;
    }
    share(location.path, location.name);
  };

  const handleRemove = (folder: SharedFolder) => {
    confirmAction(
      `Stop sharing ${folder.name}?`,
      'Its files stay on the computer; they just won’t be reachable from the app.',
      'Stop sharing',
      async () => {
        setBusyPath(folder.path || folder.id);
        try {
          setShared(await fileService.removeSharedFolder(deviceId, folder.id));
          load();
        } catch (err) {
          notify('Could not stop sharing', errorMessage(err, 'Please try again.'));
        } finally {
          setBusyPath(null);
        }
      }
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} testID="shares-loading" />
      </View>
    );
  }
  if (error) {
    return (
      <EmptyState icon="cloud-offline-outline" tone="warning" title="Can't reach this computer" message={error}>
        <Button title="Retry" icon="refresh" onPress={load} testID="shares-retry" />
      </EmptyState>
    );
  }

  // Disks are registered from Add device → Storage (found again after a letter change, can have a password)
  const offered = detected.filter((d) => !d.shared && d.kind === 'folder');

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
      <View style={styles.column}>
        <Text style={styles.sectionTitle}>Shared now</Text>
        <View style={styles.card}>
          {shared.length === 0 ? (
            <Text style={styles.emptyText}>Nothing is shared yet. Choose a folder below, or register a disk.</Text>
          ) : (
            shared.map((folder, index) => (
              <View key={folder.id} style={[styles.row, index > 0 && styles.rowDivider]} testID={`shared-${folder.name}`}>
                <View style={[styles.rowIcon, styles.rowIconShared]}>
                  <Ionicons name="folder-open" size={20} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {folder.name}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {folder.status === 'detached' ? 'Disk not connected' : folder.path}
                    {folder.totalBytes > 0 ? ` · ${formatFileSize(folder.freeBytes)} free` : ''}
                  </Text>
                </View>
                {folder.source === 'env' ? (
                  <View style={styles.fixedBadge}>
                    <Text style={styles.fixedText}>Set in agent settings</Text>
                  </View>
                ) : (
                  <Button
                    title="Stop sharing"
                    variant="secondary"
                    onPress={() => handleRemove(folder)}
                    loading={busyPath === (folder.path || folder.id)}
                    testID={`unshare-${folder.name}`}
                    style={styles.rowButton}
                  />
                )}
              </View>
            ))
          )}
        </View>

        <Text style={styles.sectionTitle}>On this computer</Text>
        <View style={styles.card}>
          {offered.length === 0 ? (
            <Text style={styles.emptyText}>All common folders are shared.</Text>
          ) : (
            offered.map((location, index) => (
              <View key={location.path} style={[styles.row, index > 0 && styles.rowDivider]} testID={`detected-${location.name}`}>
                <View style={styles.rowIcon}>
                  <Ionicons
                    name={location.kind === 'drive' ? (location.isSystem ? 'desktop-outline' : 'server-outline') : 'folder-outline'}
                    size={20}
                    color={colors.textMuted}
                  />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {location.name}
                    {location.isSystem ? '  ·  System drive' : ''}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {location.path}
                    {location.totalBytes > 0 ? ` · ${formatFileSize(location.freeBytes)} free of ${formatFileSize(location.totalBytes)}` : ''}
                  </Text>
                </View>
                <Button
                  title="Share"
                  icon="add"
                  onPress={() => handleShareDetected(location)}
                  loading={busyPath === location.path}
                  testID={`share-${location.name}`}
                  style={styles.rowButton}
                />
              </View>
            ))
          )}
          <Pressable
            onPress={() => navigation.navigate('AddDevice')}
            style={({ pressed, focused }) => [styles.row, offered.length > 0 && styles.rowDivider, pressed && styles.pressed, tvFocus(focused)]}
            testID="register-disk-link"
          >
            <View style={[styles.rowIcon, styles.rowIconShared]}>
              <Ionicons name="save-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.primary }]}>Register a disk…</Text>
              <Text style={styles.rowMeta}>Internal and external disks, optionally with a password (Add device → Storage)</Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={({ pressed, focused }) => [styles.row, styles.rowDivider, pressed && styles.pressed, tvFocus(focused)]}
            testID="choose-folder-button"
          >
            <View style={[styles.rowIcon, styles.rowIconShared]}>
              <Ionicons name="folder-open-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.primary }]}>Choose another folder…</Text>
              <Text style={styles.rowMeta}>Browse this computer and pick any folder</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
          </Pressable>
        </View>

        <Text style={styles.footnote}>
          Shared folders can be browsed, previewed and downloaded from the app by you only. Your choices are saved on {deviceName}.
        </Text>
      </View>

      <FolderPickerModal
        visible={pickerOpen}
        deviceId={deviceId}
        onCancel={() => setPickerOpen(false)}
        onPick={(path) => {
          setPickerOpen(false);
          share(path);
        }}
      />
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
    maxWidth: MAX_CONTENT_WIDTH,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    overflow: 'hidden',
    ...shadow,
  },
  emptyText: {
    padding: spacing.lg,
    color: colors.textMuted,
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowIconShared: {
    backgroundColor: colors.primarySoft,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  rowMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  rowButton: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
  },
  fixedBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  fixedText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  footnote: {
    fontSize: 12,
    color: colors.textFaint,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});

export default ManageSharesScreen;
