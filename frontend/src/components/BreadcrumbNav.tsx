import React, { useRef } from 'react';
import { ScrollView, Text, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../theme';
import { tvFocus } from '../tv';

export interface BreadcrumbItem {
  id: string;
  name: string;
  level: number;
}

interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
  onNavigate: (folderId: string) => void;
}

/** Path bar: Drives › D: › Photos › 2026 (last item is the current folder). */
export const BreadcrumbNav: React.FC<BreadcrumbNavProps> = ({ items, onNavigate }) => {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  return (
    <View style={styles.bar}>
      <ScrollView
        ref={scrollRef}
        testID="breadcrumb-nav"
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        <Pressable testID="breadcrumb-home" onPress={() => onNavigate('home')} style={({ focused }) => [styles.crumb, tvFocus(focused)]} hitSlop={6}>
          <Ionicons name="albums-outline" size={15} color={colors.primary} />
          <Text style={styles.link}>Drives</Text>
        </Pressable>

        {items.map((item, index) => {
          const isCurrent = index === items.length - 1;
          return (
            <View key={item.id} style={styles.segment}>
              <Ionicons name="chevron-forward" size={14} color={colors.textFaint} />
              <Pressable
                testID={`breadcrumb-${item.id}`}
                onPress={() => onNavigate(item.id)}
                disabled={isCurrent}
                style={({ focused }) => [styles.crumb, isCurrent && styles.current, tvFocus(focused)]}
                hitSlop={6}
              >
                <Text style={isCurrent ? styles.currentText : styles.link} numberOfLines={1}>
                  {item.name}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    paddingTop: spacing.sm,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  crumb: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
    maxWidth: 220,
  },
  current: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  link: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '500',
  },
  currentText: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '600',
  },
});
