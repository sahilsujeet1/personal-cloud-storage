/**
 * PCS Agent — Main Entry Point
 *
 * Runs on the PC whose drives should be reachable online:
 * 1. First run: pairs with the user's account (shows a code to enter in the app)
 * 2. Connects out to the backend relay and serves file requests
 * 3. Watches for disks being attached/removed and tells the backend, so the app
 *    can offer to register a new disk
 *
 * Environment:
 *   PCS_SERVER_URL        backend base URL (default http://localhost:3001)
 *   PCS_SERVER_CA         the server's certificate (PEM) when using its local https address
 *                         (https://<LAN-IP>:3443) from another computer; on the server's own
 *                         computer ~/.pcs-server/lan-https/lan-cert.pem is used automatically
 *   SHARE_PATHS           comma-separated folders that are always shared (optional; more can be
 *                         shared from the app: computer → Manage shared folders)
 *   PCS_READ_ONLY         "true" to refuse every change (copy/move/rename/delete/new folder)
 *   PCS_AGENT_CONFIG      config file path (default ~/.pcs-agent/config.json)
 *   PCS_VOLUME_POLL_MS    how often to check for attached/removed disks (default 3000)
 *   PCS_THUMBNAILS        "off": no thumbnails for the app's tiles (it shows icons)
 *   PCS_PREVIEWS          "off": no viewer previews (originals are sent; iPhone HEIC then only shows in Safari)
 *   PCS_PREVIEW_PREGENERATE "off": make thumbnails only when asked for (not after listing a folder)
 *   PCS_PARENT_PID        set by the PCS server when it runs this agent for its own computer:
 *                         the agent exits when that server process is gone
 */

import 'dotenv/config';
import { loadConfig, saveConfig } from './agent-config';
import { pairDevice } from './pairing';
import { isCertificateError, postWithCa, serverTls } from './server-tls';
import { FsHandler } from './relay/fs-handler';
import { FileOps } from './relay/file-ops';
import { Uploads } from './relay/uploads';
import { Previews, previewOptionsFromEnv } from './relay/previews';
import { RelayAgent } from './relay/relay-agent';
import { ShareResolver } from './relay/shares';
import { VolumeMonitor } from './relay/volumes';
import { FolderSizes } from './relay/folder-sizes';
import { RELAY_PATH } from './relay/relay.protocol';

const SERVER_URL = (process.env.PCS_SERVER_URL || 'http://localhost:3001').replace(/\/+$/, '');
const API_BASE = `${SERVER_URL}/api`;
const RELAY_URL = SERVER_URL.replace(/^http/, 'ws') + RELAY_PATH;

/** https, or a server on this computer / the local network (http is fine there). */
function isSecureServer(url: string): boolean {
  return /^https:\/\//i.test(url) || /^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(url);
}

const seconds = (ms: number) =>`${Math.max(1, Math.round(ms / 1000))} s`;

// A long-running agent: log unexpected failures instead of stopping
process.on('unhandledRejection', (reason) => {
  console.warn(`Unexpected error (the agent keeps running): ${(reason as Error)?.message || reason}`);
});

