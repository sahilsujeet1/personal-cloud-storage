import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Checkbox } from './ui/Checkbox';
import { colors, MODAL_ANIMATION, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

export type ConflictChoice = 'replace' | 'skip' | 'keep';

export interface UploadConflict {
  name: string;
  folder: string; // shown to the user, e.g. "Photos › 2026"
  existingIsFolder?: boolean; // a folder can't be replaced by a file: "replace" keeps both
}

interface Props {
  conflicts: UploadConflict[] | null;
  /** One choice per conflict (same order), or null when the upload was cancelled. */
  onDone: (choices: ConflictChoice[] | null) => void;
}

const OPTIONS: { choice: ConflictChoice; icon: keyof typeof Ionicons.glyphMap; title: (n: number) => string; detail: string }[] = [
  { choice: 'replace', icon: 'swap-horizontal', title: (n) => `Replace the file${n > 1 ? 's' : ''} in the destination`, detail: 'The existing file is overwritten.' },
  { choice: 'skip', icon: 'play-skip-forward-outline', title: (n) => `Skip ${n > 1 ? 'these files' : 'this file'}`, detail: 'The existing file stays; this one isn’t uploaded.' },
  { choice: 'keep', icon: 'copy-outline', title: () => 'Keep both', detail: 'The upload is saved as “name (1)”.' },
];

/**
 * Upload name clashes, like Windows: replace, skip or keep both for all files at once,
 * or decide file by file (optionally applying one choice to the remaining files).
 */
export const UploadConflictModal = ({ conflicts, onDone }: Props) => {
  const [mode, setMode] = useState<'all' | 'each'>('all');
  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<ConflictChoice[]>([]);
  const [applyToRest, setApplyToRest] = useState(false);

  useEffect(() => {
    setMode('all');
    setIndex(0);
    setChoices([]);
    setApplyToRest(false);
  }, [conflicts]);

  if (!conflicts || conflicts.length === 0) return null;
  const count = conflicts.length;
  const current = conflicts[index];
  const remaining = count - index - 1;

  const chooseAll = (choice: ConflictChoice) => onDone(conflicts.map(() => choice));
  const chooseOne = (choice: ConflictChoice) => {
    const next = [...choices, choice];
    if (applyToRest || next.length === count) {
      onDone([...next, ...Array(count - next.length).fill(choice)]);
      return;
    }
    setChoices(next);
    setIndex(index + 1);
  };

  const option = (o: (typeof OPTIONS)[number], onPress: () => void, n: number) => (
    <Pressable
      key={o.choice}
      style={({ pressed, focused }) => [styles.option, pressed && styles.optionPressed, tvFocus(focused)]}
      onPress={onPress}
      testID={`conflict-${o.choice}${mode === 'all' ? '-all' : ''}`}
    >
      <Ionicons name={o.icon} size={20} color={colors.primary} />
      <View style={styles.optionText}>
        <Text style={styles.optionTitle}>{o.title(n)}</Text>
        <Text style={styles.optionDetail}>{o.detail}</Text>
      </View>
    </Pressable>
  );

  return (
    <Modal visible transparent animationType={MODAL_ANIMATION} onRequestClose={() => onDone(null)}>
      <View style={styles.overlay}>
        <View style={styles.card} testID="upload-conflicts">
          {mode === 'all' ? (
            <>
              <Text style={styles.title}>Replace or skip files</Text>
              <Text style={styles.message}>
                {count === 1
                  ? `“${current.name}” already exists in ${current.folder}.`
                  : `The destination already has ${count} files with the same names.`}
              </Text>
              {OPTIONS.map((o) => option(o, () => chooseAll(o.choice), count))}
              {count > 1 && (
                <Pressable style={({ pressed, focused }) => [styles.option, pressed && styles.optionPressed, tvFocus(focused)]} onPress={() => setMode('each')} testID="conflict-decide">
                  <Ionicons name="list-outline" size={20} color={colors.primary} />
                  <View style={styles.optionText}>
                    <Text style={styles.optionTitle}>Let me decide for each file</Text>
                  </View>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <Text style={styles.title}>
                File {index + 1} of {count}
              </Text>
              <Text style={styles.message} testID="conflict-current">
                “{current.name}” already exists in {current.folder}.
                {current.existingIsFolder ? ' (A folder has this name, so “Replace” keeps both.)' : ''}
              </Text>
              {OPTIONS.map((o) => option(o, () => chooseOne(o.choice), 1))}
              {remaining > 0 && (
                <Pressable style={({ focused }) => [styles.applyRow, tvFocus(focused)]} onPress={() => setApplyToRest(!applyToRest)} testID="conflict-apply-rest">
                  <Checkbox checked={applyToRest} />
                  <Text style={styles.applyText}>
                    Do this for the remaining {remaining} conflict{remaining > 1 ? 's' : ''}
                  </Text>
                </Pressable>
              )}
            </>
          )}
          <Pressable onPress={() => onDone(null)} style={({ focused }) => [styles.cancel, tvFocus(focused)]} hitSlop={8} testID="conflict-cancel">
            <Text style={styles.cancelText}>Cancel upload</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadow,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  message: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
  },
  optionPressed: {
    backgroundColor: colors.background,
  },
  optionText: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  optionDetail: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  applyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  applyText: {
    fontSize: 14,
    color: colors.text,
  },
  cancel: {
    alignSelf: 'flex-end',
    marginTop: spacing.md,
    padding: spacing.xs,
  },
  cancelText: {
    color: colors.textMuted,
    fontWeight: '600',
  },
});
