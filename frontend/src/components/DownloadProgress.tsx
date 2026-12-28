import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatFileSize } from '../utils/format';
import { Button } from './ui/Button';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';

interface DownloadProgressProps {
  visible: boolean;
  fileName: string;
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
  onCancel: () => void;
}

/** Progress dialog for downloads on Android/iOS (browsers show their own). */
export const DownloadProgress: React.FC<DownloadProgressProps> = ({
  visible,
  fileName,
  percent,
  bytesDownloaded,
  totalBytes,
  onCancel,
}) => (
  <Modal testID="download-progress" visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onCancel}>
    <View style={styles.overlay}>
      <View style={styles.dialog}>
        <View style={styles.header}>
          <View style={styles.icon}>
            <Ionicons name="cloud-download-outline" size={22} color={colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>Downloading</Text>
            <Text style={styles.fileName} numberOfLines={1}>
              {fileName}
            </Text>
          </View>
          <Text style={styles.percent}>{percent}%</Text>
        </View>

        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, percent))}%` }]} />
        </View>
        <Text style={styles.bytes}>
          {formatFileSize(bytesDownloaded)}
          {totalBytes > 0 ? ` of ${formatFileSize(totalBytes)}` : ''}
        </Text>

        <Button title="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  fileName: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  percent: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 4,
  },
  bytes: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
});
