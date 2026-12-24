/**
 * Design tokens shared by every screen, so spacing, colour and type stay consistent
 * on web, Android and iOS.
 */

import { Platform, ViewStyle } from 'react-native';

export const colors = {
  primary: '#2563eb',
  primaryPressed: '#1d4ed8',
  primarySoft: '#eff4ff',
  background: '#f5f7fb',
  surface: '#ffffff',
  surfaceMuted: '#f9fafb',
  border: '#e6e8ee',
  text: '#111827',
  textMuted: '#6b7280',
  textFaint: '#9ca3af',
  danger: '#dc2626',
  dangerSoft: '#fef2f2',
  success: '#16a34a',
  successSoft: '#e8f7ee',
  warning: '#b45309',
  warningSoft: '#fff7e6',
  viewer: '#0b0c10',
  viewerBar: 'rgba(11, 12, 16, 0.92)',
  viewerControl: 'rgba(255, 255, 255, 0.14)',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

export const font = {
  title: { fontSize: 24, fontWeight: '700' as const, color: colors.text },
  heading: { fontSize: 17, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 15, color: colors.text },
  caption: { fontSize: 13, color: colors.textMuted },
};

/** Content width on large screens (web/tablets), centered. */
export const MAX_CONTENT_WIDTH = 960;

// react-native-web wants boxShadow; native wants shadow*/elevation
export const shadow: ViewStyle = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(16, 24, 40, 0.06), 0 1px 3px rgba(16, 24, 40, 0.08)' } as ViewStyle,
  default: {
    shadowColor: '#101828',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
}) as ViewStyle;

/**
 * Modal animation for dialogs. On web, react-native-web only hands keyboard focus
 * to a dialog after its fade-in finishes (the previous dialog's focus trap stays
 * active until then), so typing right after opening could be lost. Dialogs appear
 * instantly on web; phones keep the fade.
 */
export const MODAL_ANIMATION: 'none' | 'fade' = Platform.OS === 'web' ? 'none' : 'fade';
