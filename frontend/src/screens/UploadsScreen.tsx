import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { uploadService, UploadSummary } from '../services/upload.service';
import { errorMessage } from '../services/api';
import { uploadManager, useUploads } from '../state/uploads';
import { UploadRow } from '../components/UploadPanel';
import { Button } from '../components/ui/Button';
import { useScrollJump } from '../components/ScrollJump';
import { EmptyState } from '../components/ui/EmptyState';
import { pickUploads } from '../utils/pickUploads';
import { formatDate, formatFileSize } from '../utils/format';
import { confirmAction, notify } from '../utils/confirm';
import { colors, radius, shadow, spacing } from '../theme';
import { isTV, tvFocus } from '../tv';

const destination = (u: UploadSummary) => [u.deviceName, ...u.path.split('/').filter(Boolean)].join(' › ');

/** Uploads in progress, uploads interrupted by a reload, and the history. */
const UploadsScreen: React.FC = () => {
  const jump = useScrollJump();
  const items = useUploads();
  const [history, setHistory] = useState<UploadSummary[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError('');
      setHistory(await uploadService.history());
    } catch (err) {
      setError(errorMessage(err, 'Could not load the upload history'));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh the history when an upload in this session finishes
  useEffect(() => uploadManager.onCompleted(() => load()), [load]);

  const inSession = useMemo(() => new Set(items.map((i) => i.uploadId).filter(Boolean)), [items]);
  const current = items.filter((i) => i.status !== 'completed' && i.status !== 'cancelled');
  const interrupted = (history || []).filter((u) => (u.status === 'active' || u.status === 'paused') && !inSession.has(u.id));
  const finished = (history || []).filter((u) => u.status === 'completed' || u.status === 'cancelled');

  const resumeInterrupted = async (upload: UploadSummary) => {
    try {
      const files = await pickUploads('files');
      if (files.length === 0) return;
      const file = files.find((f) => f.name === upload.name && f.size === upload.size) || files[0];
      uploadManager.resumeWithFile(upload, file);
    } catch (err: any) {
      notify('Can’t resume', err?.message || 'Choose the same file again');
    }
  };

  const cancelInterrupted = (upload: UploadSummary) =>
    confirmAction('Cancel upload?', `What reached ${upload.deviceName} of ${upload.name} will be deleted.`, 'Cancel upload', async () => {
      await uploadService.cancel(upload.id).catch(() => {});
      load();
    });

  const clearFinished = async () => {
    uploadManager.clearFinished();
    await uploadService.clearFinished().catch(() => {});
    load();
  };

  if (history === null && !error) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const nothing = current.length === 0 && interrupted.length === 0 && finished.length === 0;

  return (
    <View style={styles.page}>
      <ScrollView
        {...jump.listProps}
        style={styles.page}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <View style={styles.column}>
          {/* TV: no pull-to-refresh with a remote */}
          {isTV && (
            <Button
              title="Refresh"
              icon="refresh"
              variant="secondary"
              loading={refreshing}
              onPress={() => { setRefreshing(true); load(); }}
              style={styles.refreshButton}
              testID="uploads-refresh-button"
            />
          )}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {nothing ? (
            <EmptyState icon="cloud-upload-outline" title="No uploads yet" message="Open a folder on one of your computers and choose Upload." />
          ) : null}

          {current.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>In progress</Text>
              <View style={styles.card}>
                {current.map((item) => (
                  <UploadRow key={item.key} item={item} />
                ))}
              </View>
            </>
          )}

          {interrupted.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Interrupted</Text>
              <View style={styles.card}>
                {interrupted.map((u) => (
                  <View key={u.id} style={styles.row} testID={`interrupted-${u.name}`}>
                    <Ionicons name="pause-circle-outline" size={22} color={colors.warning} />
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {u.name}
                      </Text>
                      <Text style={styles.rowMeta} numberOfLines={2}>
                        {formatFileSize(u.receivedBytes)} of {formatFileSize(u.size)} to {destination(u)}
                        {u.error ? ` · ${u.error}` : ''}
                      </Text>
                    </View>
                    <Button title="Choose file to resume" variant="secondary" onPress={() => resumeInterrupted(u)} style={styles.rowButton} testID={`resume-interrupted-${u.name}`} />
                    <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => cancelInterrupted(u)} hitSlop={8} accessibilityLabel="Cancel upload">
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ))}
              </View>
            </>
          )}

          {finished.length > 0 && (
            <>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, styles.sectionInline]}>History</Text>
                <Pressable style={({ focused }) => tvFocus(focused)} onPress={clearFinished} hitSlop={6} testID="clear-upload-history">
                  <Text style={styles.link}>Clear</Text>
                </Pressable>
              </View>
              <View style={styles.card}>
                {finished.map((u) => (
                  <View key={u.id} style={styles.row} testID={`history-${u.name}`}>
                    <Ionicons
                      name={u.status === 'completed' ? 'checkmark-circle' : 'close-circle-outline'}
                      size={22}
                      color={u.status === 'completed' ? colors.success : colors.textFaint}
                    />
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {u.finalName || u.name}
                      </Text>
                      <Text style={styles.rowMeta} numberOfLines={1}>
                        {u.status === 'completed' ? formatFileSize(u.size) : 'Cancelled'} · {destination(u)} · {formatDate(u.completedAt || u.updatedAt)}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
      {jump.buttons}
    </View>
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
    paddingBottom: 140,
  },
  column: {
    width: '100%',
    maxWidth: 720,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
    marginTop: spacing.lg,
  },
  refreshButton: {
    alignSelf: 'flex-end',
    marginTop: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionInline: {
    marginTop: 0,
    marginBottom: 0,
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    ...shadow,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  rowMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
  },
  rowButton: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.md,
  },
});

export default UploadsScreen;
