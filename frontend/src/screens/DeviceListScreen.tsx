import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { deviceService, Device } from '../services/device.service';
import { errorCode, errorMessage } from '../services/api';
import { Storage, storageService } from '../services/storage.service';
import { useDismissedVolumes, useStorageOverview } from '../state/storageOverview';
import DeviceCard from '../components/DeviceCard';
import StorageCard from '../components/StorageCard';
import { ConnectionStatus } from '../components/ConnectionStatus';
import { ServerSettings } from '../components/ServerSettings';
import { useScrollJump } from '../components/ScrollJump';
import { PasswordModal } from '../components/PasswordModal';
import { StoragePasswordModal } from '../components/StoragePasswordModal';
import { TextPromptModal } from '../components/TextPromptModal';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';
import { confirmAction, notify } from '../utils/confirm';
import { isTV, tvFocus } from '../tv';

const DEVICE_POLL_MS = 15_000;

type Unlock = { kind: 'device'; deviceId: string; name: string } | { kind: 'storage'; storageId: string; deviceId: string; name: string };

const DeviceListScreen: React.FC = () => {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const navigation = useNavigation<any>();
  const jump = useScrollJump();
  const { overview, refresh: refreshStorage } = useStorageOverview();
  const [dismissed, dismiss] = useDismissedVolumes();

  const [menuFor, setMenuFor] = useState<Storage | null>(null);
  const [renaming, setRenaming] = useState<Storage | null>(null);
  const [passwordFor, setPasswordFor] = useState<Storage | null>(null);
  const [unlock, setUnlock] = useState<Unlock | null>(null);
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const retry = useRef<(() => Promise<void>) | null>(null);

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


  // Refresh when coming back (e.g. after adding a device), and keep online
  // status current while visible (a computer that just connected shows up as online)
  useFocusEffect(
    useCallback(() => {
      loadDevices();
      refreshStorage();
      const timer = setInterval(() => loadDevices(), DEVICE_POLL_MS);
      return () => clearInterval(timer);
    }, [loadDevices, refreshStorage])
  );

  // The server's computer comes online a moment after it is first created
  const hostOnline = overview?.host?.online;
  useEffect(() => {
    if (hostOnline) loadDevices();
  }, [hostOnline, loadDevices]);

  const handleRefresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    await Promise.all([loadDevices(), refreshStorage()]);
  }, [loadDevices, refreshStorage]);

  const handleDeviceTap = (device: Device): void => {
    navigation.navigate('FileBrowser', {
      deviceId: device.id,
      deviceName: device.name,
      isPasswordProtected: device.isPasswordProtected,
    });
  };

  const openStorage = (storage: Storage): void => {
    const device = devices.find((d) => d.id === storage.deviceId);
    navigation.navigate('FileBrowser', {
      deviceId: storage.deviceId,
      deviceName: storage.deviceName,
      isPasswordProtected: !!device?.isPasswordProtected && storage.deviceLocked,
      initialRootId: storage.rootId,
    });
  };

  /** Runs an action, asking for the computer or storage password first if it needs one. */
  const runProtected = async (storage: Storage, action: () => Promise<void>, failure: string): Promise<void> => {
    try {
      await action();
    } catch (err: any) {
      const code = errorCode(err);
      if (code === 'INVALID_PASSWORD') {
        retry.current = () => runProtected(storage, action, failure);
        setUnlock({ kind: 'device', deviceId: storage.deviceId, name: storage.deviceName });
      } else if (code === 'STORAGE_LOCKED') {
        const data = err?.response?.data || {};
        retry.current = () => runProtected(storage, action, failure);
        setUnlock({ kind: 'storage', storageId: data.storageId, deviceId: storage.deviceId, name: data.storageName || storage.name });
      } else {
        notify(failure, errorMessage(err, 'Please try again.'));
      }
    }
  };

  const handleUnlock = async (password: string): Promise<void> => {
    if (!unlock) return;
    setUnlocking(true);
    setUnlockError('');
    try {
      if (unlock.kind === 'device') await deviceService.unlock(unlock.deviceId, password);
      else await storageService.unlock(unlock.storageId, unlock.deviceId, password);
      setUnlock(null);
      const next = retry.current;
      retry.current = null;
      await next?.();
    } catch (err: any) {
      setUnlockError(errorMessage(err, 'Incorrect password'));
    } finally {
      setUnlocking(false);
    }
  };

  const handleRemoveDevice = (device: Device): void => {
    confirmAction(
      'Remove device?',
      `${device.name} will no longer be reachable online. Its agent will need to be paired again.`,
      'Remove',
      async () => {
        try {
          await deviceService.deleteDevice(device.id);
          await Promise.all([loadDevices(), refreshStorage()]);
        } catch (err: any) {
          notify('Could not remove device', errorMessage(err, 'Please try again.'));
        }
      }
    );
  };

  const removeStorage = (storage: Storage): void => {
    confirmAction(
      'Stop sharing this storage?',
      `${storage.name} will no longer be reachable online. Nothing on it is deleted.`,
      'Stop sharing',
      () =>
        runProtected(
          storage,
          async () => {
            await storageService.remove(storage);
            await refreshStorage();
          },
          'Could not remove storage'
        )
    );
  };

  const newVolumes = (overview?.available || []).filter((v) => v.registrable && !v.isSystem && !dismissed.has(`${v.deviceId}:${v.key}`));
  const storages = overview?.storages || [];
  const outdated = overview?.outdatedDevices || [];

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
          <Button title="Retry" icon="refresh" onPress={() => { setLoading(true); loadDevices(); }} testID="retry-button" />
          {/* The server may have moved (another address, Wi-Fi vs internet): change it here too */}
          <View style={styles.serverCard}>
            <ServerSettings onChanged={() => { setLoading(true); loadDevices(); }} />
          </View>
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
          <Button title="Add Device" icon="add" onPress={() => navigation.navigate('AddDevice')} />
        </EmptyState>
      </Screen>
    );
  }

  const onlineCount = devices.filter((d) => d.status === 'online').length;

  const header = (
    <View>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>My Devices</Text>
          <Text style={styles.subtitle}>
            {devices.length} computer{devices.length !== 1 ? 's' : ''} · {onlineCount} online
          </Text>
        </View>
        {/* TV: no pull-to-refresh with a remote */}
        {isTV && (
          <Button title="Refresh" icon="refresh" variant="secondary" loading={refreshing} onPress={handleRefresh} testID="devices-refresh-button" style={styles.addButton} />
        )}
        <Button title="Add" icon="add" onPress={() => navigation.navigate('AddDevice')} testID="add-device-button" style={styles.addButton} />
      </View>

      {newVolumes.length > 0 && (
        <View style={styles.banner} testID="new-storage-banner">
          <Ionicons name="save-outline" size={22} color={colors.primary} />
          <View style={styles.bannerText}>
            <Text style={styles.bannerTitle}>
              {newVolumes.length === 1 ? 'New disk detected' : `${newVolumes.length} new disks detected`}
            </Text>
            <Text style={styles.bannerDetail} numberOfLines={2}>
              {newVolumes.map((v) => `${v.name} on ${v.deviceName}`).join(', ')}
            </Text>
          </View>
          <Button
            title="Register"
            onPress={() => navigation.navigate('AddDevice', { deviceId: newVolumes[0].deviceId, volumeKey: newVolumes[0].key })}
            style={styles.bannerButton}
            testID="register-new-storage"
          />
          <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => dismiss(newVolumes.map((v) => `${v.deviceId}:${v.key}`))} hitSlop={10} accessibilityLabel="Dismiss" testID="dismiss-new-storage">
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      )}

      {outdated.length > 0 && (
        <View style={[styles.banner, styles.warningBanner]} testID="outdated-agent-banner">
          <Ionicons name="refresh-circle-outline" size={22} color={colors.warning} />
          <Text style={[styles.bannerDetail, styles.bannerText]}>
            Restart the PCS agent on {outdated.map((d) => d.name).join(', ')} (npm run agent) to detect disks attached to it.
          </Text>
        </View>
      )}

      <Text style={styles.sectionTitle}>Computers</Text>
    </View>
  );

  const footer = (
    <View>
      <View style={styles.storageHeader}>
        <Text style={[styles.sectionTitle, styles.sectionInline]}>Storage</Text>
        <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => navigation.navigate('AddDevice')} hitSlop={6} testID="add-storage-button">
          <Text style={styles.link}>Add disk</Text>
        </Pressable>
      </View>
      {storages.length === 0 ? (
        <Text style={styles.hint}>
          Disks and folders your computers share appear here. Attach a disk to a computer, then register it with Add disk.
        </Text>
      ) : (
        storages.map((storage) => (
          <View key={`${storage.deviceId}:${storage.rootId}:${storage.id}`} style={styles.storageItem}>
            <StorageCard storage={storage} onPress={() => openStorage(storage)} onMenu={() => setMenuFor(storage)} />
          </View>
        ))
      )}
      <Text style={styles.hint}>{isTV ? 'Select' : 'Tap'} a computer or storage to browse its files.</Text>
      <ConnectionStatus />
    </View>
  );

  const menuItems: { label: string; icon: keyof typeof Ionicons.glyphMap; action: (s: Storage) => void; danger?: boolean; show: (s: Storage) => boolean }[] = [
    { label: 'Open', icon: 'folder-open-outline', action: openStorage, show: (s) => s.deviceOnline && s.status === 'available' },
    { label: 'Rename', icon: 'create-outline', action: (s) => setRenaming(s), show: () => true },
    {
      label: 'Password',
      icon: 'lock-closed-outline',
      action: (s) => setPasswordFor(s),
      show: (s) => s.deviceOnline,
    },
    { label: 'Stop sharing', icon: 'trash-outline', action: removeStorage, danger: true, show: (s) => s.source === 'ui' && !!s.id },
  ];

  return (
    <Screen>
      <FlatList
        {...jump.listProps}
        data={devices}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item, index }) => (
          <DeviceCard device={item} preferredFocus={index === 0} onPress={() => handleDeviceTap(item)} onRemove={() => handleRemoveDevice(item)} />
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} testID="devices-refresh-control" />}
      />
      {jump.buttons}

      <Modal visible={!!menuFor} transparent animationType={MODAL_ANIMATION} onRequestClose={() => setMenuFor(null)}>
        <Pressable focusable={!isTV} style={styles.menuOverlay} onPress={() => setMenuFor(null)}>
          <View style={styles.menu} testID="storage-menu">
            <Text style={styles.menuTitle} numberOfLines={1}>
              {menuFor?.name}
            </Text>
            {menuFor &&
              menuItems
                .filter((item) => item.show(menuFor))
                .map((item) => (
                  <Pressable
                    key={item.label}
                    style={({ pressed, focused }) => [styles.menuItem, pressed && styles.menuItemPressed, tvFocus(focused)]}
                    onPress={() => {
                      const target = menuFor;
                      setMenuFor(null);
                      item.action(target);
                    }}
                    testID={`storage-action-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                  >
                    <Ionicons name={item.icon} size={20} color={item.danger ? colors.danger : colors.text} />
                    <Text style={[styles.menuText, item.danger && { color: colors.danger }]}>{item.label}</Text>
                  </Pressable>
                ))}
          </View>
        </Pressable>
      </Modal>

      <TextPromptModal
        visible={!!renaming}
        title="Rename storage"
        label="Name"
        initialValue={renaming?.name || ''}
        confirmLabel="Rename"
        onCancel={() => setRenaming(null)}
        onSubmit={(name) => {
          const target = renaming!;
          setRenaming(null);
          runProtected(
            target,
            async () => {
              await storageService.rename(target, name);
              await refreshStorage();
            },
            'Could not rename'
          );
        }}
      />

      <StoragePasswordModal
        visible={!!passwordFor}
        storageName={passwordFor?.name || ''}
        isProtected={!!passwordFor?.isPasswordProtected}
        onSubmit={async (password, currentPassword) => {
          let shares: Awaited<ReturnType<typeof storageService.setPassword>> = [];
          try {
            shares = await storageService.setPassword(passwordFor!, password, currentPassword);
          } catch (err: any) {
            if (errorCode(err) === 'INVALID_PASSWORD') {
              throw { response: { data: { error: `Unlock ${passwordFor!.deviceName} first: open it from My Devices.` } } };
            }
            throw err;
          }
          return shares;
        }}
        onClose={(changed) => {
          setPasswordFor(null);
          if (changed) refreshStorage();
        }}
      />

      <PasswordModal
        visible={!!unlock}
        fileName={unlock?.name || ''}
        title={unlock ? `Unlock ${unlock.name}` : ''}
        message={unlock?.kind === 'storage' ? 'This storage is password protected. Enter its password to continue.' : undefined}
        placeholder={unlock?.kind === 'storage' ? 'Storage password' : undefined}
        onVerify={handleUnlock}
        onCancel={() => {
          setUnlock(null);
          setUnlockError('');
          retry.current = null;
        }}
        loading={unlocking}
        error={unlockError}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  serverCard: {
    width: '100%',
    maxWidth: 440,
    marginTop: spacing.lg,
  },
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
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  sectionInline: {
    marginBottom: 0,
  },
  storageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  storageItem: {
    marginBottom: spacing.md,
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  separator: {
    height: spacing.md,
  },
  hint: {
    textAlign: 'center',
    fontSize: 13,
    color: colors.textFaint,
    marginTop: spacing.lg,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#c7d7fe',
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  warningBanner: {
    backgroundColor: colors.warningSoft,
    borderColor: '#fde3b0',
  },
  bannerText: {
    flex: 1,
    minWidth: 0,
  },
  bannerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  bannerDetail: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  bannerButton: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  menu: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  menuItemPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  menuText: {
    fontSize: 15,
    color: colors.text,
  },
});

export default DeviceListScreen;
