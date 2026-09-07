import React from 'react';
import { View, ScrollView, Text, TouchableOpacity, StyleSheet } from 'react-native';

export interface BreadcrumbItem {
  id: string;
  name: string;
  level: number;
}

interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
  onNavigate: (folderId: string) => void;
}

export const BreadcrumbNav: React.FC<BreadcrumbNavProps> = ({
  items,
  onNavigate,
}) => {
  return (
    <ScrollView
      testID="breadcrumb-nav"
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.container}
    >
      <TouchableOpacity
        testID="breadcrumb-home"
        onPress={() => onNavigate('home')}
        style={styles.item}
      >
        <Text style={styles.text}>Home</Text>
      </TouchableOpacity>

      {items.map((item, index) => (
        <View key={item.id} style={styles.itemWrapper}>
          <Text style={styles.separator}>/</Text>
          <TouchableOpacity
            testID={`breadcrumb-${item.id}`}
            onPress={() => onNavigate(item.id)}
            style={styles.item}
          >
            <Text
              style={[
                styles.text,
                index === items.length - 1 && styles.activeItem,
              ]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f5f5f5',
  },
  itemWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  item: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginHorizontal: 4,
  },
  text: {
    fontSize: 14,
    color: '#666',
  },
  activeItem: {
    fontWeight: '600',
    color: '#333',
  },
  separator: {
    fontSize: 12,
    color: '#999',
    marginHorizontal: 4,
  },
});
