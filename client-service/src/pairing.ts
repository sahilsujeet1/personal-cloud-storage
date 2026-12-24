/**
 * Pairing — obtain a device token by showing a code the owner enters in the app.
 */

import * as os from 'os';

type DeviceType = 'WINDOWS' | 'MACOS' | 'LINUX';

export interface PairingResult {
  deviceId: string;
  deviceToken: string;
}

const POLL_INTERVAL_MS = 3_000;

export function deviceType(platform: NodeJS.Platform = process.platform): DeviceType {
  if (platform === 'win32') return 'WINDOWS';
  if (platform === 'darwin') return 'MACOS';
  return 'LINUX';
}

async function post<T>(url: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

export async function pairDevice(
  apiBaseUrl: string,
  deviceUuid: string,
  showCode: (code: string, expiresInSeconds: number) => void,
  deviceName = os.hostname()
): Promise<PairingResult> {
  const init = await post<{ registrationCode: string; registrationToken: string; expiresIn: number; error?: string }>(
    `${apiBaseUrl}/v1/devices/register-init`,
    { deviceName, deviceType: deviceType(), deviceUuid }
  );
  if (init.status !== 200) {
    throw new Error(`Pairing failed (HTTP ${init.status}): ${init.data.error || 'unknown error'}`);
  }

  showCode(init.data.registrationCode, init.data.expiresIn);

  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const status = await post<{ status?: string; deviceId?: string; deviceToken?: string }>(
      `${apiBaseUrl}/v1/devices/register-status`,
      { registrationToken: init.data.registrationToken }
    );

    if (status.status === 200 && status.data.status === 'confirmed') {
      return { deviceId: status.data.deviceId!, deviceToken: status.data.deviceToken! };
    }
    if (status.status === 410) {
      throw new Error('Pairing code expired. Restart the agent to get a new code.');
    }
    if (status.status !== 200 && status.status !== 429) {
      throw new Error(`Pairing failed (HTTP ${status.status})`);
    }
  }
}
