import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatFileSize, formatDate } from '../utils/format';
import { Entry } from '../services/file.service';
import { FileIcon } from './ui/FileIcon';
import { Checkbox } from './ui/Checkbox';
import { colors, spacing } from '../theme';
import { isTV, tvFocus, tvFocusRow } from '../tv';

interface FileListItemProps {
  file: Entry;
  onOpen: (fileName: string) => void; // in selection mode the parent toggles instead
  onDownload: (fileName: string) => void;
  onLongPress?: (fileName: string) => void;
  selectionMode?: boolean;
  selected?: boolean;
  showDownload?: boolean; // hidden for shared links without download permission
  /** TV: the remote starts here when the screen opens (the first item). */
  preferredFocus?: boolean;
}

export const FileListItem: React.FC<FileListItemProps> = ({
  file,
  onOpen,
  onDownload,
  onLongPress,
  preferredFocus,
  selectionMode = false,
  selected = false,
  showDownload = true,
}) => (
  <View style={[styles.row, selected && styles.selected]}>
    <Pressable
      hasTVPreferredFocus={isTV && preferredFocus}
      style={({ pressed, focused }) => [styles.main, pressed && styles.pressed, tvFocusRow(focused)]}
      onPress={() => onOpen(file.name)}
      onLongPress={onLongPress ? () => onLongPress(file.name) : undefined}
      testID={`file-button-${file.name}`}
    >
      {selectionMode && <Checkbox checked={selected} testID={`check-${file.name}`} />}
      <FileIcon name={file.name} />
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[file.size > 0 || file.modifiedAt ? formatFileSize(file.size) : 'File', file.modifiedAt ? formatDate(file.modifiedAt) : '']
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
    </Pressable>
    {!selectionMode && showDownload && (
    <Pressable
      testID={`download-button-${file.name}`}
      onPress={() => onDownload(file.name)}
      style={({ pressed, focused }) => [styles.action, pressed && styles.actionPressed, tvFocus(focused)]}
      hitSlop={6}
      accessibilityLabel={`Download ${file.name}`}
    >
      <Ionicons name="download-outline" size={20} color={colors.textMuted} />
    </Pressable>
    )}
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
