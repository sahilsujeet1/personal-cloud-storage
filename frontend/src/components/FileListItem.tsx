import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { formatFileSize, formatDate, getFileIcon } from '../utils/format';
import { File } from '../services/file.service';

interface FileListItemProps {
  file: File;
  onDownload: (fileId: string) => void;
}

export const FileListItem: React.FC<FileListItemProps> = ({
  file,
  onDownload,
}) => {
  const handleDownload = () => {
    if (file.isProtected) {
      Alert.alert(
        'Password Protected',
        'This file requires a password to download.'
      );
    }
    onDownload(file.id);
  };

  const handleMore = () => {
    Alert.alert('Options', 'More options coming soon');
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.icon}>{getFileIcon(file.mimeType)}</Text>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {file.name}
            {file.isProtected && ' 🔒'}
          </Text>
          <View style={styles.meta}>
            <Text style={styles.size}>{formatFileSize(file.size)}</Text>
            <Text style={styles.date}>{formatDate(file.modifiedAt)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          testID={`download-button-${file.id}`}
          onPress={handleDownload}
          style={styles.actionButton}
        >
          <Text style={styles.actionText}>↓</Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID={`more-button-${file.id}`}
          onPress={handleMore}
          style={styles.actionButton}
        >
          <Text style={styles.actionText}>⋮</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    fontSize: 24,
    marginRight: 12,
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
    marginBottom: 4,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  size: {
    fontSize: 12,
    color: '#666',
    marginRight: 8,
  },
  date: {
    fontSize: 12,
    color: '#999',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionText: {
    fontSize: 18,
    color: '#0066cc',
    fontWeight: '600',
  },
});
