import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../theme';
import { tvFocus } from '../tv';

export interface SelectionAction {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}

interface SelectionBarProps {
  count: number;
  total: number;
  onClose: () => void;
  onSelectAll: () => void;
  actions: SelectionAction[];
}

/** Replaces the folder toolbar while items are selected. */
export const SelectionBar: React.FC<SelectionBarProps> = ({ count, total, onClose, onSelectAll, actions }) => {
  const { width } = useWindowDimensions();
  const showLabels = width >= 760;
  const allSelected = count === total && total > 0;

  return (
    <View style={styles.bar} testID="selection-bar">
      <Pressable onPress={onClose} hitSlop={8} style={({ focused }) => [styles.close, tvFocus(focused)]} testID="selection-close" accessibilityLabel="Clear selection">
        <Ionicons name="close" size={20} color={colors.text} />
      </Pressable>
      <Text style={styles.count} testID="selection-count">
        {count} selected
      </Text>
      <Pressable
        onPress={onSelectAll}
        disabled={allSelected}
        style={({ focused }) => [styles.selectAll, allSelected && styles.disabled, tvFocus(focused)]}
        testID="select-all"
        hitSlop={6}
      >
        <Text style={styles.selectAllText}>Select all</Text>
      </Pressable>

      <View style={styles.actions}>
        {actions.map((action) => (
          <Pressable
            key={action.key}
            onPress={action.onPress}
            disabled={action.disabled}
            testID={`action-${action.key}`}
            accessibilityLabel={action.label}
            accessibilityRole="button"
            hitSlop={4}
            style={({ pressed, focused }) => [styles.action, pressed && styles.actionPressed, action.disabled && styles.disabled, tvFocus(focused)]}
          >
            <Ionicons name={action.icon} size={19} color={action.danger ? colors.danger : colors.text} />
            {showLabels && (
              <Text style={[styles.actionText, action.danger && { color: colors.danger }]}>{action.label}</Text>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#d6e2ff',
  },
  close: {
    padding: spacing.xs,
  },
  count: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginRight: spacing.sm,
  },
  selectAll: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  selectAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginLeft: 'auto',
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  actionPressed: {
    backgroundColor: 'rgba(37, 99, 235, 0.12)',
  },
  actionText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
  },
  disabled: {
    opacity: 0.35,
  },
});
