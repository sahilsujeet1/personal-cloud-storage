import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fileExtension, fileKind } from '../../utils/fileKind';

type IconName = keyof typeof Ionicons.glyphMap;

const ARCHIVES = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz']);
const SHEETS = new Set(['xls', 'xlsx', 'csv', 'ods']);
const SLIDES = new Set(['ppt', 'pptx', 'odp', 'key']);

function iconFor(name: string, isFolder: boolean): { icon: IconName; color: string; bg: string } {
  if (isFolder) return { icon: 'folder', color: '#d97706', bg: '#fef3c7' };
  const ext = fileExtension(name);
  if (ARCHIVES.has(ext)) return { icon: 'archive', color: '#92400e', bg: '#fdf2e9' };
  if (SHEETS.has(ext)) return { icon: 'grid', color: '#15803d', bg: '#dcfce7' };
  if (SLIDES.has(ext)) return { icon: 'easel', color: '#c2410c', bg: '#ffedd5' };
  switch (fileKind(name)) {
    case 'video':
      return { icon: 'film', color: '#7c3aed', bg: '#ede9fe' };
    case 'audio':
      return { icon: 'musical-notes', color: '#db2777', bg: '#fce7f3' };
    case 'image':
      return { icon: 'image', color: '#059669', bg: '#d1fae5' };
    case 'pdf':
      return { icon: 'document-text', color: '#dc2626', bg: '#fee2e2' };
    case 'docx':
      return { icon: 'document', color: '#2563eb', bg: '#dbeafe' };
    case 'text':
      return { icon: 'code-slash', color: '#475569', bg: '#e2e8f0' };
    default:
      return { icon: 'document-outline', color: '#6b7280', bg: '#f3f4f6' };
  }
}

interface FileIconProps {
  name: string;
  isFolder?: boolean;
  size?: number;
}

/** Coloured rounded tile with an icon for the file's type. */
export const FileIcon: React.FC<FileIconProps> = ({ name, isFolder = false, size = 40 }) => {
  const { icon, color, bg } = iconFor(name, isFolder);
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: bg }]}>
      <Ionicons name={icon} size={size * 0.52} color={color} />
    </View>
  );
};

const styles = StyleSheet.create({
  tile: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
