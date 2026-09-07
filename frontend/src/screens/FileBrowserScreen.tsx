import React, { useState, useEffect, useCallback } from 'react';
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
import { useFocusEffect } from '@react-navigation/native';
import { fileService, Drive, Folder, File, FolderContents } from '../services/file.service';
import { websocketService } from '../services/websocket.service';
import { BreadcrumbNav, BreadcrumbItem } from '../components/BreadcrumbNav';
import { FileListItem } from '../components/FileListItem';
import { FolderItem } from '../components/FolderItem';
import { DownloadProgress } from '../components/DownloadProgress';
import { PasswordModal } from '../components/PasswordModal';

type ContentItem = Drive | Folder | File;

interface FileBrowserState {
  drives: Drive[];
  folders: Folder[];
  files: File[];
  breadcrumb: BreadcrumbItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  currentFolderId: string | null;
  deviceOnline: boolean;
}

interface DownloadingFile {
  id: string;
  name: string;
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
}

interface PasswordPrompt {
  fileId: string;
  fileName: string;
  visible: boolean;
}

const FileBrowserScreen: React.FC<any> = ({ navigation, route }) => {
  const { deviceId, deviceName } = route.params;

  const [state, setState] = useState<FileBrowserState>({
    drives: [],
    folders: [],
    files: [],
    breadcrumb: [],
    loading: false,
    refreshing: false,
    error: null,
    currentFolderId: null,
    deviceOnline: true,
  });

  const [downloading, setDownloading] = useState<DownloadingFile | null>(null);
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordPrompt>({
    fileId: '',
    fileName: '',
    visible: false,
  });
  const [passwordError, setPasswordError] = useState<string>('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Load drives on mount
  const loadDrives = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const drives = await fileService.getDrives(deviceId);
      setState((prev) => ({
        ...prev,
        drives,
        folders: [],
        files: [],
        breadcrumb: [],
        currentFolderId: null,
        loading: false,
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        error: 'Failed to load drives. Please try again.',
        loading: false,
      }));
    }
  }, [deviceId]);

  // Load folder contents
  const loadFolder = useCallback(async (folderId: string) => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const contents = await fileService.getFolders(folderId);
      setState((prev) => {
        const newBreadcrumb = [...prev.breadcrumb];
        if (!prev.breadcrumb.find((b) => b.id === folderId)) {
          newBreadcrumb.push({
            id: folderId,
            name: prev.folders.find((f) => f.id === folderId)?.name || 'Folder',
            level: prev.breadcrumb.length,
          });
        }

        return {
          ...prev,
          folders: contents.folders,
          files: contents.files,
          currentFolderId: folderId,
          breadcrumb: newBreadcrumb,
          loading: false,
        };
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        error: 'Failed to load folder. Please try again.',
        loading: false,
      }));
    }
  }, []);

  // Navigate to folder
  const handleNavigateToFolder = useCallback(
    (folderId: string) => {
      if (folderId === 'home') {
        loadDrives();
      } else {
        loadFolder(folderId);
      }
    },
    [loadDrives, loadFolder]
  );

  // Handle breadcrumb navigation
  const handleBreadcrumbNavigate = useCallback(
    (folderId: string) => {
      if (folderId === 'home') {
        setState((prev) => ({
          ...prev,
          drives: prev.drives,
          folders: [],
          files: [],
          breadcrumb: [],
          currentFolderId: null,
        }));
      } else {
        const targetIndex = state.breadcrumb.findIndex((b) => b.id === folderId);
        if (targetIndex !== -1) {
          const targetBreadcrumb = state.breadcrumb.slice(0, targetIndex + 1);
          setState((prev) => ({
            ...prev,
            breadcrumb: targetBreadcrumb,
          }));
          loadFolder(folderId);
        }
      }
    },
    [state.breadcrumb, loadFolder]
  );

  // Handle file download
  const handleDownloadFile = useCallback(
    (fileId: string) => {
      const file = state.files.find((f) => f.id === fileId);
      if (!file) return;

      if (file.isProtected) {
        setPasswordPrompt({
          fileId,
          fileName: file.name,
          visible: true,
        });
      } else {
        startDownload(fileId, undefined);
      }
    },
    [state.files]
  );

  // Verify password and start download
  const handleVerifyPassword = useCallback(
    async (password: string) => {
      setPasswordLoading(true);
      setPasswordError('');

      try {
        const response = await fileService.verifyPassword(
          passwordPrompt.fileId,
          password
        );

        if (response.verified && response.token) {
          setPasswordPrompt((prev) => ({ ...prev, visible: false }));
          startDownload(passwordPrompt.fileId, response.token);
        } else {
          setPasswordError('Invalid password. Please try again.');
        }
      } catch (err) {
        setPasswordError('Failed to verify password. Please try again.');
      } finally {
        setPasswordLoading(false);
      }
    },
    [passwordPrompt.fileId]
  );

  // Start file download
  const startDownload = useCallback(
    (fileId: string, token?: string) => {
      const file = state.files.find((f) => f.id === fileId);
      if (!file) return;

      setDownloading({
        id: fileId,
        name: file.name,
        percent: 0,
        bytesDownloaded: 0,
        totalBytes: file.size,
      });

      fileService
        .downloadFile(fileId, token, (progress) => {
          setDownloading((prev) =>
            prev ? { ...prev, ...progress } : null
          );
        })
        .then(() => {
          Alert.alert('Success', `Downloaded ${file.name}`);
          setDownloading(null);
        })
        .catch((err) => {
          Alert.alert('Error', 'Download failed. Please try again.');
          setDownloading(null);
        });
    },
    [state.files]
  );

  // Setup WebSocket subscriptions
  useFocusEffect(
    useCallback(() => {
      const unsubscribeChanges = websocketService.subscribeToDeviceChanges(
        deviceId,
        (event: any) => {
          setState((prev) => {
            const newState = { ...prev };

            if (
              event.type === 'file:created' ||
              event.type === 'file:modified'
            ) {
              const index = newState.files.findIndex((f) => f.id === event.data.id);
              if (index !== -1) {
                newState.files[index] = event.data;
              } else {
                newState.files.push(event.data);
              }
            } else if (event.type === 'file:deleted') {
              newState.files = newState.files.filter(
                (f) => f.id !== event.data.id
              );
            } else if (
              event.type === 'folder:created' ||
              event.type === 'folder:modified'
            ) {
              const index = newState.folders.findIndex(
                (f) => f.id === event.data.id
              );
              if (index !== -1) {
                newState.folders[index] = event.data;
              } else {
                newState.folders.push(event.data);
              }
            } else if (event.type === 'folder:deleted') {
              newState.folders = newState.folders.filter(
                (f) => f.id !== event.data.id
              );
            }

            return newState;
          });
        }
      );

      const unsubscribeStatus = websocketService.subscribeToDeviceStatus(
        deviceId,
        (status: any) => {
          setState((prev) => ({
            ...prev,
            deviceOnline: status.online,
          }));
        }
      );

      return () => {
        unsubscribeChanges?.();
        unsubscribeStatus?.();
      };
    }, [deviceId])
  );

  // Initial load on mount
  useEffect(() => {
    loadDrives();
  }, [loadDrives]);

  // Set navigation options
  useEffect(() => {
    navigation.setOptions({
      title: deviceName,
      headerRight: () => (
        <TouchableOpacity onPress={loadDrives} style={{ paddingRight: 16 }}>
          <Text style={{ fontSize: 18 }}>🔄</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, deviceName, loadDrives]);

  // Render item
  const renderItem = useCallback(
    ({ item }: { item: ContentItem }) => {
      if ('freeSpace' in item) {
        // It's a Drive
        return (
          <FolderItem
            folder={{
              id: item.id,
              name: item.name,
              parentId: null,
              createdAt: '',
              modifiedAt: '',
              isProtected: false,
            }}
            itemCount={0}
            onPress={() => handleNavigateToFolder(item.id)}
          />
        );
      } else if ('parentId' in item && !('size' in item)) {
        // It's a Folder
        return (
          <FolderItem
            folder={item as Folder}
            onPress={() => handleNavigateToFolder(item.id)}
          />
        );
      } else {
        // It's a File
        return (
          <FileListItem
            file={item as File}
            onDownload={handleDownloadFile}
          />
        );
      }
    },
    [handleNavigateToFolder, handleDownloadFile]
  );

  // Get display items
  const displayItems: ContentItem[] = [
    ...state.drives,
    ...state.folders,
    ...state.files,
  ];

  const handleRetry = useCallback(() => {
    if (state.currentFolderId) {
      loadFolder(state.currentFolderId);
    } else {
      loadDrives();
    }
  }, [state.currentFolderId, loadDrives, loadFolder]);

  return (
    <SafeAreaView style={styles.container}>
      {!state.deviceOnline && (
        <View style={styles.offlineBar}>
          <Text style={styles.offlineText}>⚠️ Device Offline</Text>
        </View>
      )}

      {state.breadcrumb.length > 0 && (
        <BreadcrumbNav
          items={state.breadcrumb}
          onNavigate={handleBreadcrumbNavigate}
        />
      )}

      {state.loading && !state.refreshing && (
        <View style={styles.loadingContainer} testID="loading-indicator">
          <ActivityIndicator size="large" color="#0066cc" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      )}

      {state.error && !state.loading && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{state.error}</Text>
          <TouchableOpacity
            testID="retry-button"
            onPress={handleRetry}
            style={styles.retryButton}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {!state.loading && !state.error && displayItems.length === 0 && (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>📁</Text>
          <Text style={styles.emptyMessage}>No files or folders</Text>
        </View>
      )}

      {!state.loading && !state.error && displayItems.length > 0 && (
        <FlatList
          data={displayItems}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={state.refreshing}
              onRefresh={() => {
                setState((prev) => ({ ...prev, refreshing: true }));
                loadDrives().finally(() =>
                  setState((prev) => ({ ...prev, refreshing: false }))
                );
              }}
            />
          }
          scrollEnabled={true}
        />
      )}

      <DownloadProgress
        visible={!!downloading}
        fileName={downloading?.name || ''}
        percent={downloading?.percent || 0}
        bytesDownloaded={downloading?.bytesDownloaded || 0}
        totalBytes={downloading?.totalBytes || 0}
        onCancel={() => setDownloading(null)}
      />

      <PasswordModal
        visible={passwordPrompt.visible}
        fileName={passwordPrompt.fileName}
        onVerify={handleVerifyPassword}
        onCancel={() => setPasswordPrompt((prev) => ({ ...prev, visible: false }))}
        loading={passwordLoading}
        error={passwordError}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  offlineBar: {
    backgroundColor: '#fff3cd',
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  offlineText: {
    fontSize: 14,
    color: '#856404',
    fontWeight: '500',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#666',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  errorText: {
    fontSize: 16,
    color: '#d32f2f',
    marginBottom: 16,
    textAlign: 'center',
  },
  retryButton: {
    paddingVertical: 12,
    paddingHorizontal: 32,
    backgroundColor: '#0066cc',
    borderRadius: 6,
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: 'white',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyMessage: {
    fontSize: 16,
    color: '#666',
  },
});

export default FileBrowserScreen;
