/**
 * Panels floating at the bottom of every screen (the upload progress panel).
 * Controls placed at the bottom of a screen hide while one is showing.
 */

import { useEffect, useSyncExternalStore } from 'react';

let open = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Marks a bottom panel as showing while `showing` is true (and the component is mounted). */
export function useBottomOverlay(showing: boolean): void {
  useEffect(() => {
    if (!showing) return undefined;
    open++;
    notify();
    return () => {
      open--;
      notify();
    };
  }, [showing]);
}

/** Is a bottom panel showing? */
export function useBottomOverlayShowing(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open > 0
  );
}
