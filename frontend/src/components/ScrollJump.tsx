import { useCallback, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useBottomOverlayShowing } from '../state/overlays';
import { spacing } from '../theme';
import { isTV, tvFocus } from '../tv';

/** Phone-sized web pages count as phones. */
const PHONE_MAX_WIDTH = 768;
/** Within this distance of an end counts as being there. */
const EDGE_PX = 8;
/** Long lists render more rows as they scroll, so the end moves: follow it this many times. */
const END_TRIES = 8;
const END_RETRY_MS = 150;

function scrollTo(list: any, y: number, animated: boolean): void {
  if (list?.scrollToOffset) list.scrollToOffset({ offset: y, animated });
  else if (list?.scrollTo) list.scrollTo({ y, animated });
  else list?.getScrollResponder?.()?.scrollTo?.({ y, animated }); // SectionList
}

function scrollToBottom(list: any): void {
  if (list?.scrollToEnd) list.scrollToEnd({ animated: true });
  else list?.getScrollResponder?.()?.scrollToEnd?.({ animated: true }); // SectionList
}

/**
 * For long lists on phones: a translucent "to the top" button in the list's top
 * right corner (once scrolled down) and "to the bottom" in its bottom right corner
 * (until the end is reached; hidden while the upload panel is showing). Shown only
 * when the list is taller than its space.
 *
 * Also keeps the scroll position when another screen (e.g. the file viewer) is
 * opened on top and closed again.
 *
 * Spread `listProps` on the FlatList / SectionList / ScrollView and render
 * `buttons` next to it, inside a container that fills the same area.
 */
export function useScrollJump() {
  const ref = useRef<any>(null);
  const metrics = useRef({ offset: 0, content: 0, viewport: 0 });
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const { width } = useWindowDimensions();
  const phone = Platform.OS !== 'web' || width < PHONE_MAX_WIDTH;
  const panelShowing = useBottomOverlayShowing();

  const update = useCallback(() => {
    const { offset, content, viewport } = metrics.current;
    const range = content - viewport;
    const scrolls = viewport > 0 && range > EDGE_PX;
    const next = { top: scrolls && offset > EDGE_PX, bottom: scrolls && offset < range - EDGE_PX };
    setEdges((previous) => (previous.top === next.top && previous.bottom === next.bottom ? previous : next));
  }, []);

  // Leaving the screen remembers the position; coming back puts the list there again
  // (on web hidden screens lose their scroll position; lists can also be re-created)
  const saved = useRef(0);
  useFocusEffect(
    useCallback(() => {
      const target = saved.current;
      const timers: ReturnType<typeof setTimeout>[] = [];
      if (target > 0) {
        const restore = () => {
          if (Math.abs(metrics.current.offset - target) > 1) scrollTo(ref.current, target, false);
        };
        timers.push(setTimeout(restore, 0), setTimeout(restore, 150));
      }
      return () => {
        timers.forEach(clearTimeout);
        saved.current = metrics.current.offset;
      };
    }, [])
  );

  // Scroll to the end, again while rows rendered on the way make the list longer
  const endTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const goToBottom = (tries = END_TRIES) => {
    clearTimeout(endTimer.current);
    const { content, viewport } = metrics.current;
    // First the list's own idea of the end (renders the last rows), then the measured end
    if (tries === END_TRIES) scrollToBottom(ref.current);
    else scrollTo(ref.current, Math.max(0, content - viewport), true);
    if (tries <= 1) return;
    endTimer.current = setTimeout(() => {
      const now = metrics.current;
      if (now.offset < now.content - now.viewport - EDGE_PX) goToBottom(tries - 1);
    }, END_RETRY_MS);
  };

  const listProps = {
    ref,
    scrollEventThrottle: 64,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      metrics.current = { offset: contentOffset.y, content: contentSize.height, viewport: layoutMeasurement.height };
      update();
    },
    onContentSizeChange: (_width: number, height: number) => {
      metrics.current.content = height;
      update();
    },
    onLayout: (event: LayoutChangeEvent) => {
      metrics.current.viewport = event.nativeEvent.layout.height;
      update();
    },
  };

  const button = (direction: 'top' | 'bottom') => (
    <Pressable
      key={direction}
      onPress={() => {
        if (direction === 'bottom') goToBottom();
        else {
          clearTimeout(endTimer.current);
          scrollTo(ref.current, 0, true);
        }
      }}
      style={({ pressed, focused }) => [styles.button, direction === 'top' ? styles.top : styles.bottom, pressed && styles.pressed, tvFocus(focused)]}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={direction === 'bottom' ? 'Scroll to the bottom' : 'Scroll to the top'}
      testID={`scroll-to-${direction}`}
    >
      <Ionicons name={direction === 'bottom' ? 'arrow-down' : 'arrow-up'} size={18} color="#fff" />
    </Pressable>
  );

  // TV: the remote scrolls the list by moving focus, so no jump buttons
  const buttons = phone && !isTV ? (
    <>
      {edges.top && button('top')}
      {edges.bottom && !panelShowing && button('bottom')}
    </>
  ) : null;

  /** For drag-select: where the list is scrolled, and a way to scroll it. */
  const scroller = useMemo(
    () => ({ metrics: () => metrics.current, scrollTo: (y: number) => scrollTo(ref.current, y, false) }),
    []
  );

  return { listProps, buttons, scroller };
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: spacing.xs,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    zIndex: 5,
  },
  top: {
    top: spacing.sm,
  },
  bottom: {
    bottom: spacing.lg,
  },
  pressed: {
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
});
