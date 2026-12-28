/**
 * Live storage overview shared by every screen: polled while at least one
 * screen uses it, so a disk attached to a computer shows up within seconds.
 * Also remembers which "new disk" notices the user dismissed.
 */

import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { storageService, StorageOverview } from '../services/storage.service';

const POLL_MS = 15_000; // attached-disk checks: often enough to notice a new disk, light on the network
const DISMISSED_KEY = 'pcs.dismissedVolumes';

export interface OverviewState {
  overview: StorageOverview | null;
  error: boolean;
}

let state: OverviewState = { overview: null, error: false };
let timer: ReturnType<typeof setInterval> | undefined;
let inFlight: Promise<void> | null = null;
const listeners = new Set<(value: OverviewState) => void>();

let dismissed = new Set<string>();
let dismissedLoaded = false;
const dismissedListeners = new Set<(value: Set<string>) => void>();

function publish(next: OverviewState): void {
  state = next;
  listeners.forEach((listener) => listener(state));
}

/** Fetches the overview now (concurrent calls share one request). */
export function refreshStorageOverview(): Promise<void> {
  if (!inFlight) {
    inFlight = storageService
      .overview()
      .then((overview) => publish({ overview, error: false }))
      .catch(() => publish({ ...state, error: true }))
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

function subscribe(listener: (value: OverviewState) => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    refreshStorageOverview();
    timer = setInterval(refreshStorageOverview, POLL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/** The current overview (refreshing every few seconds while mounted). */
export function useStorageOverview(): OverviewState & { refresh: () => Promise<void> } {
  const [value, setValue] = useState<OverviewState>(state);
  useEffect(() => subscribe(setValue), []);
  return { ...value, refresh: refreshStorageOverview };
}

async function loadDismissed(): Promise<void> {
  if (dismissedLoaded) return;
  dismissedLoaded = true;
  try {
    const stored = JSON.parse((await AsyncStorage.getItem(DISMISSED_KEY)) || '[]');
    if (Array.isArray(stored)) {
      dismissed = new Set([...dismissed, ...stored.filter((k) => typeof k === 'string')]);
      dismissedListeners.forEach((listener) => listener(dismissed));
    }
  } catch {
    // keep what we have
  }
}

/** Keys of attached disks whose "new disk" notice was dismissed, and a function to dismiss more. */
export function useDismissedVolumes(): [Set<string>, (keys: string[]) => void] {
  const [value, setValue] = useState(dismissed);
  useEffect(() => {
    dismissedListeners.add(setValue);
    loadDismissed();
    return () => {
      dismissedListeners.delete(setValue);
    };
  }, []);
  const dismiss = useCallback((keys: string[]) => {
    dismissed = new Set([...dismissed, ...keys]);
    dismissedListeners.forEach((listener) => listener(dismissed));
    Promise.resolve()
      .then(() => AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify([...dismissed].slice(-200))))
      .catch(() => {});
  }, []);
  return [value, dismiss];
}

/** Test helper. */
export function resetStorageOverviewForTests(): void {
  clearInterval(timer);
  timer = undefined;
  listeners.clear();
  state = { overview: null, error: false };
  inFlight = null;
  dismissed = new Set();
  dismissedLoaded = false;
}
