import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatFileSize, formatDate } from '../utils/format';
import { Entry } from '../services/file.service';
import { FileIcon } from './ui/FileIcon';
import { colors, spacing } from '../theme';

interface FileListItemProps {
  file: Entry;
  onOpen: (fileName: string) => void;
  onDownload: (fileName: string) => void;
}

export const FileListItem: React.FC<FileListItemProps> = ({ file, onOpen, onDownload }) => (
  <View style={styles.row}>
    <Pressable
      style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      onPress={() => onOpen(file.name)}
      testID={`file-button-${file.name}`}
    >
      <FileIcon name={file.name} />
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {formatFileSize(file.size)} · {formatDate(file.modifiedAt)}
        </Text>
      </View>
    </Pressable>
    <Pressable
      testID={`download-button-${file.name}`}
      onPress={() => onDownload(file.name)}
      style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
      hitSlop={6}
      accessibilityLabel={`Download ${file.name}`}
    >
      <Ionicons name="download-outline" size={20} color={colors.textMuted} />
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingRight: spacing.sm,
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingLeft: spacing.lg,
    minWidth: 0,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  meta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  action: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionPressed: {
    backgroundColor: colors.primarySoft,
  },
});
