/**
 * Host Agent Service — the computer running the PCS server shares its own disks.
 *
 * Disks can only be reached through software running on the computer they are
 * attached to. For the server's own computer no setup is needed: the server
 * creates a device ("<hostname> (this server)") for one account and runs the
 * regular PCS agent for it as a supervised child process, already paired. Its
 * disks then appear in Add device → Storage like any other computer's.
 *
 * Who may use it (the server's disks are powerful, so exactly one account):
 * - HOST_STORAGE_OWNER=<email>, or
 * - outside production, the first account created on this server.
 * HOST_STORAGE=off turns it off. Deleting the device turns it off for that account
 * until they add it back from Add device (restore() creates a fresh device, so
 * disks registered before — and whose passwords were removed with the device —
 * are not exposed again).
 *
 * Test only: HOST_STORAGE_TEST_VOLUMES=<file> gives the host agent fake disks.
 */

import { ChildProcess, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { signToken } from '../auth/tokens';
import { RelayRegistry } from '../relay/relay.registry';
import { ForbiddenError } from './device.types';
import { StorageValidationError } from './storage.types';

const DEVICE_TOKEN_SECONDS = 365 * 24 * 60 * 60;
const MIN_RESTART_MS = 2_000;
const MAX_RESTART_MS = 60_000;
const EXIT_UNAUTHORIZED = 2; // the agent's exit code when its device was removed

export interface HostDevice {
  id: string;
  name: string;
}

interface HostRow {
  id: string;
  user_id: string;
  device_name: string;
  deleted_at: Date | null;
}

const PLATFORM_TYPE: Record<string, 'WINDOWS' | 'MACOS' | 'LINUX'> = { win32: 'WINDOWS', darwin: 'MACOS' };

/** The monorepo's client-service folder, found by walking up from this file. */
function findClientService(): string | null {
  let dir = __dirname;
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, 'client-service');
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

@Injectable()
export class HostAgentService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('HostAgent');
  private child?: ChildProcess;
  private deviceId?: string;
  private stopping = false;
  private restartMs = MIN_RESTART_MS;
  private restartTimer?: NodeJS.Timeout;
  private ensuring = new Map<string, Promise<HostDevice | null>>(); // per account

  constructor(
    private readonly db: DatabaseService,
    private readonly relay: RelayRegistry
  ) {}

  get enabled(): boolean {
    if (process.env.HOST_STORAGE === 'off') return false;
    // Unit tests never start real processes unless asked to
    if (process.env.JEST_WORKER_ID && process.env.HOST_STORAGE !== 'on') return false;
    return true;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.enabled) return;
    try {
      const owner = await this.ownerId();
      if (owner) await this.ensureForUser(owner);
    } catch (error) {
      this.logger.warn(`Server storage not started: ${(error as Error).message}`);
    }
  }

  onModuleDestroy(): void {
    this.stopping = true;
    clearTimeout(this.restartTimer);
    this.child?.kill();
  }

  /** Whether this device is the server's own computer. */
  isHostDevice(deviceId: string): boolean {
    return this.deviceId === deviceId;
  }

  /**
   * For the owner account: makes sure the server's computer is one of their
   * devices and its agent runs. Returns it, or null for other accounts.
   */
  async ensureForUser(userId: string): Promise<HostDevice | null> {
    if (!this.enabled) return null;
    let pending = this.ensuring.get(userId);
    if (!pending) {
      pending = this.ensure(userId).finally(() => this.ensuring.delete(userId));
      this.ensuring.set(userId, pending);
    }
    return pending;
  }

  private async ensure(userId: string): Promise<HostDevice | null> {
    if ((await this.ownerId()) !== userId) return null;

    let row = await this.latestRow(userId);
    if (row?.deleted_at) return null; // the owner removed it: respect that (Add device offers it again)
    if (!row) {
      row = await this.createRow(userId);
      this.logger.log(`This server's disks are now available to the account that owns it (device ${row.id})`);
    }

    this.deviceId = row!.id;
    if (!this.child && !this.restartTimer) this.start(row!.id);
    return { id: row!.id, name: row!.device_name };
  }

  /** For the owner after they removed the server's computer: what can be added back. */
  async removedFor(userId: string): Promise<{ name: string } | null> {
    if (!this.enabled || (await this.ownerId()) !== userId) return null;
    const row = await this.latestRow(userId);
    return row?.deleted_at ? { name: this.hostName() } : null;
  }

  /** Adds the server's computer back for its owner (as a new device). */
  async restore(userId: string): Promise<HostDevice> {
    if (!this.enabled) throw new StorageValidationError('Sharing this server’s disks is turned off (HOST_STORAGE=off)');
    if ((await this.ownerId()) !== userId) throw new ForbiddenError('Only the account that owns this server can add its computer');
    const latest = await this.latestRow(userId);
    if (latest && !latest.deleted_at) return (await this.ensure(userId))!;

    const row = await this.createRow(userId);
    this.deviceId = row.id;
    clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
    this.restartMs = MIN_RESTART_MS;
    this.child?.kill(); // an agent still running for the removed device
    this.start(row.id);
    this.logger.log(`This server's computer was added back (device ${row.id})`);
    return { id: row.id, name: row.device_name };
  }

  private latestRow(userId: string): Promise<HostRow | null> {
    return this.db.queryOne<HostRow>(
      'SELECT id, user_id, device_name, deleted_at FROM devices WHERE user_id = $1 AND is_host ORDER BY created_at DESC LIMIT 1',
      [userId]
    );
  }

  private hostName(): string {
    return `${os.hostname()} (this server)`.slice(0, 255);
  }

  private async createRow(userId: string): Promise<HostRow> {
    const row = await this.db.queryOne<HostRow>(
      `INSERT INTO devices (user_id, device_name, device_type, device_uuid, is_registered, is_active, is_host)
       VALUES ($1, $2, $3, $4, TRUE, FALSE, TRUE) RETURNING id, user_id, device_name, deleted_at`,
      [userId, this.hostName(), PLATFORM_TYPE[process.platform] || 'LINUX', `host-${randomUUID()}`]
    );
    return row!;
  }

  /** HOST_STORAGE_OWNER, or (outside production) the first account on this server. */
  private async ownerId(): Promise<string | null> {
    const email = process.env.HOST_STORAGE_OWNER?.trim().toLowerCase();
    if (email) {
      const user = await this.db.queryOne<{ id: string }>('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
      return user?.id ?? null;
    }
    if (process.env.NODE_ENV === 'production') return null;
    const first = await this.db.queryOne<{ id: string }>('SELECT id FROM users ORDER BY created_at ASC, id ASC LIMIT 1');
    return first?.id ?? null;
  }

  private start(deviceId: string): void {
    const clientDir = findClientService();
    if (!clientDir) {
      this.logger.warn('Server storage unavailable: the client-service folder (PCS agent) was not found next to the backend');
      return;
    }

    const serverUrl = `http://127.0.0.1:${process.env.PORT || 3001}`;
    const configFile = path.join(os.homedir(), '.pcs-agent', `host-${deviceId}.json`);
    let shares: unknown[] = [];
    let deviceUuid = randomUUID();
    try {
      const existing = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (Array.isArray(existing.shares)) shares = existing.shares; // keep disks registered earlier
      if (typeof existing.deviceUuid === 'string') deviceUuid = existing.deviceUuid;
    } catch {
      // first start
    }
    fs.mkdirSync(path.dirname(configFile), { recursive: true, mode: 0o700 });
    const deviceToken = signToken({ sub: deviceId, type: 'device' }, DEVICE_TOKEN_SECONDS);
    fs.writeFileSync(configFile, JSON.stringify({ deviceUuid, serverUrl, deviceId, deviceToken, shares }, null, 2), { mode: 0o600 });

    const built = path.join(clientDir, 'dist', 'index.js');
    let args: string[];
    if (fs.existsSync(built)) {
      args = [built];
    } else {
      let tsNode: string;
      try {
        tsNode = require.resolve('ts-node/dist/bin.js', { paths: [clientDir] });
      } catch {
        this.logger.warn('Server storage unavailable: build client-service (npm run build) or install ts-node');
        return;
      }
      args = [tsNode, '--transpile-only', path.join(clientDir, 'src', 'index.ts')];
    }

    const testVolumes = process.env.HOST_STORAGE_TEST_VOLUMES;
    const child = spawn(process.execPath, args, {
      cwd: clientDir,
      env: {
        ...process.env,
        PCS_SERVER_URL: serverUrl,
        PCS_AGENT_CONFIG: configFile,
        SHARE_PATHS: '', // not the user's own agent settings (client-service/.env)
        PCS_PARENT_PID: String(process.pid), // the agent exits if this server goes away
        ...(testVolumes ? { NODE_ENV: 'test', PCS_TEST_VOLUMES_FILE: testVolumes } : {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    const killChild = () => child.kill();
    process.once('exit', killChild);
    child.once('exit', () => process.off('exit', killChild));
    const log = (data: Buffer) =>
      data
        .toString()
        .split(/\r?\n/)
        .filter((line) => line.trim() && !line.startsWith('==='))
        .forEach((line) => this.logger.log(line.trim()));
    child.stdout?.on('data', log);
    child.stderr?.on('data', log);
    child.on('error', (error) => this.logger.warn(`Could not start the server's agent: ${error.message}`));
    child.on('exit', (code) => {
      if (this.child === child) this.child = undefined;
      if (this.stopping || this.deviceId !== deviceId) return; // shutting down, or replaced (restore)
      if (code === EXIT_UNAUTHORIZED) {
        this.logger.log('Server storage turned off (its device was removed)');
        this.deviceId = undefined;
        return;
      }
      // Crashed: start again, waiting longer each time
      this.logger.warn(`The server's agent stopped (code ${code}); restarting in ${Math.round(this.restartMs / 1000)}s`);
      this.restartTimer = setTimeout(() => {
        this.restartTimer = undefined;
        if (!this.relay.isOnline(deviceId)) this.start(deviceId);
      }, this.restartMs);
      this.restartTimer.unref?.();
      this.restartMs = Math.min(this.restartMs * 2, MAX_RESTART_MS);
    });
  }
}
