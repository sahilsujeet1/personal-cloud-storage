/**
 * PCS Agent — Main Entry Point
 *
 * Runs on the PC whose drives should be reachable online:
 * 1. First run: pairs with the user's account (shows a code to enter in the app)
 * 2. Connects out to the backend relay and serves read-only file requests
 *
 * Environment:
 *   PCS_SERVER_URL        backend base URL (default http://localhost:3001)
 *   SHARE_PATHS           comma-separated folders to share (default: attached non-system drives)
 *   INCLUDE_SYSTEM_DRIVE  "true" to also share C:\ or /
 *   PCS_AGENT_CONFIG      config file path (default ~/.pcs-agent/config.json)
 */

import 'dotenv/config';
import { loadConfig, saveConfig } from './agent-config';
import { pairDevice } from './pairing';
import { FsHandler } from './relay/fs-handler';
import { RelayAgent } from './relay/relay-agent';
import { ShareResolver } from './relay/shares';
import { RELAY_PATH } from './relay/relay.protocol';

const SERVER_URL = (process.env.PCS_SERVER_URL || 'http://localhost:3001').replace(/\/+$/, '');
const API_BASE = `${SERVER_URL}/api`;
const RELAY_URL = SERVER_URL.replace(/^http/, 'ws') + RELAY_PATH;

async function main(): Promise<void> {
  console.log('\n========================================');
  console.log('  PCS Agent');
  console.log('========================================\n');
  console.log(`Server: ${SERVER_URL}`);

  const shares = new ShareResolver({
    sharePaths: (process.env.SHARE_PATHS || '').split(','),
    includeSystemDrive: process.env.INCLUDE_SYSTEM_DRIVE === 'true',
  });
  const shared = await shares.list();
  if (shared.length === 0) {
    console.warn('⚠ No drives to share. Attach a drive or set SHARE_PATHS=/path/one,/path/two');
  } else {
    console.log(`Sharing (read-only): ${shared.map((s) => `${s.name} → ${s.path}`).join(', ')}`);
  }

  let config = loadConfig();
  if (config.serverUrl && config.serverUrl !== SERVER_URL) {
    // Token belongs to another server — pair again
    config = { deviceUuid: config.deviceUuid };
  }

  if (!config.deviceToken) {
    console.log('\nThis computer is not paired yet.');
    const result = await pairDevice(API_BASE, config.deviceUuid, (code, expiresIn) => {
      console.log('\n  ┌──────────────────────────────┐');
      console.log(`  │  Pairing code:   ${code}      │`);
      console.log('  └──────────────────────────────┘');
      console.log(`  Enter this code in the PCS app (Add device). Expires in ${Math.round(expiresIn / 60)} min.`);
      console.log('  Waiting for confirmation…');
    });
    config = { ...config, serverUrl: SERVER_URL, deviceId: result.deviceId, deviceToken: result.deviceToken };
    saveConfig(config);
    console.log(`\n✓ Paired as device ${result.deviceId}`);
  }

  const agent = new RelayAgent(RELAY_URL, config.deviceToken!, new FsHandler(shares));

  agent.on('connected', () => console.log('🔗 Connected to relay — drives are reachable online'));
  agent.on('disconnected', () => console.log('🔌 Relay connection lost — reconnecting…'));
  agent.on('error', (error: Error) => console.warn(`Relay error: ${error.message}`));
  agent.on('unauthorized', () => {
    console.error('✗ This device was removed from your account or its token is invalid.');
    saveConfig({ deviceUuid: config.deviceUuid });
    console.error('  Restart the agent to pair again.');
    process.exit(2);
  });

  agent.start();

  const shutdown = () => {
    console.log('\nShutting down…');
    agent.stop();
    setTimeout(() => process.exit(0), 200);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(`Fatal: ${(error as Error).message}`);
  process.exit(1);
});
