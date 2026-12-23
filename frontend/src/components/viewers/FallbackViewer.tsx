import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { formatFileSize, getFileIcon, mimeTypeFor } from '../../utils/format';

interface FallbackViewerProps {
  name: string;
  size: number;
  message?: string;
  onOpenExternally: () => void;
  onDownload: () => void;
}

/** For formats with no in-app preview: open in another app/tab, or download. */
export const FallbackViewer: React.FC<FallbackViewerProps> = ({
  name,
  size,
  message,
  onOpenExternally,
  onDownload,
}) => (
  <View style={styles.container} testID="fallback-viewer">
    <Text style={styles.icon}>{getFileIcon(mimeTypeFor(name))}</Text>
    <Text style={styles.name} numberOfLines={2}>
      {name}
    </Text>
    <Text style={styles.meta}>{formatFileSize(size)}</Text>
    <Text style={styles.message}>{message || 'No preview available for this file type.'}</Text>

    <TouchableOpacity style={styles.primary} onPress={onOpenExternally} testID="open-externally-button">
      <Text style={styles.primaryText}>{Platform.OS === 'web' ? 'Open in new tab' : 'Open in another app'}</Text>
    </TouchableOpacity>
    <TouchableOpacity style={styles.secondary} onPress={onDownload} testID="fallback-download-button">
      <Text style={styles.secondaryText}>Download</Text>
    </TouchableOpacity>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f5f5f5',
  },
  icon: {
    fontSize: 72,
    marginBottom: 12,
  },
  name: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    textAlign: 'center',
  },
  meta: {
    fontSize: 13,
    color: '#888',
    marginTop: 4,
  },
  message: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginVertical: 20,
  },
  primary: {
    backgroundColor: '#1976d2',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 8,
    marginBottom: 10,
    minWidth: 220,
    alignItems: 'center',
  },
  primaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  secondary: {
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1976d2',
    minWidth: 220,
    alignItems: 'center',
  },
  secondaryText: {
    color: '#1976d2',
    fontSize: 16,
    fontWeight: '600',
  },
});
