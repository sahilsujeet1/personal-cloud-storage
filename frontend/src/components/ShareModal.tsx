import React, { useLayoutEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ShareAccess, ShareOptions, ShareSummary, shareLink } from '../services/sharing.service';
import { errorMessage } from '../services/api';
import { copyText } from '../utils/clipboard';
import { Button } from './ui/Button';
import { colors, radius, spacing, MODAL_ANIMATION } from '../theme';
import { tvFocus } from '../tv';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EXPIRY_CHOICES: { label: string; days: number | null }[] = [
  { label: 'Never', days: null },
  { label: '1 day', days: 1 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
];

interface ShareModalProps {
  visible: boolean;
  mode: 'create' | 'edit';
  itemsLabel: string; // "holiday.mp4" or "3 items"
  initial?: Partial<ShareOptions> & { share?: ShareSummary };
  onSubmit: (options: ShareOptions) => Promise<{ share: ShareSummary; emailed: boolean }>;
  onClose: () => void;
}

/** Share selected files/folders: who has access, downloads, expiry; then copy the link. */
export const ShareModal: React.FC<ShareModalProps> = ({ visible, mode, itemsLabel, initial, onSubmit, onClose }) => {
  const [access, setAccess] = useState<ShareAccess>('restricted');
  const [emails, setEmails] = useState<string[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [allowDownload, setAllowDownload] = useState(true);
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ share: ShareSummary; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  // Reset before paint, so text typed right after opening is never wiped
  useLayoutEffect(() => {
    if (!visible) return;
    setAccess(initial?.access ?? 'restricted');
    setEmails(initial?.emails ?? []);
    setAllowDownload(initial?.allowDownload ?? true);
    setExpiresInDays(initial?.expiresInDays ?? null);
    setEmailInput('');
    setError(null);
    setResult(null);
    setCopied(false);
  }, [visible, initial]);

  /** Adds typed address(es); returns the new list, or null if one is invalid. */
  const addEmails = (raw: string): string[] | null => {
    const parts = raw.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    const invalid = parts.find((p) => !EMAIL_PATTERN.test(p));
    if (invalid) {
      setError(`"${invalid}" is not a valid email address`);
      return null;
    }
    const next = [...new Set([...emails, ...parts])];
    setEmails(next);
    setEmailInput('');
    setError(null);
    return next;
  };

  const submit = async () => {
    // An address typed but not yet added counts too
    const finalEmails = emailInput.trim() ? addEmails(emailInput) : emails;
    if (!finalEmails) return;
    if (access === 'restricted' && finalEmails.length === 0) {
      setError('Add at least one email address, or choose “Anyone with the link”.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(await onSubmit({ access, emails: finalEmails, allowDownload, expiresInDays }));
    } catch (err) {
      setError(errorMessage(err, 'Could not share. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const link = result ? shareLink(result.share) : '';

  return (
    <Modal visible={visible} transparent animationType={MODAL_ANIMATION} onRequestClose={onClose} testID="share-modal">
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {mode === 'create' ? `Share ${itemsLabel}` : `Manage access · ${itemsLabel}`}
            </Text>
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={onClose} hitSlop={8} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          {result ? (
            <View style={styles.body} testID="share-result">
              <View style={styles.successIcon}>
                <Ionicons name="checkmark-circle" size={40} color={colors.success} />
              </View>
              <Text style={styles.successTitle}>{mode === 'create' ? 'Link ready' : 'Access updated'}</Text>
              <View style={styles.linkBox}>
                <Text style={styles.linkText} numberOfLines={2} selectable testID="share-link">
                  {link}
                </Text>
              </View>
              <Button
                title={copied ? 'Copied!' : 'Copy link'}
                icon={copied ? 'checkmark' : 'copy-outline'}
                onPress={async () => setCopied(await copyText(link))}
                testID="copy-link"
              />
              <Text style={styles.note}>
                {result.share.access === 'anyone'
                  ? 'Anyone with this link can open it.'
                  : `Only ${result.share.recipients.join(', ')} can open it, after signing in with that email.`}
                {result.share.recipients.length > 0 &&
                  (result.emailed
                    ? ' We emailed them the link.'
                    : ' Email isn’t set up on the server, so send them the link yourself.')}
              </Text>
              <Button title="Done" variant="secondary" onPress={onClose} testID="share-done" style={{ marginTop: spacing.md }} />
            </View>
          ) : (
            <>
              <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                <Text style={styles.label}>Who can open the link</Text>
                <View style={styles.accessRow}>
                  {([
                    ['restricted', 'lock-closed-outline', 'Only people I invite', 'They sign in with their email'],
                    ['anyone', 'globe-outline', 'Anyone with the link', 'No sign-in needed'],
                  ] as const).map(([value, icon, title, hint]) => (
                    <Pressable
                      key={value}
                      onPress={() => setAccess(value)}
                      style={({ focused }) => [styles.accessOption, access === value && styles.accessSelected, tvFocus(focused)]}
                      testID={`access-${value}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: access === value }}
                    >
                      <Ionicons name={icon} size={20} color={access === value ? colors.primary : colors.textMuted} />
                      <Text style={[styles.accessTitle, access === value && { color: colors.primary }]}>{title}</Text>
                      <Text style={styles.accessHint}>{hint}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>
                  {access === 'restricted' ? 'People (email)' : 'Email the link to (optional)'}
                </Text>
                <View style={styles.emailRow}>
                  <TextInput
                    style={styles.emailInput}
                    value={emailInput}
                    onChangeText={setEmailInput}
                    onSubmitEditing={() => emailInput.trim() && addEmails(emailInput)}
                    placeholder="name@example.com"
                    placeholderTextColor={colors.textFaint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    testID="share-email-input"
                  />
                  <Button
                    title="Add"
                    variant="secondary"
                    onPress={() => emailInput.trim() && addEmails(emailInput)}
                    testID="share-add-email"
                    style={styles.addButton}
                  />
                </View>
                {emails.length > 0 && (
                  <View style={styles.chips}>
                    {emails.map((email) => (
                      <View key={email} style={styles.chip} testID={`email-chip-${email}`}>
                        <Ionicons name="person-circle-outline" size={16} color={colors.primary} />
                        <Text style={styles.chipText}>{email}</Text>
                        <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => setEmails(emails.filter((e) => e !== email))} hitSlop={6} accessibilityLabel={`Remove ${email}`}>
                          <Ionicons name="close" size={14} color={colors.textMuted} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Allow download</Text>
                    <Text style={styles.accessHint}>When off, people can view and play but not download</Text>
                  </View>
                  <Switch value={allowDownload} onValueChange={setAllowDownload} testID="share-allow-download" />
                </View>

                {mode === 'create' && (
                  <>
                    <Text style={styles.label}>Link expires</Text>
                    <View style={styles.chips}>
                      {EXPIRY_CHOICES.map((choice) => (
                        <Pressable
                          key={choice.label}
                          onPress={() => setExpiresInDays(choice.days)}
                          style={({ focused }) => [styles.expiry, expiresInDays === choice.days && styles.expirySelected, tvFocus(focused)]}
                          testID={`expiry-${choice.days ?? 'never'}`}
                        >
                          <Text style={[styles.expiryText, expiresInDays === choice.days && { color: colors.primary }]}>
                            {choice.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}

                {error ? (
                  <Text style={styles.error} testID="share-error">
                    {error}
                  </Text>
                ) : null}
              </ScrollView>

              <View style={styles.footer}>
                <Button title="Cancel" variant="secondary" onPress={onClose} disabled={busy} style={styles.footerButton} />
                <Button
                  title={mode === 'create' ? 'Create link' : 'Save'}
                  icon={mode === 'create' ? 'link' : 'checkmark'}
                  onPress={submit}
                  loading={busy}
                  testID="share-submit"
                  style={styles.footerButton}
                />
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '92%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  scroll: {
    flexGrow: 0,
  },
  body: {
    padding: spacing.lg,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },
  accessRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  accessOption: {
    flex: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 4,
  },
  accessSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  accessTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  accessHint: {
    fontSize: 12,
    color: colors.textMuted,
  },
  emailRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  emailInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 15,
    color: colors.text,
  },
  addButton: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  chipText: {
    fontSize: 13,
    color: colors.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    marginVertical: spacing.md,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  expiry: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  expirySelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  expiryText: {
    fontSize: 13,
    color: colors.text,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginTop: spacing.md,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerButton: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
  successIcon: {
    alignItems: 'center',
  },
  successTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginVertical: spacing.sm,
  },
  linkBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  linkText: {
    fontSize: 13,
    color: colors.text,
  },
  note: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.md,
    lineHeight: 19,
  },
});
