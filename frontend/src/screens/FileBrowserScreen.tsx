import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  Alert,
} from 'react-native';
import { fileService, Drive, Entry, joinPath } from '../services/file.service';
import { deviceService } from '../services/device.service';
import { errorCode, errorMessage } from '../services/api';
import { BreadcrumbNav, BreadcrumbItem } from '../components/BreadcrumbNav';
import { FileListItem } from '../components/FileListItem';
import { FolderItem } from '../components/FolderItem';
import { DownloadProgress } from '../components/DownloadProgress';
import { PasswordModal } from '../components/PasswordModal';
import { formatFileSize } from '../utils/format';

interface DownloadingFile {
  name: string;
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
}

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
  const [downloading, setDownloading] = useState<DownloadingFile | null>(null);
  const downloadAbort = useRef<AbortController | null>(null);

  const handleError = useCallback((err: any, fallback: string) => {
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
  }, [deviceId]);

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
    if (!locked) {
      load(null, []);
    }
  }, [locked, load]);

  useEffect(() => {
    navigation.setOptions({ title: deviceName });
  }, [navigation, deviceName]);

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

  const handleDownload = useCallback(
    async (fileName: string) => {
      if (!drive) return;
      const entry = entries.find((e) => e.name === fileName);
      setDownloading({ name: fileName, percent: 0, bytesDownloaded: 0, totalBytes: entry?.size || 0 });
      const abort = new AbortController();
      downloadAbort.current = abort;
      try {
        await fileService.downloadFile(
          deviceId,
          drive.id,
          joinPath([...segments, fileName]),
          (progress) => setDownloading((prev) => (prev ? { ...prev, ...progress } : null)),
          abort.signal
        );
      } catch (err) {
        if (!abort.signal.aborted) {
          Alert.alert('Download failed', errorMessage(err, 'Please try again.'));
        }
      } finally {
        downloadAbort.current = null;
        setDownloading(null);
      }
    },
    [deviceId, drive, segments, entries]
  );

  const handleRefresh = () => {
    setRefreshing(true);
    load(drive, segments);
  };

  if (locked) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <Text style={styles.emptyText}>🔒</Text>
          <Text style={styles.emptyMessage}>This computer is password protected</Text>
        </View>
        <PasswordModal
          visible
          fileName={deviceName}
          onVerify={handleUnlock}
          onCancel={() => navigation.goBack()}
          loading={unlocking}
          error={unlockError}
        />
      </SafeAreaView>
    );
  }

  const renderDrive = ({ item }: { item: Drive }) => (
    <TouchableOpacity
      style={styles.driveRow}
      onPress={() => openDrive(item)}
      testID={`drive-button-${item.id}`}
    >
      <Text style={styles.driveIcon}>💽</Text>
      <View style={styles.driveInfo}>
        <Text style={styles.driveName}>{item.name}</Text>
        {item.totalBytes > 0 && (
          <Text style={styles.driveMeta}>
            {formatFileSize(item.freeBytes)} free of {formatFileSize(item.totalBytes)}
          </Text>
        )}
      </View>
      <Text style={styles.arrow}>›</Text>
    </TouchableOpacity>
  );

  const renderEntry = ({ item }: { item: Entry }) =>
    item.type === 'dir' ? (
      <FolderItem folder={item} onPress={openFolder} />
    ) : (
      <FileListItem file={item} onDownload={handleDownload} />
    );

  const isEmpty = drive ? entries.length === 0 : drives.length === 0;

  return (
    <SafeAreaView style={styles.container}>
      {offline && (
        <View style={styles.offlineBar}>
          <Text style={styles.offlineText}>⚠️ Device offline</Text>
        </View>
      )}

      {drive && <BreadcrumbNav items={breadcrumb} onNavigate={handleBreadcrumb} />}

      {loading && !refreshing && (
        <View style={styles.centered} testID="loading-indicator">
          <ActivityIndicator size="large" color="#1976d2" />
        </View>
      )}

      {error && !loading && (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity testID="retry-button" onPress={() => load(drive, segments)} style={styles.retryButton}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {!loading && !error && isEmpty && (
        <View style={styles.centered}>
          <Text style={styles.emptyText}>📁</Text>
          <Text style={styles.emptyMessage}>
            {drive ? 'This folder is empty' : 'No drives are shared from this computer'}
          </Text>
        </View>
      )}

      {!loading && !error && !isEmpty && (
        drive ? (
          <FlatList
            data={entries}
            keyExtractor={(item) => `${item.type}:${item.name}`}
            renderItem={renderEntry}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            ListFooterComponent={
              truncated ? <Text style={styles.truncated}>Showing the first 5,000 items</Text> : null
            }
          />
        ) : (
          <FlatList
            data={drives}
            keyExtractor={(item) => item.id}
            renderItem={renderDrive}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
          />
        )
      )}

      {downloading && (
        <DownloadProgress
          visible
          fileName={downloading.name}
          percent={downloading.percent}
          bytesDownloaded={downloading.bytesDownloaded}
          totalBytes={downloading.totalBytes}
          onCancel={() => downloadAbort.current?.abort()}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  offlineBar: {
    backgroundColor: '#fff3cd',
    padding: 8,
    alignItems: 'center',
  },
  offlineText: {
    color: '#856404',
    fontWeight: '600',
  },
  errorText: {
    color: '#d32f2f',
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#1976d2',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 48,
    marginBottom: 8,
  },
  emptyMessage: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
  },
  driveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  driveIcon: {
    fontSize: 28,
    marginRight: 12,
  },
  driveInfo: {
    flex: 1,
  },
  driveName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  driveMeta: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  arrow: {
    fontSize: 24,
    color: '#bbb',
  },
  truncated: {
    textAlign: 'center',
    color: '#888',
    padding: 12,
  },
});

export default FileBrowserScreen;
