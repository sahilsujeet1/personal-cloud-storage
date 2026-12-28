import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { deviceService } from '../services/device.service';
import { errorCode, errorMessage } from '../services/api';
import { AvailableVolume, storageService } from '../services/storage.service';
import { refreshStorageOverview, useStorageOverview } from '../state/storageOverview';
import { Button } from '../components/ui/Button';
import { Checkbox } from '../components/ui/Checkbox';
import { TextField } from '../components/ui/TextField';
import { PasswordModal } from '../components/PasswordModal';
import { formatFileSize } from '../utils/format';
import { notify } from '../utils/confirm';
import { colors, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

const CODE_PATTERN = /^[BCDFGHJKMNPQRSTVWXYZ23456789]{6}$/;
const MIN_PASSWORD = 4;

const STEPS = [
  { title: 'Start the PCS agent', detail: 'On the computer whose drives you want online, run: npm run agent' },
  { title: 'Find the pairing code', detail: 'The agent shows a 6-character code, valid for 60 minutes.' },
  { title: 'Enter it below', detail: 'The computer appears in My Devices as soon as you confirm.' },
];

type Tab = 'storage' | 'computer';
type Unlock = { kind: 'device'; deviceId: string; name: string } | { kind: 'storage'; storageId: string; deviceId: string; name: string };

const volumeId = (v: Pick<AvailableVolume, 'deviceId' | 'key'>) => `${v.deviceId}:${v.key}`;

/** Add a disk attached to one of your computers, or pair a new computer. */
const AddDeviceScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const preselected: string | undefined = route.params?.volumeKey
    ? volumeId({ deviceId: route.params.deviceId, key: route.params.volumeKey })
    : undefined;

  const { overview, error: overviewError } = useStorageOverview();
  const [hasComputers, setHasComputers] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab | null>(preselected ? 'storage' : null);

  useEffect(() => {
    deviceService
      .getDevices()
      .then((list) => setHasComputers(list.length > 0))
      .catch(() => setHasComputers(true));
  }, []);
  // Storage first: the server's own disks need no computer setup at all
  const activeTab: Tab = tab ?? 'storage';

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.column}>
        <Text style={styles.title}>Add device</Text>
        <Text style={styles.subtitle}>Register a disk attached to one of your computers, or pair a new computer.</Text>

        <View style={styles.tabs} accessibilityRole="tablist">
          {(
            [
              ['storage', 'Storage on my computers', 'save-outline'],
              ['computer', 'New computer', 'desktop-outline'],
            ] as const
          ).map(([key, label, icon]) => (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={({ focused }) => [styles.tab, activeTab === key && styles.tabActive, tvFocus(focused)]}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === key }}
              testID={`add-tab-${key}`}
            >
              <Ionicons name={icon} size={16} color={activeTab === key ? colors.primary : colors.textMuted} />
              <Text style={[styles.tabText, activeTab === key && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {activeTab === 'storage' ? (
          <StorageTab
            available={overview?.available ?? null}
            outdated={overview?.outdatedDevices ?? []}
            host={overview?.host ?? null}
            hostRemoved={overview?.hostRemoved ?? null}
            noComputers={hasComputers === false && !overview?.host && !overview?.hostRemoved}
            onPair={() => setTab('computer')}
            failed={overviewError && !overview}
            preselected={preselected}
            onDone={() => navigation.goBack()}
          />
        ) : (
          <PairingTab onDone={() => navigation.goBack()} />
        )}
      </View>
    </ScrollView>
  );
};

// ---- storage ----------------------------------------------------------------------

interface StorageTabProps {
  available: AvailableVolume[] | null;
  outdated: { id: string; name: string }[];
  host: { deviceId: string; name: string; online: boolean } | null;
  hostRemoved: { name: string } | null;
  noComputers: boolean;
  onPair: () => void;
  failed: boolean;
  preselected?: string;
  onDone: () => void;
}

const StorageTab: React.FC<StorageTabProps> = ({ available, outdated, host, hostRemoved, noComputers, onPair, failed, preselected, onDone }) => {
  const [showSystem, setShowSystem] = useState(false);
  const [selected, setSelected] = useState<string | undefined>(preselected);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [confirmSystem, setConfirmSystem] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unlock, setUnlock] = useState<Unlock | null>(null);
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const retry = useRef<(() => void) | null>(null);

  const volumes = useMemo(() => (available || []).filter((v) => showSystem || !v.isSystem || volumeId(v) === selected), [available, showSystem, selected]);
  const hiddenSystem = (available || []).filter((v) => v.isSystem).length;
  const volume = (available || []).find((v) => volumeId(v) === selected);

  const select = (v: AvailableVolume) => {
    setSelected(volumeId(v));
    setName(v.name);
    setPassword('');
    setConfirm('');
    setConfirmSystem(false);
    setError('');
  };

  // A preselected disk (from the "new disk" notice) gets its suggested name once it's known
  useEffect(() => {
    if (volume && !name) setName(volume.name);
  }, [volume, name]);

  const register = async () => {
    if (!volume) return;
    if (password && password.length < MIN_PASSWORD) return setError(`Use a password of at least ${MIN_PASSWORD} characters`);
    if (password !== confirm) return setError('The passwords don’t match');
    if (volume.isSystem && !confirmSystem) return setError('Confirm that you want to share the whole system drive');
    setBusy(true);
    setError('');
    try {
      const storage = await storageService.register(volume, { name, password, confirmSystem });
      await refreshStorageOverview();
      notify('Disk registered', `${storage.name} on ${volume.deviceName} can now be reached from anywhere${storage.isPasswordProtected ? ' with its password' : ''}.`);
      onDone();
    } catch (err: any) {
      const code = errorCode(err);
      const data = err?.response?.data || {};
      if (code === 'INVALID_PASSWORD') {
        retry.current = register;
        setUnlock({ kind: 'device', deviceId: volume.deviceId, name: volume.deviceName });
      } else if (code === 'STORAGE_LOCKED') {
        retry.current = register;
        setUnlock({ kind: 'storage', storageId: data.storageId, deviceId: volume.deviceId, name: data.storageName || 'storage' });
      } else {
        setError(errorMessage(err, 'Could not register the disk'));
      }
    } finally {
      setBusy(false);
    }
  };

  const [addingServer, setAddingServer] = useState(false);
  const addServer = async () => {
    setAddingServer(true);
    try {
      await storageService.addServerComputer();
      await refreshStorageOverview();
    } catch (err) {
      notify('Could not add this computer', errorMessage(err, 'Please try again.'));
    } finally {
      setAddingServer(false);
    }
  };

  const handleUnlock = async (value: string) => {
    if (!unlock) return;
    setUnlocking(true);
    setUnlockError('');
    try {
      if (unlock.kind === 'device') await deviceService.unlock(unlock.deviceId, value);
      else await storageService.unlock(unlock.storageId, unlock.deviceId, value);
      setUnlock(null);
      retry.current?.();
      retry.current = null;
    } catch (err) {
      setUnlockError(errorMessage(err, 'Incorrect password'));
    } finally {
      setUnlocking(false);
    }
  };

  if (available === null) {
    return (
      <View style={[styles.card, styles.centered]}>
        {failed ? (
          <Text style={styles.muted}>Could not check your computers. Pull to refresh or try again.</Text>
        ) : (
          <>
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.muted, { marginTop: spacing.sm }]}>Looking for disks on your computers…</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <View>
      {hostRemoved && (
        <View style={styles.card} testID="server-computer-removed">
          <View style={styles.serverRow}>
            <View style={styles.volumeIcon}>
              <Ionicons name="desktop-outline" size={22} color={colors.primary} />
            </View>
            <View style={styles.volumeInfo}>
              <Text style={styles.volumeName} numberOfLines={1}>
                {hostRemoved.name}
              </Text>
              <Text style={styles.volumeMeta}>The computer running PCS. Add it back to list and register its disks; nothing to install.</Text>
            </View>
          </View>
          <Button title="Add this computer" icon="add" loadingTitle="Adding…" onPress={addServer} loading={addingServer} testID="add-server-computer" />
        </View>
      )}

      {outdated.length > 0 && (
        <View style={styles.notice} testID="outdated-agent-notice">
          <Ionicons name="refresh-circle-outline" size={20} color={colors.warning} />
          <Text style={styles.noticeText}>
            Restart the PCS agent on {outdated.map((d) => d.name).join(', ')} to detect disks attached to it.
          </Text>
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Disks found</Text>
          <View style={styles.live}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Live</Text>
          </View>
        </View>
        <Text style={styles.muted}>
          {host
            ? 'Disks of this server and of your computers running the PCS agent. Attach a disk and it appears here within a few seconds.'
            : 'Attach a disk to a computer running the PCS agent; it appears here within a few seconds.'}
        </Text>

        {host && !host.online && (
          <View style={styles.hostStarting} testID="host-starting">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.muted}>Looking for disks on this server…</Text>
          </View>
        )}

        {volumes.length === 0 ? (
          noComputers ? (
            <View style={styles.emptyVolumes} testID="no-computers">
              <Ionicons name="desktop-outline" size={28} color={colors.textFaint} />
              <Text style={[styles.muted, styles.centerText]}>
                No computer is connected to your account yet. Disks are reached through the computer they are attached to: pair it once and its disks show up here.
              </Text>
              <Button title="Pair a computer" icon="link" variant="secondary" onPress={onPair} testID="pair-computer-instead" />
            </View>
          ) : (
            <View style={styles.emptyVolumes} testID="no-new-disks">
              <Ionicons name="save-outline" size={28} color={colors.textFaint} />
              <Text style={styles.muted}>No new disks right now.</Text>
            </View>
          )
        ) : (
          volumes.map((v) => {
            const isSelected = volumeId(v) === selected;
            return (
              <View key={volumeId(v)} style={[styles.volume, isSelected && styles.volumeSelected]}>
                <Pressable
                  style={({ focused }) => [styles.volumeRow, tvFocus(focused)]}
                  onPress={() => v.registrable && select(v)}
                  disabled={!v.registrable}
                  testID={`volume-${v.key}`}
                >
                  <View style={styles.volumeIcon}>
                    <Ionicons name={v.removable ? 'save-outline' : 'server-outline'} size={22} color={v.registrable ? colors.primary : colors.textFaint} />
                  </View>
                  <View style={styles.volumeInfo}>
                    <Text style={styles.volumeName} numberOfLines={1}>
                      {v.name}
                    </Text>
                    <Text style={styles.volumeMeta} numberOfLines={1}>
                      {host && v.deviceId === host.deviceId ? 'on this server' : `on ${v.deviceName}`}
                      {v.totalBytes ? ` · ${formatFileSize(v.totalBytes)}` : ''}
                      {v.removable ? ' · removable' : ''}
                      {v.isSystem ? ' · system drive' : ''}
                    </Text>
                    {!v.registrable && v.reason ? <Text style={styles.reason}>{v.reason}</Text> : null}
                  </View>
                  {v.registrable && !isSelected && <Text style={styles.link}>Register</Text>}
                </Pressable>

                {isSelected && (
                  <View style={styles.form} testID="register-form">
                    <TextField label="Name" icon="pricetag-outline" value={name} onChangeText={setName} editable={!busy} testID="storage-name-input" />
                    <TextField
                      label="Password (optional)"
                      icon="key-outline"
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Asked before its files can be opened"
                      secureTextEntry
                      editable={!busy}
                      testID="storage-password-input"
                    />
                    {password ? (
                      <TextField label="Confirm password" icon="key-outline" value={confirm} onChangeText={setConfirm} secureTextEntry editable={!busy} testID="storage-confirm-input" />
                    ) : null}
                    {v.isSystem && (
                      <Pressable style={({ focused }) => [styles.confirmRow, tvFocus(focused)]} onPress={() => setConfirmSystem(!confirmSystem)} testID="confirm-system-drive">
                        <Checkbox checked={confirmSystem} />
                        <Text style={styles.confirmText}>Make the whole system drive (including Windows/system folders) reachable online</Text>
                      </Pressable>
                    )}
                    {error ? (
                      <View style={styles.error} testID="register-error">
                        <Ionicons name="alert-circle" size={16} color={colors.danger} />
                        <Text style={styles.errorText}>{error}</Text>
                      </View>
                    ) : null}
                    <View style={styles.formButtons}>
                      <Button title="Cancel" variant="secondary" onPress={() => setSelected(undefined)} disabled={busy} style={styles.flex} />
                      <Button title="Register disk" loadingTitle="Registering…" icon="checkmark" onPress={register} loading={busy} style={styles.flex} testID="register-storage-button" />
                    </View>
                  </View>
                )}
              </View>
            );
          })
        )}

        {hiddenSystem > 0 && (
          <View style={styles.systemToggle}>
            <Text style={styles.muted}>Show system drives</Text>
            <Switch value={showSystem} onValueChange={setShowSystem} testID="show-system-drives" />
          </View>
        )}
      </View>

      <PasswordModal
        visible={!!unlock}
        fileName={unlock?.name || ''}
        message={unlock?.kind === 'storage' ? 'This disk contains (or is inside) a password-protected storage. Enter that password to continue.' : undefined}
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
    </View>
  );
};

// ---- pairing ----------------------------------------------------------------------

/** Pair a PC using the code printed by its PCS agent. */
const PairingTab: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async (): Promise<void> => {
    const normalized = code.trim().toUpperCase();
    if (!CODE_PATTERN.test(normalized)) {
      setError('Enter the 6-character code shown by the PCS agent');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await deviceService.confirmPairing(normalized, name, password);
      onDone();
    } catch (err: any) {
      setError(errorMessage(err, 'Could not add the device'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <View style={styles.card}>
        {STEPS.map((step, index) => (
          <View key={step.title} style={[styles.step, index < STEPS.length - 1 && styles.stepDivider]}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{index + 1}</Text>
            </View>
            <View style={styles.stepText}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepDetail}>{step.detail}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Pairing code</Text>
        <TextInput
          style={[styles.codeInput, error ? styles.codeInputError : null]}
          value={code}
          onChangeText={(text) => {
            setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, ''));
            setError('');
          }}
          placeholder="X7K9M2"
          placeholderTextColor={colors.border}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          editable={!loading}
          onSubmitEditing={handleConfirm}
          testID="pairing-code-input"
        />
        {error ? (
          <View style={styles.error} testID="add-device-error">
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.optional}>
          <TextField
            label="Name (optional)"
            icon="desktop-outline"
            value={name}
            onChangeText={setName}
            placeholder="Defaults to the computer's name"
            editable={!loading}
          />
          <TextField
            label="Device password (optional)"
            icon="key-outline"
            value={password}
            onChangeText={setPassword}
            placeholder="Asked each session before opening files"
            secureTextEntry
            editable={!loading}
          />
        </View>

        <Button
          title="Add device"
          loadingTitle="Adding…"
          icon="link"
          onPress={handleConfirm}
          loading={loading}
          disabled={code.length === 0}
          testID="confirm-pairing-button"
        />
      </View>
    </>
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
    maxWidth: 560,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    marginBottom: spacing.lg,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
  },
  tabActive: {
    backgroundColor: colors.surface,
    ...shadow,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.primary,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow,
  },
  centered: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  liveText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.success,
  },
  muted: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 4,
  },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  hostStarting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  centerText: {
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  emptyVolumes: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.xs,
  },
  volume: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  volumeSelected: {
    borderColor: colors.primary,
  },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
  },
  volumeIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  volumeInfo: {
    flex: 1,
    minWidth: 0,
  },
  volumeName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  volumeMeta: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  reason: {
    fontSize: 12,
    color: colors.warning,
    marginTop: 4,
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  form: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  formButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  flex: {
    flex: 1,
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  confirmText: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
  },
  systemToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
  },
  step: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  stepDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepNumberText: {
    color: colors.primary,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  stepDetail: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.sm,
  },
  codeInput: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  codeInputError: {
    borderColor: colors.danger,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    flex: 1,
  },
  optional: {
    marginTop: spacing.xl,
  },
});

export default AddDeviceScreen;
