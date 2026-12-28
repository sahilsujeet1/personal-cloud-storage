/**
 * Which modifier keys are held (web): Shift (select a range) and Ctrl/Cmd
 * (toggle one item), as in Windows Explorer. Item press handlers don't get the
 * keyboard state, so it is tracked here. Always "none" on phones.
 */

import { Platform } from 'react-native';

const held = { shift: false, ctrl: false };
let listening = false;

function listen(): void {
  if (listening || Platform.OS !== 'web' || typeof window === 'undefined' || !window.addEventListener) return;
  listening = true;
  const update = (event: KeyboardEvent) => {
    held.shift = event.shiftKey;
    held.ctrl = event.ctrlKey || event.metaKey;
  };
  window.addEventListener('keydown', update);
  window.addEventListener('keyup', update);
  // Mouse clicks carry the keys too (e.g. after switching windows with Shift held)
  window.addEventListener('mousedown', (event) => update(event as unknown as KeyboardEvent), true);
  window.addEventListener('blur', () => {
    held.shift = false;
    held.ctrl = false;
  });
}

export function modifierKeys(): { shift: boolean; ctrl: boolean } {
  listen();
  return { ...held };
}

export function setModifierKeysForTests(keys: { shift?: boolean; ctrl?: boolean }): void {
  held.shift = !!keys.shift;
  held.ctrl = !!keys.ctrl;
}
