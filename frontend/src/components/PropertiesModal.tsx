import React from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { PropertiesResult } from '../services/file.service';
import { formatFileSize } from '../utils/format';
import { Button } from './ui/Button';
import { FileIcon } from './ui/FileIcon';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';

interface PropertiesModalProps {
  visible: boolean;
  location: string;
  result: PropertiesResult | null;
  loading: boolean;
  error?: string | null;
  onClose: () => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

/** Size and details of the selected items (folders measured with their contents). */
export const PropertiesModal: React.FC<PropertiesModalProps> = ({ visible, location, result, loading, error, onClose }) => {
  const single = result && result.items.length === 1 ? result.items[0] : null;

  const rows: [string, string][] = [];
  if (result) {
    if (single) {
      rows.push(['Type', single.type === 'dir' ? 'Folder' : 'File']);
    } else {
      rows.push(['Items', `${result.items.length} selected`]);
    }
    rows.push([
      'Size',
      `${formatFileSize(result.totalBytes)} (${result.totalBytes.toLocaleString()} bytes)${result.truncated ? ' — at least' : ''}`,
    ]);
    if (!single || single.type === 'dir') {
      rows.push(['Contains', `${result.files.toLocaleString()} files, ${(result.folders - (single ? 1 : result.items.filter((i) => i.type === 'dir').length)).toLocaleString()} folders`]);
    }
    rows.push(['Location', location]);
    if (single) {
      rows.push(['Modified', formatDateTime(single.modifiedAt)]);
      rows.push(['Created', formatDateTime(single.createdAt)]);
    }
  }

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onClose} testID="properties-modal">
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <View style={styles.header}>
            {single ? (
              <FileIcon name={single.name} isFolder={single.type === 'dir'} size={44} />
            ) : (
              <FileIcon name="" isFolder size={44} />
            )}
            <Text style={styles.title} numberOfLines={2}>
              {single ? single.name : result ? `${result.items.length} items` : 'Properties'}
            </Text>
          </View>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.loadingText}>Measuring…</Text>
            </View>
          ) : error ? (
            <Text style={styles.error}>{error}</Text>
          ) : (
            <View style={styles.table} testID="properties-table">
              {rows.map(([key, value]) => (
                <View key={key} style={styles.row}>
                  <Text style={styles.key}>{key}</Text>
                  <Text style={styles.value} selectable>
                    {value}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <Button title="Close" variant="secondary" onPress={onClose} testID="properties-close" />
        </View>
      </View>
    </Modal>
  );
};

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
    maxWidth: 460,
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
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  loadingText: {
    color: colors.textMuted,
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.lg,
  },
  table: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginBottom: spacing.xl,
  },
  row: {
    flexDirection: 'row',
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.md,
  },
  key: {
    width: 90,
    fontSize: 13,
    color: colors.textMuted,
  },
  value: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
  },
});
