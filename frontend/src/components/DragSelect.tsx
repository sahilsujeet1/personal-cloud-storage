import { useCallback, useEffect, useMemo, useRef } from 'react';
import { LayoutRectangle, View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { isTV } from '../tv';
import { DragCell, dragSelection, edgeScrollSpeed, GridGeometry, itemAt } from '../utils/dragSelect';

/** Hold this long before dragging selects (a quick swipe still scrolls). */
const HOLD_MS = 300;
const AUTO_SCROLL_MS = 40;

interface Options {
  /** Item names in the order shown. */
  order: string[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  /** Turns selection mode on (the drag can start it). */
  onStart: () => void;
  /** Tile grids: where the columns are (lists have one item per row). */
  grid?: GridGeometry;
  /** The list's scroll position and size, and a way to scroll it. */
  scroller: { metrics: () => { offset: number; content: number; viewport: number }; scrollTo: (y: number) => void };
  /** Forget measured rows when the list is rebuilt (another folder, layout or grouping). */
  resetKey: string;
}

/**
 * Press and hold a file, then drag over others to select them (Google Photos style),
 * with auto-scroll near the top and bottom edges. Works with touch and the mouse.
 *
 * Give the list `CellRendererComponent={drag.Cell}` and wrap it in
 * `<GestureDetector gesture={drag.gesture}>` (on a View that fills the list area).
 * `drag.justDragged()` tells item handlers to ignore the press that ends a drag.
 */
export function useDragSelect({ order, selected, onChange, onStart, grid, scroller, resetKey }: Options) {
  const cells = useRef(new Map<string, DragCell>());
  useEffect(() => cells.current.clear(), [resetKey]);

  // Latest values for the gesture callbacks (the gesture object stays the same)
  const latest = useRef({ order, selected, onChange, onStart, grid, scroller });
  latest.current = { order, selected, onChange, onStart, grid, scroller };

  const drag = useRef<{ anchor: string; base: Set<string>; adding: boolean; x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const endedAt = useRef(0);

  // Rows report where they are in the list (content coordinates)
  const Cell = useMemo(
    () =>
      function DragSelectCell({ item, cellKey, onLayout, children, ...rest }: any) {
        return (
          <View
            {...rest}
            onLayout={(event) => {
              const layout: LayoutRectangle = event.nativeEvent.layout;
              const names = Array.isArray(item) ? item.map((e) => e?.name).filter(Boolean) : typeof item?.name === 'string' ? [item.name] : [];
              cells.current.set(String(cellKey), { top: layout.y, height: layout.height, names });
              onLayout?.(event);
            }}
          >
            {children}
          </View>
        );
      },
    []
  );

  const update = useCallback(() => {
    const active = drag.current;
    if (!active) return;
    const { order: names, onChange: change, grid: geometry, scroller: list } = latest.current;
    const current = itemAt(cells.current.values(), active.x, active.y + list.metrics().offset, geometry);
    if (current) change(dragSelection(names, active.base, active.anchor, current, active.adding));
  }, []);

  const stopAutoScroll = useCallback(() => {
    clearInterval(timer.current);
    timer.current = undefined;
  }, []);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!isTV) // no touch on a TV: long-press OK starts selecting, OK toggles
        .activateAfterLongPress(HOLD_MS)
        .runOnJS(true)
        .onStart((event) => {
          const { selected: chosen, onStart: start, grid: geometry, scroller: list } = latest.current;
          const anchor = itemAt(cells.current.values(), event.x, event.y + list.metrics().offset, geometry);
          if (!anchor) return;
          start();
          drag.current = { anchor, base: new Set(chosen), adding: !chosen.has(anchor), x: event.x, y: event.y };
          update();
        })
        .onUpdate((event) => {
          const active = drag.current;
          if (!active) return;
          active.x = event.x;
          active.y = event.y;
          update();
          // Near an edge: keep scrolling (and selecting) while the finger stays there
          const speed = edgeScrollSpeed(event.y, latest.current.scroller.metrics().viewport);
          if (speed === 0) stopAutoScroll();
          else if (!timer.current) {
            timer.current = setInterval(() => {
              const list = latest.current.scroller;
              const { offset, content, viewport } = list.metrics();
              const pace = drag.current ? edgeScrollSpeed(drag.current.y, viewport) : 0;
              const target = Math.max(0, Math.min(content - viewport, offset + pace));
              if (pace === 0 || target === offset) return;
              list.scrollTo(target);
              update();
            }, AUTO_SCROLL_MS);
          }
        })
        .onFinalize(() => {
          if (drag.current) endedAt.current = Date.now();
          drag.current = null;
          stopAutoScroll();
        }),
    [update, stopAutoScroll]
  );

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  /** The press/long-press that ends a drag shouldn't also toggle an item. */
  const justDragged = useCallback(() => !!drag.current || Date.now() - endedAt.current < 400, []);

  return { gesture, Cell, justDragged };
}
