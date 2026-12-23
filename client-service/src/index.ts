/**
 * PCS Agent — Main Entry Point
 *
 * Runs on the PC whose drives should be reachable online:
 * 1. First run: pairs with the user's account (shows a code to enter in the app)
 * 2. Connects out to the backend relay and serves read-only file requests
 *
 * Environment:
 *   PCS_SERVER_URL        backend base URL (default http://localhost:3001)
 *   SHARE_PATHS           comma-separated folders that are always shared (optional; more can be
 *                         shared from the app: computer → Manage shared folders)
 *   PCS_READ_ONLY         "true" to refuse every change (copy/move/rename/delete/new folder)
 *   PCS_AGENT_CONFIG      config file path (default ~/.pcs-agent/config.json)
 */

import 'dotenv/config';
import { loadConfig, saveConfig } from './agent-config';
import { pairDevice } from './pairing';
import { FsHandler } from './relay/fs-handler';
import { FileOps } from './relay/file-ops';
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

  let config = loadConfig();

  // Folders shared from the app are saved in the agent config file
  const shares = new ShareResolver({
    sharePaths: (process.env.SHARE_PATHS || '').split(','),
    store: {
      load: () => loadConfig().shares || [],
      save: (list) => {
        config = { ...loadConfig(), shares: list };
        saveConfig(config);
        console.log(`Shared folders updated: ${list.map((s) => s.name).join(', ') || 'none'}`);
      },
    },
  });
  const shared = await shares.list();
  if (shared.length === 0) {
    console.log('No folders shared yet. Open the PCS app → this computer → Manage shared folders.');
  } else {
    console.log(`Sharing: ${shared.map((s) => `${s.name} → ${s.path}`).join(', ')}`);
  }
  if (config.serverUrl && config.serverUrl !== SERVER_URL) {
    // Token belongs to another server — pair again (keep the shared-folder choices)
    config = { deviceUuid: config.deviceUuid, shares: config.shares };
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

  const readOnly = process.env.PCS_READ_ONLY === 'true';
  if (readOnly) console.log('Read-only mode: copy, move, rename, delete and new folder are turned off.');
  const agent = new RelayAgent(RELAY_URL, config.deviceToken!, new FsHandler(shares), new FileOps(shares, { readOnly }));

  agent.on('connected', () => console.log('🔗 Connected to relay — drives are reachable online'));
  agent.on('disconnected', () => console.log('🔌 Relay connection lost — reconnecting…'));
  agent.on('error', (error: Error) => console.warn(`Relay error: ${error.message}`));
  agent.on('unauthorized', () => {
    console.error('✗ This device was removed from your account or its token is invalid.');
    saveConfig({ deviceUuid: config.deviceUuid, shares: config.shares });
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