async function main(): Promise<void> {
  console.log('\n========================================');
  console.log('  PCS Agent');
  console.log('========================================\n');
  console.log(`Server: ${SERVER_URL}`);
  if (!isSecureServer(SERVER_URL)) {
    // The device token and file contents would cross the internet unencrypted
    console.warn('⚠ The server address uses http. Use https (e.g. the Cloudflare address) unless the server is on this network.');
  }
  // The server's own (self-signed) certificate for its local https address
  const tls = serverTls(SERVER_URL);
  if (tls.source) console.log(`Trusting the PCS server's certificate: ${tls.source}`);
  let explained = false;
  const explainCertificate = (code: string) => {
    if (explained || !isCertificateError(code)) return;
    explained = true;
    const host = (() => {
      try {
        return new URL(SERVER_URL).hostname;
      } catch {
        return 'the server';
      }
    })();
    console.warn(
      `\n⚠ The server's https certificate isn't trusted (${code}). Its local https address uses its own certificate.\n` +
        `  Either use the local http address instead (PCS_SERVER_URL=http://${host}:3001),\n` +
        `  or copy the server's certificate (on the server: ~/.pcs-server/lan-https/lan-cert.pem) here and set PCS_SERVER_CA to its path.\n`
    );
  };

  let config = loadConfig();

  // Disks attached to this computer (a fake-disk file can be added in tests only)
  const volumes = new VolumeMonitor({
    pollMs: Number(process.env.PCS_VOLUME_POLL_MS) || 3_000,
    extraVolumesFile: process.env.NODE_ENV === 'test' ? process.env.PCS_TEST_VOLUMES_FILE : undefined,
  });
  await volumes.start();
  const disks = volumes.current();
  console.log(`Disks: ${disks.map((v) => v.label).join(', ') || 'none found'}`);

  // Disks and folders shared from the app are saved in the agent config file
  let shares: ShareResolver;
  const folderSizes = new FolderSizes({ isBoundary: (dir) => shares.isMountPoint(dir) });
  shares = new ShareResolver({
    volumes,
    folderSizes,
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
  const shared = (await shares.list()).filter((s) => s.status === 'available');
  if (shared.length === 0) {
    console.log('Nothing shared yet. In the PCS app: Add device → Storage on my computers (disks), or this computer → Manage (folders).');
  } else {
    console.log(`Sharing: ${shared.map((s) => `${s.name} → ${s.path}`).join(', ')}`);
  }
  if (config.serverUrl && config.serverUrl !== SERVER_URL) {
    // Token belongs to another server — pair again (keep the shared-folder choices)
    config = { deviceUuid: config.deviceUuid, shares: config.shares };
  }

  if (!config.deviceToken) {
    console.log('\nThis computer is not paired yet.');
    const result = await pairDevice(API_BASE, config.deviceUuid, showPairingCode, {
      onExpired: () => console.log('\nThe pairing code expired. Getting a new one…'),
      onRetry: (reason, delayMs) => {
        console.warn(`PCS server not available: ${reason}. Trying again in ${seconds(delayMs)}…`);
        explainCertificate(reason);
      },
      send: tls.ca ? postWithCa(tls.ca) : undefined,
    });
    config = { ...config, serverUrl: SERVER_URL, deviceId: result.deviceId, deviceToken: result.deviceToken };
    saveConfig(config);
    console.log(`\n✓ Paired as device ${result.deviceId}`);
  }

  function showPairingCode(code: string, expiresIn: number): void {
    console.log('\n  ┌──────────────────────────────┐');
    console.log(`  │  Pairing code:   ${code}      │`);
    console.log('  └──────────────────────────────┘');
    console.log(`  Enter this code in the PCS app (Add device). Expires in ${Math.round(expiresIn / 60)} min; a new one is shown then.`);
    console.log('  Waiting for confirmation…');
  }

  const previewOptions = previewOptionsFromEnv();
  const off = [!previewOptions.thumbnails && 'thumbnails', !previewOptions.viewer && 'viewer previews', !previewOptions.pregenerate && 'background thumbnails'].filter(Boolean);
  if (off.length) console.log(`Turned off: ${off.join(', ')}`);
  const readOnly = process.env.PCS_READ_ONLY === 'true';
  if (readOnly) console.log('Read-only mode: copy, move, rename, delete and new folder are turned off.');
  const previews = new Previews(shares, previewOptions);
  const agent = new RelayAgent(RELAY_URL, config.deviceToken!, new FsHandler(shares), new FileOps(shares, { readOnly }), new Uploads(shares, { readOnly }), previews, { ca: tls.ca });

  // Server down or unreachable: keep retrying (1 s doubling to 60 s), one line per try
  let online = false;
  let lastError = '';
  agent.on('connected', () => {
    online = true;
    lastError = '';
    console.log('🔗 Connected to relay — drives are reachable online');
  });
  agent.on('disconnected', () => {
    if (online) console.log('🔌 Relay connection lost');
    online = false;
  });
  agent.on('error', (error: Error) => {
    lastError = (error as NodeJS.ErrnoException).code || error.message;
  });
  agent.on('reconnecting', (delayMs: number) => {
    console.warn(`Can't reach the PCS server${lastError ? ` (${lastError})` : ''}. Trying again in ${seconds(delayMs)}…`);
    explainCertificate(lastError);
  });
  agent.on('unauthorized', () => {
    console.error('✗ This device was removed from your account or its token is invalid.');
    saveConfig({ deviceUuid: config.deviceUuid, shares: config.shares });
    console.error('  Restart the agent to pair again.');
    process.exit(2);
  });

  volumes.on('change', (list: typeof disks) => {
    console.log(`Disks changed: ${list.map((v) => v.label).join(', ') || 'none'}`);
    agent.notifyStorageChanged();
  });
  volumes.on('error', (error: Error) => console.warn(`Could not read disks: ${error.message}`));
  folderSizes.on('updated', () => agent.notifyStorageChanged()); // a folder's size is ready

  agent.start();

  const shutdown = () => {
    console.log('\nShutting down…');
    agent.stop();
    volumes.stop();
    void previews.close();
    setTimeout(() => process.exit(0), 200);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Run by the PCS server for its own computer: don't outlive it (Windows doesn't stop children)
  const parentPid = Number(process.env.PCS_PARENT_PID);
  if (parentPid > 0) {
    setInterval(() => {
      try {
        process.kill(parentPid, 0);
      } catch {
        shutdown();
      }
    }, 3_000).unref();
  }
}

main().catch((error) => {
  console.error(`Fatal: ${(error as Error).message}`);
  process.exit(1);
});
