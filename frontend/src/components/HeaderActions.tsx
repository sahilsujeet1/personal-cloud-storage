import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { authService } from '../services/auth.service';
import { colors, radius, shadow, spacing, MODAL_ANIMATION } from '../theme';
import { isTV, tvFocus } from '../tv';
import { confirmAction } from '../utils/confirm';

/** TV: asks first, so an OK pressed by mistake doesn't sign out (elsewhere: at once). */
const signOut = () =>
  isTV ? confirmAction('Sign out?', 'You will need your email and password to sign in again.', 'Sign out', () => authService.signOut()) : authService.signOut();

/** Below this width the actions move into a menu. */
export const HEADER_MENU_BREAKPOINT = 640;

interface Action {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  tone?: 'primary' | 'muted';
}

interface HeaderActionsProps {
  navigation: { navigate: (screen: string, params?: object) => void; popTo?: (screen: string) => void };
  routeName: string;
}

/**
 * The signed-in header actions (Uploads, Shared, Sign out; My devices away from
 * home), on every screen: inline buttons on wide screens, a dropdown on phones.
 */
export const HeaderActions: React.FC<HeaderActionsProps> = ({ navigation, routeName }) => {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);

  const actions: Action[] = [
    ...(routeName !== 'DeviceList'
      ? [{
          key: 'home',
          label: 'My devices',
          icon: 'home-outline' as const,
          // React Navigation 7: navigate() would push another My Devices; go back to the existing one
          onPress: () => (navigation.popTo ? navigation.popTo('DeviceList') : navigation.navigate('DeviceList')),
          tone: 'primary' as const,
        }]
      : []),
    { key: 'uploads', label: 'Uploads', icon: 'cloud-upload-outline', onPress: () => navigation.navigate('Uploads'), tone: 'primary' },
    { key: 'shared', label: 'Shared', icon: 'share-social-outline', onPress: () => navigation.navigate('SharedLinks'), tone: 'primary' },
    { key: 'logout', label: 'Sign out', icon: 'log-out-outline', onPress: signOut, tone: 'muted' },
  ];

  if (width >= HEADER_MENU_BREAKPOINT) {
    return (
      <View style={styles.inline}>
        {actions.map((action) => (
          <Pressable key={action.key} onPress={action.onPress} style={({ focused }) => [styles.inlineAction, tvFocus(focused)]} hitSlop={8} testID={`header-${action.key}`}>
            <Ionicons name={action.icon} size={20} color={action.tone === 'muted' ? colors.textMuted : colors.primary} />
            <Text style={[styles.inlineText, action.tone !== 'muted' && { color: colors.primary }]}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={({ focused }) => [styles.menuButton, tvFocus(focused)]} hitSlop={8} accessibilityLabel="Menu" testID="header-menu-button">
        <Ionicons name="menu" size={24} color={colors.text} />
      </Pressable>
      <Modal visible={open} transparent animationType={MODAL_ANIMATION} onRequestClose={() => setOpen(false)}>
        <Pressable focusable={!isTV} style={styles.backdrop} onPress={() => setOpen(false)} testID="header-menu-backdrop">
          <View style={styles.dropdown} testID="header-menu">
            {actions.map((action) => (
              <Pressable
                key={action.key}
                style={({ pressed, focused }) => [styles.item, pressed && styles.itemPressed, tvFocus(focused)]}
                onPress={() => {
                  setOpen(false);
                  action.onPress();
                }}
                testID={`header-menu-${action.key}`}
              >
                <Ionicons name={action.icon} size={20} color={action.tone === 'muted' ? colors.textMuted : colors.primary} />
                <Text style={styles.itemText}>{action.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  inlineText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  menuButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.25)',
  },
  dropdown: {
    position: 'absolute',
    top: 56,
    right: spacing.sm,
    minWidth: 200,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    ...shadow,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  itemPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  itemText: {
    fontSize: 15,
    color: colors.text,
  },
});
