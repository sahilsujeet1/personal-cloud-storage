import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Entry } from '../services/file.service';
import { formatDate } from '../utils/format';
import { FileIcon } from './ui/FileIcon';
import { colors, spacing } from '../theme';

interface FolderItemProps {
  folder: Entry;
  onPress: (folderName: string) => void;
}

export const FolderItem: React.FC<FolderItemProps> = ({ folder, onPress }) => (
  <Pressable
    testID={`folder-button-${folder.name}`}
    onPress={() => onPress(folder.name)}
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
  >
    <FileIcon name={folder.name} isFolder />
    <View style={styles.info}>
      <Text style={styles.name} numberOfLines={1}>
        {folder.name}
      </Text>
      <Text style={styles.meta}>Folder · {formatDate(folder.modifiedAt)}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
  </Pressable>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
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
});
