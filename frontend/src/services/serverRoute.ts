/**
 * Talk to the PCS server directly over the local network when the phone
 * is on the same Wi-Fi (much faster than an internet tunnel such as Cloudflare),
 * and use the chosen ("home") address otherwise.
 *
 * - After sign-in the server lists its local addresses (GET /v1/server/addresses,
 *   signed in only) and its id; both are remembered per home address.
 * - Each local address is probed (GET /v1/health, 1.5 s); the first one that
 *   answers with the same server id is used. No answer: the home address.
 * - Checked again when the app comes to the foreground, when the network changes,
 *   and every minute while on the home address.
 * - A request that gets no response on a local address switches back to the home
 *   address and is sent once more there.
 *
 * Web: the same, except that a page opened over https can only use the server's
 * https local addresses (browsers block http requests from https pages). Their
 * certificate is self-signed, so each browser has to accept it once: until then
 * `certificateLink()` points to the page that asks.
 */

import { AppState } from 'react-native';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { api, blockedByPage, getHomeUrl, isLocalAddress, setActiveApiUrl, setNetworkErrorHandler } from './api';

export type RouteMode = 'direct' | 'home';

interface LanInfo {
  home: string; // the home address the list belongs to
  serverId: string;
  lanUrls: string[];
}

const LAN_KEY = 'pcs.lan';
export const routeTiming = { probeMs: 1500, recheckMs: 60_000 };

let lan: LanInfo | null = null;
let mode: RouteMode = 'home';
let checking: Promise<void> | null = null;
let started = false;
const cleanups: (() => void)[] = [];
const listeners = new Set<(mode: RouteMode) => void>();

export function getRouteMode(): RouteMode {
  return mode;
}

/** Local addresses this page could use (all of them, except http ones on an https web page). */
function usableLanUrls(info: LanInfo): string[] {
  return info.lanUrls.filter((url) => url !== info.home && !blockedByPage(url));
}

/**
 * Web over https, not connected directly although the server has https local addresses:
 * the browser may not trust their certificate yet (or the computer isn't on this network).
 * The page to open (and accept) once, or null.
 */
export function certificateLink(): string | null {
  if (mode === 'direct' || !lan || lan.home !== getHomeUrl()) return null;
  const secure = lan.lanUrls.filter((url) => /^https:/i.test(url) && !blockedByPage(url));
  if (!secure.length || !blockedByPage('http://x')) return null; // only pages that block http
  return `${secure[0]}/v1/health`;
}

/** Web over https: the server has local addresses, but the browser won't let the page use any (older server without https). */
export function directBlockedByPage(): boolean {
  return !!lan && lan.home === getHomeUrl() && lan.lanUrls.length > 0 && lan.lanUrls.every(blockedByPage);
}

/** Subscribe to route changes ('direct' = on the same network). Returns an unsubscribe function. */
export function onRouteChange(listener: (mode: RouteMode) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function use(next: RouteMode, url: string): void {
  setActiveApiUrl(url);
  if (next !== mode) {
    mode = next;
    listeners.forEach((listener) => listener(mode));
  }
}

async function probe(url: string, serverId: string): Promise<boolean> {
  try {
    const res = await axios.get(`${url}/v1/health`, { timeout: routeTiming.probeMs });
    return res.data?.serverId === serverId;
  } catch {
    return false;
  }
}

/** The first candidate that answers as this server, or null. */
function firstReachable(urls: string[], serverId: string): Promise<string | null> {
  return new Promise((resolve) => {
    let pending = urls.length;
    if (!pending) resolve(null);
    urls.forEach((url) =>
      probe(url, serverId).then((ok) => {
        if (ok) resolve(url);
        else if (--pending === 0) resolve(null);
      })
    );
  });
}

/** Picks the fastest reachable address of the server (direct if possible). */
export function checkRoute(): Promise<void> {
  if (checking) return checking;
  checking = (async () => {
    const home = getHomeUrl();
    const known = lan && lan.home === home && !isLocalAddress(home) ? lan : null;
    const direct = known ? await firstReachable(usableLanUrls(known), known.serverId) : null;
    // The home address may have changed while probing
    if (getHomeUrl() !== home) return;
    if (direct) use('direct', direct);
    else use('home', home);
  })().finally(() => {
    checking = null;
  });
  return checking;
}

/** Signed in: asks the server for its local addresses, then picks the route. */
export async function learnLanAddresses(): Promise<void> {
  const home = getHomeUrl();
  try {
    const res = await api.get<{ serverId: string; lanUrls: string[] }>('/v1/server/addresses');
    lan = { home, serverId: res.data.serverId, lanUrls: res.data.lanUrls || [] };
    await AsyncStorage.setItem(LAN_KEY, JSON.stringify(lan)).catch(() => {});
  } catch {
    // Older server or unreachable: keep what is known
  }
  await checkRoute();
}

/** No response on a local address: back to the home address, and retry there once. */
async function fallBack(error: any): Promise<any | null> {
  const config = error?.config;
  if (!config || config.__pcsRetried || mode !== 'direct') return null;
  const home = getHomeUrl();
  if (!config.baseURL || config.baseURL === home) return null;
  use('home', home);
  return api.request({ ...config, baseURL: home, __pcsRetried: true });
}

/** Starts choosing the route (call once after the saved server address is loaded). */
export async function startServerRoute(): Promise<void> {
  if (started) return;
  started = true;
  setNetworkErrorHandler(fallBack);
  try {
    const stored = JSON.parse((await AsyncStorage.getItem(LAN_KEY)) || 'null');
    if (stored?.serverId && Array.isArray(stored.lanUrls)) lan = stored;
  } catch {
    // nothing remembered
  }
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void checkRoute();
  });
  const network = NetInfo.addEventListener(() => void checkRoute());
  const timer = setInterval(() => {
    if (mode === 'home' && lan?.lanUrls.length && AppState.currentState === 'active') void checkRoute();
  }, routeTiming.recheckMs);
  cleanups.push(() => appState.remove(), network, () => clearInterval(timer));
  await checkRoute();
}

export function resetServerRouteForTests(): void {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  setNetworkErrorHandler(null);
  lan = null;
  mode = 'home';
  checking = null;
  started = false;
  listeners.clear();
}
