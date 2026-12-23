/**
 * App-wide user preferences, persisted on the device (AsyncStorage / localStorage on web)
 * and shared by every screen: changing one updates all mounted screens.
 */

import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type FileLayout = 'list' | 'icons' | 'thumbnails';

const LAYOUT_KEY = 'pcs.fileLayout';
const LAYOUTS: FileLayout[] = ['list', 'icons', 'thumbnails'];

let layout: FileLayout = 'list';
let loaded = false;
const listeners = new Set<(value: FileLayout) => void>();

async function loadLayout(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const stored = await AsyncStorage.getItem(LAYOUT_KEY);
    if (stored && (LAYOUTS as string[]).includes(stored)) {
      layout = stored as FileLayout;
      listeners.forEach((listener) => listener(layout));
    }
  } catch {
    // keep the default
  }
}

export function setFileLayout(value: FileLayout): void {
  layout = value;
  listeners.forEach((listener) => listener(value));
  // Never let a storage failure break the UI; the in-memory value still applies
  Promise.resolve()
    .then(() => AsyncStorage.setItem(LAYOUT_KEY, value))
    .catch(() => {});
}

/** Current file layout and a setter; persists across sessions and screens. */
export function useFileLayout(): [FileLayout, (value: FileLayout) => void] {
  const [value, setValue] = useState<FileLayout>(layout);

  useEffect(() => {
    listeners.add(setValue);
    setValue(layout);
    loadLayout();
    return () => {
      listeners.delete(setValue);
    };
  }, []);

  return [value, setFileLayout];
}

/** Test helper: forget the in-memory value so the next hook reloads from storage. */
export function resetPreferencesForTests(): void {
  layout = 'list';
  loaded = false;
}
