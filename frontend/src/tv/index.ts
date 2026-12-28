/**
 * Android TV / Google TV support.
 *
 * The same app runs on TVs (built with EXPO_TV=1, react-native-tvos). There is no
 * touch: everything is reached with the remote's D-pad, so the element that has
 * focus must stand out (`tvFocus`), each screen gives focus a starting point
 * (`hasTVPreferredFocus`), and touch gestures have remote equivalents.
 *
 * Sizes need no scaling: Android lays TV apps out on a ~960x540 dp canvas meant for
 * viewing from the couch, at 1080p and 4K alike. The app fills the whole screen;
 * its own padding keeps text away from the edges.
 */

import { Platform, StyleSheet, useTVEventHandler, ViewStyle } from 'react-native';
import { colors } from '../theme';

export const isTV: boolean = Platform.isTV === true;

/** A remote key: 'left' | 'right' | 'up' | 'down' | 'select' | 'longSelect' | 'playPause' | 'rewind' | 'fastForward' | … */
export type TVRemoteKey = string;

/**
 * Calls `onKey` for each key pressed on the TV remote. Does nothing elsewhere
 * (react-native-web has no TV events).
 */
export const useTVRemote: (onKey: (key: TVRemoteKey) => void) => void = isTV
  ? (onKey) => useTVEventHandler((event) => onKey(event.eventType))
  : () => {};


const styles = StyleSheet.create({
  focus: {
    // An outline doesn't change the layout (a border would push the content)
    outlineColor: colors.primary,
    outlineStyle: 'solid',
    outlineWidth: 3,
    outlineOffset: 2,
    transform: [{ scale: 1.03 }],
  } as ViewStyle,
  row: {
    backgroundColor: colors.primarySoft,
  },
  flat: {
    transform: [],
  },
});

/** The focus ring for the element the remote is on (TV only). Use in Pressable style callbacks. */
export function tvFocus(focused: boolean | undefined): ViewStyle | undefined {
  return isTV && focused ? styles.focus : undefined;
}

/** For full-width cards: the ring without growing (it would reach the screen edges). */
export function tvFocusWide(focused: boolean | undefined): ViewStyle[] | undefined {
  return isTV && focused ? [styles.focus, styles.flat] : undefined;
}

/** For list rows inside a rounded card (which clips the ring): a tinted background too. */
export function tvFocusRow(focused: boolean | undefined): ViewStyle[] | undefined {
  return isTV && focused ? [styles.focus, styles.flat, styles.row] : undefined;
}
