import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { deviceService, Device } from '../services/device.service';
import { authService } from '../services/auth.service';
import { errorMessage } from '../services/api';
import DeviceCard from '../components/DeviceCard';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { colors, spacing } from '../theme';
import { confirmAction } from '../utils/confirm';

const DeviceListScreen: React.FC = () => {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const navigation = useNavigation<any>();

  const loadDevices = useCallback(async (): Promise<void> => {
    try {
      setError('');
      setDevices(await deviceService.getDevices());
    } catch (err: any) {
      setError(errorMessage(err, 'Failed to load devices'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    navigation.setOptions?.({
      headerRight: () => (
        <View style={styles.headerActions}>
          <Pressable onPress={() => navigation.navigate('SharedLinks')} style={styles.headerAction} testID="shared-links-button" hitSlop={8}>
            <Ionicons name="share-social-outline" size={20} color={colors.primary} />
            <Text style={[styles.headerActionText, { color: colors.primary }]}>Shared</Text>
          </Pressable>
          <Pressable onPress={() => authService.logout()} style={styles.headerAction} testID="logout-button" hitSlop={8}>
            <Ionicons name="log-out-outline" size={20} color={colors.textMuted} />
            <Text style={styles.headerActionText}>Sign out</Text>
          </Pressable>
        </View>
      ),
    });
  }, [navigation]);

  // Refresh when coming back (e.g. after adding a device)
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
    confirmAction(
      'Remove device?',
      `${device.name} will no longer be reachable online. Its agent will need to be paired again.`,
      'Remove',
      async () => {
        try {
          await deviceService.deleteDevice(device.id);
          await loadDevices();
        } catch (err: any) {
          Alert.alert('Could not remove device', errorMessage(err, 'Please try again.'));
        }
      }
    );
  };

  const handleRetry = (): void => {
    setLoading(true);
    loadDevices();
  };

  if (loading) {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} testID="devices-loading-indicator" />
        <Text style={styles.loadingText}>Loading devices…</Text>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <EmptyState icon="cloud-offline-outline" tone="danger" title="Failed to load devices" message={error}>
          <Button title="Retry" icon="refresh" onPress={handleRetry} testID="retry-button" />
        </EmptyState>
      </Screen>
    );
  }

  if (devices.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="desktop-outline"
          title="No computers yet"
          message="Run the PCS agent on a computer, then add it here with the pairing code it shows."
        >
          <Button title="Add Device" icon="add" onPress={handleAddDevice} />
        </EmptyState>
      </Screen>
    );
  }

  const onlineCount = devices.filter((d) => d.status === 'online').length;

  return (
    <Screen>
      <FlatList
        data={devices}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>My Devices</Text>
              <Text style={styles.subtitle}>
                {devices.length} computer{devices.length !== 1 ? 's' : ''} · {onlineCount} online
              </Text>
            </View>
            <Button title="Add" icon="add" onPress={handleAddDevice} testID="add-device-button" style={styles.addButton} />
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <DeviceCard device={item} onPress={() => handleDeviceTap(item)} onRemove={() => handleRemoveDevice(item)} />
        )}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} testID="devices-refresh-control" />
        }
        ListFooterComponent={<Text style={styles.hint}>Tap a computer to browse its files.</Text>}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: 14,
    color: colors.textMuted,
  },
  list: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  addButton: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
  },
  separator: {
    height: spacing.md,
  },
  hint: {
    textAlign: 'center',
    fontSize: 13,
    color: colors.textFaint,
    marginTop: spacing.xl,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  headerActionText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '500',
  },
});

export default DeviceListScreen;
