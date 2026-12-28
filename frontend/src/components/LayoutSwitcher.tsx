import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FileLayout } from '../state/preferences';
import { colors, radius, spacing } from '../theme';
import { tvFocus } from '../tv';

const OPTIONS: { value: FileLayout; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: 'list', label: 'List', icon: 'list' },
  { value: 'icons', label: 'Icons', icon: 'apps' },
  { value: 'thumbnails', label: 'Thumbnails', icon: 'images' },
];

interface LayoutSwitcherProps {
  value: FileLayout;
  onChange: (value: FileLayout) => void;
}

/** Segmented control for List / Icons / Thumbnails (labels hidden on narrow screens). */
export const LayoutSwitcher: React.FC<LayoutSwitcherProps> = ({ value, onChange }) => {
  const { width } = useWindowDimensions();
  const showLabels = width >= 640;

  return (
    <View style={styles.group} accessibilityRole="radiogroup">
      {OPTIONS.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            testID={`layout-${option.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${option.label} layout`}
            style={({ focused }) => [styles.option, selected && styles.selected, tvFocus(focused)]}
          >
            <Ionicons name={option.icon} size={16} color={selected ? colors.primary : colors.textMuted} />
            {showLabels && <Text style={[styles.label, selected && styles.labelSelected]}>{option.label}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 2,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  selected: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: '500',
  },
  labelSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
});
