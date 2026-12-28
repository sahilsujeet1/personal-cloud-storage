import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { uploadManager, UploadItem, useUploads } from '../state/uploads';
import { useBottomOverlay } from '../state/overlays';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatFileSize } from '../utils/format';
import { pickUploads } from '../utils/pickUploads';
import { notify } from '../utils/confirm';
import { colors, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

const ACTIVE = ['queued', 'uploading', 'completing'];

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return `${Math.ceil(seconds)} s left`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} min left`;
  return `${Math.floor(seconds / 3600)} h ${Math.ceil((seconds % 3600) / 60)} min left`;
}

/** "12 MB of 40 MB · 3.1 MB/s · 9 s left", "Paused", "Saved as photo (1).jpg", … */
export function uploadStatusText(item: UploadItem): string {
  switch (item.status) {
    case 'queued':
      return 'Waiting…';
    case 'uploading': {
      const parts = [`${formatFileSize(item.sent)} of ${formatFileSize(item.size)}`];
      if (item.speed > 0) {
        parts.push(`${formatFileSize(item.speed)}/s`);
        const eta = formatDuration((item.size - item.sent) / item.speed);
        if (eta) parts.push(eta);
      }
      return parts.join(' · ');
    }
    case 'completing':
      return 'Finishing…';
    case 'paused':
      return `Paused · ${formatFileSize(item.sent)} of ${formatFileSize(item.size)}`;
    case 'completed':
      return item.finalName && item.finalName !== item.name ? `Uploaded as ${item.finalName}` : `Uploaded to ${item.label}`;
    case 'failed':
      return item.error || 'Upload failed';
    case 'cancelled':
      return 'Cancelled';
  }
}

export const UploadRow: React.FC<{ item: UploadItem }> = ({ item }) => {
  const progress = item.size > 0 ? item.sent / item.size : item.status === 'completed' ? 1 : 0;
  const tone = item.status === 'failed' ? colors.danger : item.status === 'completed' ? colors.success : colors.primary;
  return (
    <View style={styles.row} testID={`upload-row-${item.name}`}>
      <Ionicons
        name={item.status === 'completed' ? 'checkmark-circle' : item.status === 'failed' ? 'alert-circle' : item.status === 'cancelled' ? 'close-circle-outline' : 'arrow-up-circle-outline'}
        size={22}
        color={item.status === 'cancelled' ? colors.textFaint : tone}
      />
      <View style={styles.rowInfo}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        {item.status !== 'completed' && item.status !== 'cancelled' && (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: tone }]} />
          </View>
        )}
        <Text style={[styles.rowMeta, item.status === 'failed' && { color: colors.danger }]} numberOfLines={2}>
          {uploadStatusText(item)}
        </Text>
      </View>
      {(item.status === 'uploading' || item.status === 'queued') && (
        <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => uploadManager.pause(item.key)} hitSlop={8} accessibilityLabel="Pause" testID={`upload-pause-${item.name}`}>
          <Ionicons name="pause" size={18} color={colors.textMuted} />
        </Pressable>
      )}
      {item.needsFile && (
        <Pressable style={({ focused }) => tvFocus(focused)}
          onPress={async () => {
            try {
              const [file] = await pickUploads('files');
              if (file) uploadManager.replaceFile(item.key, file);
            } catch (err: any) {
              notify('Can’t continue', err?.message || 'Choose the same file again');
            }
          }}
          hitSlop={8}
          accessibilityLabel="Choose the file again"
          testID={`upload-choose-${item.name}`}
        >
          <Text style={styles.chooseText}>Choose file</Text>
        </Pressable>
      )}
      {(item.status === 'paused' || item.status === 'failed') && !item.needsFile && (
        <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => uploadManager.resume(item.key)} hitSlop={8} accessibilityLabel="Resume" testID={`upload-resume-${item.name}`}>
          <Ionicons name={item.status === 'failed' ? 'refresh' : 'play'} size={18} color={colors.primary} />
        </Pressable>
      )}
      {item.status !== 'completed' && item.status !== 'cancelled' && item.status !== 'completing' && (
        <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => uploadManager.cancel(item.key)} hitSlop={8} accessibilityLabel="Cancel upload" testID={`upload-cancel-${item.name}`}>
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      )}
    </View>
  );
};

/** Floating progress panel for uploads, on every screen while there is something to show. */
export const UploadPanel: React.FC<{ onOpenHistory: () => void }> = ({ onOpenHistory }) => {
  const items = useUploads();
  const [collapsed, setCollapsed] = useState(false);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets(); // above the Android navigation buttons / iPhone home indicator
  const narrow = width < 480; // phones: full width with margins (a 380 px card would overflow to the left)
  useBottomOverlay(items.length > 0); // bottom controls (e.g. scroll to bottom) step aside
  if (items.length === 0) return null;

  const active = items.filter((i) => ACTIVE.includes(i.status));
  const failed = items.filter((i) => i.status === 'failed').length;
  const total = active.reduce((sum, i) => sum + i.size, 0);
  const sent = active.reduce((sum, i) => sum + i.sent, 0);
  const speed = active.reduce((sum, i) => sum + i.speed, 0);
  const done = items.filter((i) => i.status === 'completed').length;
  const title = active.length
    ? `Uploading ${active.length} item${active.length > 1 ? 's' : ''}${total ? ` · ${Math.floor((sent / total) * 100)}%` : ''}`
    : failed
      ? `${failed} upload${failed > 1 ? 's' : ''} need attention`
      : `${done} upload${done !== 1 ? 's' : ''} complete`;

  return (
    <View
      style={[styles.panel, narrow && styles.panelNarrow, insets.bottom > 0 && { bottom: (narrow ? spacing.md : spacing.lg) + insets.bottom }]}
      testID="upload-panel"
      pointerEvents="box-none"
    >
      <View style={styles.card}>
        <View style={styles.header}>
          <Pressable style={({ focused }) => [styles.headerText, tvFocus(focused)]} onPress={() => setCollapsed(!collapsed)} testID="upload-panel-toggle">
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            {active.length > 0 && speed > 0 && (
              <Text style={styles.subtitle}>
                {formatFileSize(speed)}/s · {formatDuration((total - sent) / speed)}
              </Text>
            )}
            {active.length > 0 && Platform.OS === 'web' && (
              <Text style={styles.subtitle}>Keep this page open until uploads finish</Text>
            )}
          </Pressable>
          <Pressable style={({ focused }) => tvFocus(focused)} onPress={onOpenHistory} hitSlop={8} accessibilityLabel="Upload history" testID="upload-history-button">
            <Ionicons name="time-outline" size={20} color={colors.textMuted} />
          </Pressable>
          <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => setCollapsed(!collapsed)} hitSlop={8} accessibilityLabel={collapsed ? 'Expand' : 'Collapse'}>
            <Ionicons name={collapsed ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
          </Pressable>
          {active.length === 0 && (
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => uploadManager.clearFinished()} hitSlop={8} accessibilityLabel="Close" testID="upload-panel-close">
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        {!collapsed && (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {[...items].reverse().map((item) => (
              <UploadRow key={item.key} item={item} />
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    left: Platform.OS === 'web' ? undefined : spacing.lg,
    width: Platform.OS === 'web' ? 380 : undefined,
    maxWidth: '100%',
    zIndex: 50,
  },
  panelNarrow: {
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.md,
    width: 'auto',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadow,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  list: {
    maxHeight: 300,
  },
  listContent: {
    paddingVertical: spacing.xs,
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
  chooseText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  rowMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: 6,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
});
