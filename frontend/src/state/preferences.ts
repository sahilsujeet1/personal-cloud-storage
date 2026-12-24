/**
 * App-wide user preferences, persisted on the device (AsyncStorage / localStorage on web)
 * and shared by every screen: changing one updates all mounted screens.
 */

import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GroupBy, SortOrder } from '../utils/arrange';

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
  sortPreference.reset();
  groupPreference.reset();
}

// ---- sort order and grouping (same behaviour: app-wide, persisted) ----------------


function persisted<T>(key: string, initial: T, valid: (value: unknown) => value is T) {
  let value = initial;
  let loadedValue = false;
  const subscribers = new Set<(v: T) => void>();
  const set = (next: T) => {
    value = next;
    subscribers.forEach((s) => s(next));
    Promise.resolve()
      .then(() => AsyncStorage.setItem(key, JSON.stringify(next)))
      .catch(() => {});
  };
  const load = async () => {
    if (loadedValue) return;
    loadedValue = true;
    try {
      const stored = await AsyncStorage.getItem(key);
      const parsed = stored ? JSON.parse(stored) : undefined;
      if (valid(parsed)) {
        value = parsed;
        subscribers.forEach((s) => s(value));
      }
    } catch {
      // keep the default
    }
  };
  const use = (): [T, (v: T) => void] => {
    const [current, setCurrent] = useState<T>(value);
    useEffect(() => {
      subscribers.add(setCurrent);
      setCurrent(value);
      load();
      return () => {
        subscribers.delete(setCurrent);
      };
    }, []);
    return [current, set];
  };
  const reset = () => {
    value = initial;
    loadedValue = false;
  };
  return { use, reset };
}

const sortPreference = persisted<SortOrder>(
  'pcs.sortOrder',
  { field: 'name', direction: 'asc' },
  (v): v is SortOrder =>
    !!v && ['name', 'modified', 'size', 'type'].includes((v as SortOrder).field) && ['asc', 'desc'].includes((v as SortOrder).direction)
);
const groupPreference = persisted<GroupBy>('pcs.groupBy', 'none', (v): v is GroupBy =>
  typeof v === 'string' && ['none', 'type', 'modified', 'size'].includes(v)
);

/** How files are sorted (folders always first), app-wide. */
export const useSortOrder = sortPreference.use;
/** How files are grouped, app-wide. */
export const useGroupBy = groupPreference.use;

