/**
 * Pairing — obtain a device token by showing a code the owner enters in the app.
 *
 * Keeps going until the code is entered:
 * - server unreachable, overloaded (5xx) or rate-limiting (429): waits with
 *   exponential backoff (1 s doubling to 60 s, with jitter) and tries again;
 * - code expired (5 min): asks for a new code and shows it.
 * Only answers that retrying can't fix (e.g. a rejected request) end pairing.
 */

import * as os from 'os';
import { Backoff } from './backoff';
import type { JsonPost } from './server-tls';

type DeviceType = 'WINDOWS' | 'MACOS' | 'LINUX';

export interface PairingResult {
  deviceId: string;
  deviceToken: string;
}

export interface PairingOptions {
  deviceName?: string;
  /** A new code is about to be requested (the previous one expired). */
  onExpired?: () => void;
  /** The server couldn't be reached or was busy; the next try is in `delayMs`. */
  onRetry?: (reason: string, delayMs: number) => void;
  pollMs?: number;
  /** Sends the requests (e.g. trusting the server's own certificate); default: fetch */
  send?: JsonPost;
  backoff?: Backoff;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const POLL_INTERVAL_MS = 3_000;

export function deviceType(platform: NodeJS.Platform = process.platform): DeviceType {
  if (platform === 'win32') return 'WINDOWS';
  if (platform === 'darwin') return 'MACOS';
  return 'LINUX';
}

/** The request didn't get an answer, or got one that means "try again later". */
class RetryableError extends Error {}

async function post<T>(url: string, body: unknown, send?: JsonPost): Promise<{ status: number; data: T }> {
  let status: number;
  let data: T;
  try {
    if (send) {
      ({ status, data } = await send<T>(url, body));
    } else {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      status = res.status;
      data = (await res.json().catch(() => ({}))) as T;
    }
  } catch (error) {
    const cause = (error as { code?: string; cause?: { code?: string } }).cause?.code || (error as { code?: string }).code;
    throw new RetryableError(`server unreachable${cause ? ` (${cause})` : ''}`);
  }
  if (status >= 500 || status === 429) {
    throw new RetryableError(status === 429 ? 'too many requests' : `server error (HTTP ${status})`);
  }
  return { status, data };
}

export async function pairDevice(
  apiBaseUrl: string,
  deviceUuid: string,
  showCode: (code: string, expiresInSeconds: number) => void,
  options: PairingOptions = {}
): Promise<PairingResult> {
  const deviceName = options.deviceName || os.hostname();
  const backoff = options.backoff || new Backoff();
  const sleep = options.sleep || ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now || Date.now;
  const pollMs = options.pollMs ?? POLL_INTERVAL_MS;

  /** Sends until the server answers (waiting longer after each failed try). */
  const request = async <T>(path: string, body: unknown) => {
    for (;;) {
      try {
        const res = await post<T>(`${apiBaseUrl}${path}`, body, options.send);
        backoff.reset();
        return res;
      } catch (error) {
        if (!(error instanceof RetryableError)) throw error;
        const delay = backoff.next();
        options.onRetry?.(error.message, delay);
        await sleep(delay);
      }
    }
  };

  for (;;) {
    const init = await request<{ registrationCode: string; registrationToken: string; expiresIn: number; error?: string }>(
      '/v1/devices/register-init',
      { deviceName, deviceType: deviceType(), deviceUuid }
    );
    if (init.status !== 200) {
      throw new Error(`Pairing failed (HTTP ${init.status}): ${init.data.error || 'unknown error'}`);
    }
    const expiresAt = now() + init.data.expiresIn * 1000;
    showCode(init.data.registrationCode, init.data.expiresIn);

    // Wait for the owner to enter the code; a new code once it expires
    for (;;) {
      await sleep(pollMs);
      if (now() >= expiresAt) break;
      const status = await request<{ status?: string; deviceId?: string; deviceToken?: string }>(
        '/v1/devices/register-status',
        { registrationToken: init.data.registrationToken }
      );
      if (status.status === 200 && status.data.status === 'confirmed') {
        return { deviceId: status.data.deviceId!, deviceToken: status.data.deviceToken! };
      }
      if (status.status === 410 || status.status === 401) break; // expired (the registration token too)
      if (status.status !== 200) throw new Error(`Pairing failed (HTTP ${status.status})`);
    }
    options.onExpired?.();
  }
}
