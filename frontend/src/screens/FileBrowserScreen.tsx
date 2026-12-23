import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  BackHandler,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { fileService, Drive, Entry, joinPath } from '../services/file.service';
import { deviceService } from '../services/device.service';
import { errorCode, errorMessage } from '../services/api';
import { BreadcrumbNav, BreadcrumbItem } from '../components/BreadcrumbNav';
import { FileListItem } from '../components/FileListItem';
import { FolderItem } from '../components/FolderItem';
import { PasswordModal } from '../components/PasswordModal';
import { useFileTransfer } from '../hooks/useFileTransfer';
import { formatFileSize } from '../utils/format';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { LayoutSwitcher } from '../components/LayoutSwitcher';
import { FileTile } from '../components/FileTile';
import { useFileLayout } from '../state/preferences';
import { fileKind } from '../utils/fileKind';
import { colors, MAX_CONTENT_WIDTH, radius, shadow, spacing } from '../theme';

/**
 * Browse a device's drives live through the relay.
 * Location = selected drive + path segments inside it.
 */
const FileBrowserScreen: React.FC<any> = ({ navigation, route }) => {
  const { deviceId, deviceName, isPasswordProtected } = route.params;

  const [drives, setDrives] = useState<Drive[]>([]);
  const [drive, setDrive] = useState<Drive | null>(null);
  const [segments, setSegments] = useState<string[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const [locked, setLocked] = useState<boolean>(!!isPasswordProtected);
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const { download, overlay: transferOverlay } = useFileTransfer(deviceId);

  const handleError = useCallback(
    (err: any, fallback: string) => {
      const code = errorCode(err);
      if (code === 'INVALID_PASSWORD') {
        deviceService.forgetUnlock(deviceId);
        setLocked(true);
        return;
      }
      setOffline(code === 'DEVICE_OFFLINE');
      setError(
        code === 'DEVICE_OFFLINE'
          ? 'This computer is offline. Make sure it is on and the PCS agent is running.'
          : errorMessage(err, fallback)
      );
    },
    [deviceId]
  );

  const load = useCallback(
    async (targetDrive: Drive | null, targetSegments: string[]) => {
      setLoading(true);
      setError(null);
      try {
        if (!targetDrive) {
          setDrives(await fileService.getDrives(deviceId));
          setEntries([]);
          setTruncated(false);
        } else {
          const listing = await fileService.list(deviceId, targetDrive.id, joinPath(targetSegments));
          setEntries(listing.entries);
          setTruncated(listing.truncated);
        }
        setDrive(targetDrive);
        setSegments(targetSegments);
        setOffline(false);
      } catch (err) {
        handleError(err, 'Failed to load. Please try again.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [deviceId, handleError]
  );

  useEffect(() => {
    if (!locked) load(null, []);
  }, [locked, load]);

  useEffect(() => {
    navigation.setOptions({ title: deviceName });
  }, [navigation, deviceName]);

  const goUp = useCallback((): boolean => {
    if (!drive) return false;
    load(segments.length ? drive : null, segments.slice(0, -1));
    return true;
  }, [drive, segments, load]);

  // Android back button goes up one folder before leaving the screen
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', goUp);
      return () => sub.remove();
    }, [goUp])
  );

  const handleUnlock = useCallback(
    async (password: string) => {
      setUnlocking(true);
      setUnlockError('');
      try {
        await deviceService.unlock(deviceId, password);
        setLocked(false);
      } catch (err) {
        setUnlockError(errorMessage(err, 'Incorrect password'));
      } finally {
        setUnlocking(false);
      }
    },
    [deviceId]
  );

  const openDrive = (target: Drive) => load(target, []);
  const openFolder = (name: string) => load(drive, [...segments, name]);

  const handleBreadcrumb = (id: string) => {
    if (id === 'home') return load(null, []);
    const depth = Number(id); // breadcrumb ids are depth indexes
    return load(drive, depth < 0 ? [] : segments.slice(0, depth + 1));
  };

  const breadcrumb: BreadcrumbItem[] = drive
    ? [
        { id: '-1', name: drive.name, level: 0 },
        ...segments.map((name, index) => ({ id: String(index), name, level: index + 1 })),
      ]
    : [];

  const files = useMemo(() => entries.filter((e) => e.type === 'file'), [entries]);
  const folderCount = entries.length - files.length;

  // Layout (List / Icons / Thumbnails) is an app-wide preference
  const [layout, setLayout] = useFileLayout();
  const { width: windowWidth } = useWindowDimensions();
  const gridWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const columns = Math.max(2, Math.floor(gridWidth / (layout === 'thumbnails' ? 168 : 128)));
  const tileWidth = Math.floor(gridWidth / columns);

  // Thumbnails: one batch request for the folder's image links
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  useEffect(() => {
    if (layout !== 'thumbnails' || !drive) return;
    const images = files.filter((f) => fileKind(f.name) === 'image').map((f) => f.name);
    if (images.length === 0) return;
    let cancelled = false;
    const prefix = segments.length ? `${joinPath(segments)}/` : '';
    fileService
      .getStreamUrls(deviceId, drive.id, images.map((name) => prefix + name))
      .then((byPath) => {
        if (cancelled) return;
        const byName: Record<string, string> = {};
        for (const [path, url] of Object.entries(byPath)) byName[path.slice(prefix.length)] = url;
        setThumbnails(byName);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [layout, drive, files, segments, deviceId]);

  const handleDownload = useCallback(
    (fileName: string) => {
      if (!drive) return;
      const entry = entries.find((e) => e.name === fileName);
      download(drive.id, joinPath([...segments, fileName]), entry?.size);
    },
    [download, drive, segments, entries]
  );

  const handleOpenFile = useCallback(
    (fileName: string) => {
      if (!drive) return;
      // Pass the folder's files so the viewer can move to the previous/next one
      navigation.navigate('FileViewer', {
        deviceId,
        root: drive.id,
        folder: joinPath(segments),
        files: files.map((f) => ({ name: f.name, size: f.size })),
        index: Math.max(0, files.findIndex((f) => f.name === fileName)),
      });
    },
    [navigation, deviceId, drive, segments, files]
  );

  const openManageShares = useCallback(
    () => navigation.navigate('ManageShares', { deviceId, deviceName }),
    [navigation, deviceId, deviceName]
  );

  // Coming back from Manage shared folders: refresh the drive list (not on first open)
  const focusedOnce = useRef(false);
  const latest = useRef({ drive, locked, load });
  latest.current = { drive, locked, load };
  useFocusEffect(
    useCallback(() => {
      const { drive: current, locked: isLocked, load: reload } = latest.current;
      if (focusedOnce.current && !current && !isLocked) reload(null, []);
      focusedOnce.current = true;
    }, [])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    load(drive, segments);
  };

  if (locked) {
    return (
      <Screen>
        <EmptyState
          icon="lock-closed-outline"
          title="This computer is password protected"
          message="Enter its device password to browse files."
        />
        <PasswordModal
          visible
          fileName={deviceName}
          onVerify={handleUnlock}
          onCancel={() => navigation.goBack()}
          loading={unlocking}
          error={unlockError}
        />
      </Screen>
    );
  }

  const renderDrive = ({ item }: { item: Drive }) => {
    const used = item.totalBytes > 0 ? (item.totalBytes - item.freeBytes) / item.totalBytes : 0;
    return (
      <Pressable
        style={({ pressed }) => [styles.driveCard, pressed && styles.pressed]}
        onPress={() => openDrive(item)}
        testID={`drive-button-${item.id}`}
      >
        <View style={styles.driveIcon}>
          <Ionicons name="server-outline" size={24} color={colors.primary} />
        </View>
        <View style={styles.driveInfo}>
          <Text style={styles.driveName} numberOfLines={1}>
            {item.name}
          </Text>
          {item.totalBytes > 0 ? (
            <>
              <View style={styles.usageTrack}>
                <View
                  style={[
                    styles.usageFill,
                    { width: `${Math.round(used * 100)}%`, backgroundColor: used > 0.9 ? colors.danger : colors.primary },
                  ]}
                />
              </View>
              <Text style={styles.driveMeta}>
                {formatFileSize(item.freeBytes)} free of {formatFileSize(item.totalBytes)}
              </Text>
            </>
          ) : (
            <Text style={styles.driveMeta}>Shared folder</Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textFaint} />
      </Pressable>
    );
  };

  const renderTile = ({ item }: { item: Entry }) => (
    <FileTile
      entry={item}
      variant={layout === 'thumbnails' ? 'thumbnails' : 'icons'}
      width={tileWidth}
      thumbnailUrl={thumbnails[item.name]}
      onPress={(entry) => (entry.type === 'dir' ? openFolder(entry.name) : handleOpenFile(entry.name))}
    />
  );

  const renderEntry = ({ item }: { item: Entry }) =>
    item.type === 'dir' ? (
      <FolderItem folder={item} onPress={openFolder} />
    ) : (
      <FileListItem file={item} onOpen={handleOpenFile} onDownload={handleDownload} />
    );

  const isEmpty = drive ? entries.length === 0 : drives.length === 0;
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />;

  const renderBody = () => {
    if (loading && !refreshing) {
      return (
        <View style={styles.centered} testID="loading-indicator">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      );
    }
    if (error) {
      return (
        <EmptyState
          icon={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
          tone={offline ? 'warning' : 'danger'}
          title={offline ? 'Computer offline' : 'Something went wrong'}
          message={error}
        >
          <Button title="Retry" icon="refresh" onPress={() => load(drive, segments)} testID="retry-button" />
        </EmptyState>
      );
    }
    if (isEmpty) {
      return drive ? (
        <EmptyState icon="folder-open-outline" title="This folder is empty" />
      ) : (
        <EmptyState
          icon="server-outline"
          title="Nothing is shared from this computer yet"
          message="Choose which drives and folders on this computer you want to reach from the app."
        >
          <Button title="Choose folders to share" icon="add" onPress={openManageShares} testID="empty-manage-shares" />
        </EmptyState>
      );
    }
    if (!drive) {
      return (
        <FlatList
          data={drives}
          keyExtractor={(item) => item.id}
          renderItem={renderDrive}
          refreshControl={refresh}
          contentContainerStyle={styles.drivesList}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          ListHeaderComponent={
            <View style={styles.drivesHeader}>
              <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>Drives & shared folders</Text>
              <Pressable onPress={openManageShares} style={styles.manageButton} testID="manage-shares-button" hitSlop={6}>
                <Ionicons name="settings-outline" size={15} color={colors.primary} />
                <Text style={styles.manageText}>Manage</Text>
              </Pressable>
            </View>
          }
        />
      );
    }
    const footer = truncated ? <Text style={styles.truncated}>Showing the first 5,000 items</Text> : null;
    if (layout === 'list') {
      return (
        <FlatList
          key="list"
          data={entries}
          keyExtractor={(item) => `${item.type}:${item.name}`}
          renderItem={renderEntry}
          refreshControl={refresh}
          contentContainerStyle={styles.entriesList}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={footer}
          testID="file-list"
        />
      );
    }
    return (
      <FlatList
        key={`grid-${layout}-${columns}`} // FlatList can't change numColumns in place
        data={entries}
        numColumns={columns}
        keyExtractor={(item) => `${item.type}:${item.name}`}
        renderItem={renderTile}
        refreshControl={refresh}
        contentContainerStyle={styles.grid}
        ListFooterComponent={footer}
        testID="file-grid"
      />
    );
  };

  const summary = [
    folderCount > 0 ? `${folderCount} folder${folderCount !== 1 ? 's' : ''}` : '',
    files.length > 0 ? `${files.length} file${files.length !== 1 ? 's' : ''}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen>
      {offline && (
        <View style={styles.offlineBar}>
          <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
          <Text style={styles.offlineText}>Device offline</Text>
        </View>
      )}
      {drive && <BreadcrumbNav items={breadcrumb} onNavigate={handleBreadcrumb} />}
      {drive && !error && (
        <View style={styles.toolbar}>
          <Text style={styles.summary} numberOfLines={1}>
            {loading ? '' : summary}
          </Text>
          <LayoutSwitcher value={layout} onChange={setLayout} />
        </View>
      )}
      {renderBody()}
      {transferOverlay}
    </Screen>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.warningSoft,
    paddingVertical: spacing.sm,
  },
  offlineText: {
    color: colors.warning,
    fontWeight: '600',
    fontSize: 13,
  },
  drivesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  manageText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.md,
  },
  sectionTitleInline: {
    marginBottom: 0,
  },
  drivesList: {
    padding: spacing.lg,
  },
  driveCard: {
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
  driveIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  driveInfo: {
    flex: 1,
    minWidth: 0,
  },
  driveName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  usageTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  usageFill: {
    height: '100%',
    borderRadius: 3,
  },
  driveMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 6,
  },
  // The whole list renders as one rounded card, matching the drive and device screens
  entriesList: {
    margin: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadow,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  summary: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textMuted,
  },
  grid: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  separator: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: spacing.lg + 40 + spacing.md, // aligned with the text, not the icon
  },
  truncated: {
    textAlign: 'center',
    color: colors.textMuted,
    padding: spacing.md,
  },
});

export default FileBrowserScreen;
