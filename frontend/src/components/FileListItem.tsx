import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { formatFileSize, formatDate, getFileIcon, mimeTypeFor } from '../utils/format';
import { Entry } from '../services/file.service';

interface FileListItemProps {
  file: Entry;
  onOpen: (fileName: string) => void;
  onDownload: (fileName: string) => void;
}

export const FileListItem: React.FC<FileListItemProps> = ({
  file,
  onOpen,
  onDownload,
}) => {
  const handleDownload = () => {
    onDownload(file.name);
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.content}
        onPress={() => onOpen(file.name)}
        testID={`file-button-${file.name}`}
        activeOpacity={0.6}
      >
        <Text style={styles.icon}>{getFileIcon(mimeTypeFor(file.name))}</Text>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {file.name}
          </Text>
          <View style={styles.meta}>
            <Text style={styles.size}>{formatFileSize(file.size)}</Text>
            <Text style={styles.date}>{formatDate(file.modifiedAt)}</Text>
          </View>
        </View>
      </TouchableOpacity>

      <View style={styles.actions}>
        <TouchableOpacity
          testID={`download-button-${file.name}`}
          onPress={handleDownload}
          style={styles.actionButton}
        >
          <Text style={styles.actionText}>↓</Text>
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
