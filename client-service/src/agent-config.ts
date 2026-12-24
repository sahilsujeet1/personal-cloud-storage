/**
 * Agent configuration persisted at ~/.pcs-agent/config.json (owner-only perms).
 * Holds the device identity and the device token received after pairing.
 */

import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { StoredShare } from './relay/shares';

export interface AgentConfig {
  deviceUuid: string; // stable hardware-ish identity, generated once
  serverUrl?: string;
  deviceId?: string;
  deviceToken?: string;
  shares?: StoredShare[]; // disks and folders shared from the app
}

export function defaultConfigPath(): string {
  return process.env.PCS_AGENT_CONFIG || path.join(os.homedir(), '.pcs-agent', 'config.json');
}

export function loadConfig(file = defaultConfigPath()): AgentConfig {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed.deviceUuid === 'string') return parsed;
  } catch {
    // first run or unreadable — start fresh
  }
  const fresh: AgentConfig = { deviceUuid: randomUUID() };
  saveConfig(fresh, file);
  return fresh;
}

export function saveConfig(config: AgentConfig, file = defaultConfigPath()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
}
