import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '../../theme';

interface EmptyStateProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  tone?: 'neutral' | 'danger' | 'warning';
  children?: React.ReactNode; // actions
}

const TONES = {
  neutral: { fg: colors.primary, bg: colors.primarySoft },
  danger: { fg: colors.danger, bg: colors.dangerSoft },
  warning: { fg: colors.warning, bg: colors.warningSoft },
};

/** Centered icon + title + message, used for empty, error and locked states. */
export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, message, tone = 'neutral', children }) => (
  <View style={styles.container}>
    <View style={[styles.iconCircle, { backgroundColor: TONES[tone].bg }]}>
      <Ionicons name={icon} size={36} color={TONES[tone].fg} />
    </View>
    <Text style={styles.title}>{title}</Text>
    {message ? <Text style={styles.message}>{message}</Text> : null}
    {children ? <View style={styles.actions}>{children}</View> : null}
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xxl,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.sm,
    maxWidth: 380,
  },
  actions: {
    marginTop: spacing.xl,
    gap: spacing.sm,
    alignItems: 'stretch',
    minWidth: 220,
  },
});
