import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Category,
  CATEGORY_LABELS,
  DATE_LABELS,
  DateRange,
  Filters,
  filtersActive,
  GroupBy,
  NO_FILTERS,
  SIZE_BUCKETS,
  SortField,
  SortOrder,
} from '../utils/arrange';
import { colors, radius, shadow, spacing, MODAL_ANIMATION } from '../theme';
import { isTV, tvFocus } from '../tv';

const SORT_FIELDS: { key: SortField; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'modified', label: 'Date modified' },
  { key: 'size', label: 'Size' },
  { key: 'type', label: 'Type' },
];
const GROUPS: { key: GroupBy; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'type', label: 'Type' },
  { key: 'modified', label: 'Date modified' },
  { key: 'size', label: 'Size' },
];

interface ArrangeMenuProps {
  visible: boolean;
  sort: SortOrder;
  onSort: (sort: SortOrder) => void;
  groupBy: GroupBy;
  onGroupBy: (group: GroupBy) => void;
  filters: Filters;
  onFilters: (filters: Filters) => void;
  onClose: () => void;
}

const Chip: React.FC<{ label: string; selected: boolean; onPress: () => void; testID?: string; hint?: string }> = ({ label, selected, onPress, testID, hint }) => (
  <Pressable
    onPress={onPress}
    style={({ focused }) => [styles.chip, selected && styles.chipSelected, tvFocus(focused)]}
    accessibilityRole="button"
    accessibilityState={{ selected }}
    testID={testID}
  >
    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    {hint ? <Text style={[styles.chipHint, selected && styles.chipTextSelected]}>{hint}</Text> : null}
  </Pressable>
);

const Option: React.FC<{ label: string; selected: boolean; onPress: () => void; testID?: string }> = ({ label, selected, onPress, testID }) => (
  <Pressable onPress={onPress} style={({ pressed, focused }) => [styles.option, pressed && styles.optionPressed, tvFocus(focused)]} testID={testID}>
    <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={18} color={selected ? colors.primary : colors.textFaint} />
    <Text style={styles.optionText}>{label}</Text>
  </Pressable>
);

/** Sort, group and filter the open folder (like Explorer's View / Sort by / Group by / filters). */
export const ArrangeMenu: React.FC<ArrangeMenuProps> = ({ visible, sort, onSort, groupBy, onGroupBy, filters, onFilters, onClose }) => {
  const toggleCategory = (category: Category) =>
    onFilters({
      ...filters,
      categories: filters.categories.includes(category) ? filters.categories.filter((c) => c !== category) : [...filters.categories, category],
    });

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onClose}>
      <Pressable focusable={!isTV} style={styles.backdrop} onPress={onClose}>
        <Pressable style={({ focused }) => [styles.sheet, tvFocus(focused)]} onPress={() => {}} testID="arrange-menu">
          <View style={styles.header}>
            <Text style={styles.title}>Sort, group & filter</Text>
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={onClose} hitSlop={8} accessibilityLabel="Close" testID="arrange-close">
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.section}>Sort by</Text>
            <View style={styles.columns}>
              <View style={styles.column}>
                {SORT_FIELDS.map((f) => (
                  <Option key={f.key} label={f.label} selected={sort.field === f.key} onPress={() => onSort({ ...sort, field: f.key })} testID={`sort-${f.key}`} />
                ))}
              </View>
              <View style={styles.column}>
                <Option label="Ascending" selected={sort.direction === 'asc'} onPress={() => onSort({ ...sort, direction: 'asc' })} testID="sort-asc" />
                <Option label="Descending" selected={sort.direction === 'desc'} onPress={() => onSort({ ...sort, direction: 'desc' })} testID="sort-desc" />
                <Text style={styles.note}>Folders stay first.</Text>
              </View>
            </View>

            <Text style={styles.section}>Group by</Text>
            <View style={styles.chips}>
              {GROUPS.map((g) => (
                <Chip key={g.key} label={g.label} selected={groupBy === g.key} onPress={() => onGroupBy(g.key)} testID={`group-${g.key}`} />
              ))}
            </View>

            <View style={styles.sectionRow}>
              <Text style={[styles.section, styles.sectionInline]}>Filter</Text>
              {filtersActive(filters) && (
                <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => onFilters(NO_FILTERS)} hitSlop={6} testID="filters-clear">
                  <Text style={styles.link}>Clear filters</Text>
                </Pressable>
              )}
            </View>
            <Text style={styles.subsection}>Type</Text>
            <View style={styles.chips}>
              {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
                <Chip key={c} label={CATEGORY_LABELS[c]} selected={filters.categories.includes(c)} onPress={() => toggleCategory(c)} testID={`filter-type-${c}`} />
              ))}
            </View>
            <Text style={styles.subsection}>Date modified</Text>
            <View style={styles.chips}>
              <Chip label="Any time" selected={filters.modified === 'any'} onPress={() => onFilters({ ...filters, modified: 'any' })} testID="filter-date-any" />
              {(Object.keys(DATE_LABELS) as Exclude<DateRange, 'any'>[]).map((d) => (
                <Chip key={d} label={DATE_LABELS[d]} selected={filters.modified === d} onPress={() => onFilters({ ...filters, modified: d })} testID={`filter-date-${d}`} />
              ))}
            </View>
            <Text style={styles.subsection}>Size (files)</Text>
            <View style={styles.chips}>
              <Chip label="Any size" selected={filters.size === 'any'} onPress={() => onFilters({ ...filters, size: 'any' })} testID="filter-size-any" />
              {SIZE_BUCKETS.map((b) => (
                <Chip key={b.key} label={b.label} hint={b.range} selected={filters.size === b.key} onPress={() => onFilters({ ...filters, size: b.key })} testID={`filter-size-${b.key}`} />
              ))}
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...shadow,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  section: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  sectionInline: {
    marginTop: 0,
    marginBottom: 0,
  },
  subsection: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  columns: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  column: {
    flex: 1,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 7,
  },
  optionPressed: {
    opacity: 0.6,
  },
  optionText: {
    fontSize: 15,
    color: colors.text,
  },
  note: {
    fontSize: 12,
    color: colors.textFaint,
    marginTop: spacing.xs,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 13,
    color: colors.text,
    fontWeight: '500',
  },
  chipHint: {
    fontSize: 11,
    color: colors.textMuted,
  },
  chipTextSelected: {
    color: '#fff',
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
});
