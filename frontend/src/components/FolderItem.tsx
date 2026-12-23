import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Entry } from '../services/file.service';
import { formatDate } from '../utils/format';

interface FolderItemProps {
  folder: Entry;
  onPress: (folderName: string) => void;
}

export const FolderItem: React.FC<FolderItemProps> = ({
  folder,
  onPress,
}) => {
  const handlePress = () => {
    onPress(folder.name);
  };

  return (
    <TouchableOpacity
      testID={`folder-button-${folder.name}`}
      onPress={handlePress}
      style={styles.container}
      activeOpacity={0.7}
    >
      <View style={styles.content}>
        <Text style={styles.icon}>📁</Text>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {folder.name}
          </Text>
          <Text style={styles.count}>{formatDate(folder.modifiedAt)}</Text>
        </View>
      </View>

      <Text style={styles.arrow}>›</Text>
    </TouchableOpacity>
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
  count: {
    fontSize: 12,
    color: '#666',
  },
  arrow: {
    fontSize: 24,
    color: '#999',
    marginLeft: 8,
  },
});
