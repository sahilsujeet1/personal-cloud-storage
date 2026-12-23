import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
  SafeAreaView,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { deviceService, Device } from '../services/device.service';
import { authService } from '../services/auth.service';
import { errorMessage } from '../services/api';
import DeviceCard from '../components/DeviceCard';

const DeviceListScreen: React.FC = () => {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const navigation = useNavigation<any>();

  const loadDevices = useCallback(async (): Promise<void> => {
    try {
      setError('');
      const data = await deviceService.getDevices();
      setDevices(data);
    } catch (err: any) {
      setError(errorMessage(err, 'Failed to load devices'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Load devices on mount
  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    navigation.setOptions?.({
      headerRight: () => (
        <TouchableOpacity onPress={() => authService.logout()} style={styles.headerAction} testID="logout-button">
          <Text style={styles.headerActionText}>Sign out</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation]);

  // Refresh devices when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      loadDevices();
    }, [loadDevices])
  );

  const handleRefresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    await loadDevices();
  }, [loadDevices]);

  const handleDeviceTap = (device: Device): void => {
    navigation.navigate('FileBrowser', {
      deviceId: device.id,
      deviceName: device.name,
      isPasswordProtected: device.isPasswordProtected,
    });
  };

  const handleAddDevice = (): void => {
    navigation.navigate('AddDevice');
  };

  const handleRemoveDevice = (device: Device): void => {
    const remove = async () => {
      try {
        await deviceService.deleteDevice(device.id);
        await loadDevices();
      } catch (err: any) {
        Alert.alert('Could not remove device', errorMessage(err, 'Please try again.'));
      }
    };
    Alert.alert(
      'Remove device?',
      `${device.name} will no longer be reachable online. Its agent will need to be paired again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: remove },
      ]
    );
  };

  const handleRetry = (): void => {
    setLoading(true);
    loadDevices();
  };

  const renderEmptyState = (): React.ReactElement => (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyTitle}>No Devices Found</Text>
      <Text style={styles.emptyMessage}>
        Run the PCS agent on a computer, then add it here with the code it shows
      </Text>
      <TouchableOpacity
        style={styles.emptyButton}
        onPress={handleAddDevice}
      >
        <Text style={styles.emptyButtonText}>Add Device</Text>
      </TouchableOpacity>
    </View>
  );

  const renderErrorState = (): React.ReactElement => (
    <View style={styles.errorContainer}>
      <Text style={styles.errorTitle}>Failed to Load Devices</Text>
      <Text style={styles.errorMessage}>{error}</Text>
      <TouchableOpacity
        style={styles.retryButton}
        onPress={handleRetry}
        testID="retry-button"
      >
        <Text style={styles.retryButtonText}>Retry</Text>
      </TouchableOpacity>
    </View>
  );

  const renderLoadingState = (): React.ReactElement => (
    <View style={styles.centerContainer}>
      <ActivityIndicator
        size="large"
        color="#1976d2"
        testID="devices-loading-indicator"
      />
      <Text style={styles.loadingText}>Loading devices...</Text>
    </View>
  );

  if (loading) {
    return renderLoadingState();
  }

  if (error) {
    return renderErrorState();
  }

  if (!devices || devices.length === 0) {
    return renderEmptyState();
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.titleContainer}>
          <Text style={styles.title}>My Devices</Text>
          <Text style={styles.subtitle}>{devices.length} device{devices.length !== 1 ? 's' : ''}</Text>
        </View>
        <TouchableOpacity
          style={styles.addButton}
          onPress={handleAddDevice}
          testID="add-device-button"
        >
          <Text style={styles.addButtonText}>+</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={devices}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.deviceCardContainer}
            onPress={() => handleDeviceTap(item)}
            onLongPress={() => handleRemoveDevice(item)}
            testID={`device-button-${item.id}`}
          >
            <DeviceCard device={item} />
          </TouchableOpacity>
        )}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            testID="devices-refresh-control"
          />
        }
        contentContainerStyle={styles.listContent}
        scrollEnabled={true}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  headerAction: {
    paddingHorizontal: 16,
  },
  headerActionText: {
    color: '#1976d2',
    fontSize: 15,
    fontWeight: '600',
  },
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  titleContainer: {
    flex: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  subtitle: {
    fontSize: 12,
    color: '#999',
    marginTop: 4,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1976d2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButtonText: {
    fontSize: 24,
    color: '#fff',
    fontWeight: '600',
  },
  deviceCardContainer: {
    marginHorizontal: 12,
    marginVertical: 6,
    borderRadius: 8,
  },
  listContent: {
    paddingTop: 8,
    paddingBottom: 16,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#666',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  emptyMessage: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  emptyButton: {
    backgroundColor: '#1976d2',
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
  },
  emptyButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 20,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#d32f2f',
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: '#1976d2',
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default DeviceListScreen;
