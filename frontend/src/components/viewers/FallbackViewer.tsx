import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatFileSize } from '../../utils/format';
import { FileIcon } from '../ui/FileIcon';
import { colors, radius, spacing } from '../../theme';
import { tvFocus } from '../../tv';

interface FallbackViewerProps {
  name: string;
  size: number;
  message?: string;
  onOpenExternally: () => void;
  onDownload: () => void;
  canDownload?: boolean;
}

/** For formats with no in-app preview: open in another app/tab, or download. */
export const FallbackViewer: React.FC<FallbackViewerProps> = ({ name, size, message, onOpenExternally, onDownload, canDownload = true }) => (
  <View style={styles.container} testID="fallback-viewer">
    <View style={styles.card}>
      <FileIcon name={name} size={72} />
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      <Text style={styles.meta}>{formatFileSize(size)}</Text>
      <Text style={styles.message}>{message || 'No preview available for this file type.'}</Text>

      <Pressable
        style={({ pressed, focused }) => [styles.primary, pressed && styles.primaryPressed, tvFocus(focused)]}
        onPress={onOpenExternally}
        testID="open-externally-button"
      >
        <Ionicons name={Platform.OS === 'web' ? 'open-outline' : 'share-outline'} size={18} color="#fff" />
        <Text style={styles.primaryText}>{Platform.OS === 'web' ? 'Open in new tab' : 'Open in another app'}</Text>
      </Pressable>
      {canDownload && (
        <Pressable
          style={({ pressed, focused }) => [styles.secondary, pressed && styles.secondaryPressed, tvFocus(focused)]}
          onPress={onDownload}
          testID="fallback-download-button"
        >
          <Ionicons name="download-outline" size={18} color="#fff" />
          <Text style={styles.secondaryText}>Download</Text>
        </Pressable>
      )}
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: spacing.xl,
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  meta: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.55)',
    marginTop: 4,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
    marginVertical: spacing.xl,
  },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    marginBottom: spacing.sm,
  },
  primaryPressed: {
    backgroundColor: colors.primaryPressed,
  },
  primaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  secondaryPressed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  secondaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
