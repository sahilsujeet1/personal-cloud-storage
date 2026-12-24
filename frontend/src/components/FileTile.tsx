import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Entry } from '../services/file.service';
import { fileKind } from '../utils/fileKind';
import { formatFileSize } from '../utils/format';
import { FileIcon } from './ui/FileIcon';
import { Checkbox } from './ui/Checkbox';
import { colors, radius, spacing } from '../theme';

interface FileTileProps {
  entry: Entry;
  variant: 'icons' | 'thumbnails';
  width: number;
  thumbnailUrl?: string;
  onPress: (entry: Entry) => void;
  onLongPress?: (entry: Entry) => void;
  selectionMode?: boolean;
  selected?: boolean;
}

/** Grid tile for the Icons and Thumbnails layouts. */
export const FileTile: React.FC<FileTileProps> = ({
  entry,
  variant,
  width,
  thumbnailUrl,
  onPress,
  onLongPress,
  selectionMode = false,
  selected = false,
}) => {
  const [thumbFailed, setThumbFailed] = useState(false);
  const isFolder = entry.type === 'dir';
  const kind = isFolder ? 'folder' : fileKind(entry.name);
  const previewHeight = variant === 'thumbnails' ? Math.round(width * 0.75) : Math.round(width * 0.62);
  const showImage = variant === 'thumbnails' && kind === 'image' && !!thumbnailUrl && !thumbFailed;

  return (
    <Pressable
      onPress={() => onPress(entry)}
      onLongPress={onLongPress ? () => onLongPress(entry) : undefined}
      testID={`${isFolder ? 'folder' : 'file'}-tile-${entry.name}`}
      style={({ pressed }) => [styles.tile, { width }, selected && styles.selected, pressed && styles.pressed]}
    >
      {selectionMode && (
        <View style={styles.check}>
          <Checkbox checked={selected} testID={`check-${entry.name}`} />
        </View>
      )}
      <View style={[styles.preview, { height: previewHeight }, variant === 'thumbnails' && styles.previewFilled]}>
        {showImage ? (
          <Image
            source={{ uri: thumbnailUrl }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={() => setThumbFailed(true)}
            testID={`thumbnail-${entry.name}`}
          />
        ) : (
          <FileIcon name={entry.name} isFolder={isFolder} size={variant === 'thumbnails' ? 56 : 48} />
        )}
        {variant === 'thumbnails' && kind === 'video' && (
          <View style={styles.playBadge}>
            <Ionicons name="play" size={14} color="#fff" />
          </View>
        )}
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {entry.name}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {isFolder ? 'Folder' : formatFileSize(entry.size)}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  tile: {
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pressed: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.border,
  },
  selected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  check: {
    position: 'absolute',
    top: spacing.sm + 4,
    left: spacing.sm + 4,
    zIndex: 2,
  },
  preview: {
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  previewFilled: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  playBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  name: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  meta: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
});
