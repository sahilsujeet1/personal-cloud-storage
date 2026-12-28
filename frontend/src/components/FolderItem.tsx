import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Entry } from '../services/file.service';
import { formatDate } from '../utils/format';
import { FileIcon } from './ui/FileIcon';
import { Checkbox } from './ui/Checkbox';
import { colors, spacing } from '../theme';
import { isTV, tvFocusRow } from '../tv';

interface FolderItemProps {
  folder: Entry;
  onPress: (folderName: string) => void; // in selection mode the parent toggles instead
  onLongPress?: (folderName: string) => void;
  selectionMode?: boolean;
  selected?: boolean;
  /** TV: the remote starts here when the screen opens (the first item). */
  preferredFocus?: boolean;
}

export const FolderItem: React.FC<FolderItemProps> = ({
  folder,
  onPress,
  onLongPress,
  preferredFocus,
  selectionMode = false,
  selected = false,
}) => (
  <Pressable
    hasTVPreferredFocus={isTV && preferredFocus}
    testID={`folder-button-${folder.name}`}
    onPress={() => onPress(folder.name)}
    onLongPress={onLongPress ? () => onLongPress(folder.name) : undefined}
    style={({ pressed, focused }) => [styles.row, selected && styles.selected, pressed && styles.pressed, tvFocusRow(focused)]}
  >
    {selectionMode && <Checkbox checked={selected} testID={`check-${folder.name}`} />}
    <FileIcon name={folder.name} isFolder />
    <View style={styles.info}>
      <Text style={styles.name} numberOfLines={1}>
        {folder.name}
      </Text>
      <Text style={styles.meta}>{folder.modifiedAt ? `Folder · ${formatDate(folder.modifiedAt)}` : 'Folder'}</Text>
    </View>
    {!selectionMode && <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />}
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
  selected: {
    backgroundColor: colors.primarySoft,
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
