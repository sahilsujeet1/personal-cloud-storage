/**
 * HostAgentService: which account gets the server's own disks, and when the
 * server's computer is added as a device (the agent process itself is stubbed).
 */

import { HostAgentService } from '../../src/modules/devices/host-agent.service';

const OWNER = 'owner-1';
const OTHER = 'other-2';

describe('HostAgentService', () => {
  const env = { ...process.env };
  let hostRow: { id: string; user_id: string; device_name: string; deleted_at: Date | null } | null;
  let users: { id: string; email: string }[];
  let db: { query: jest.Mock; queryOne: jest.Mock };
  let service: HostAgentService;
  let start: jest.SpyInstance;

  beforeEach(() => {
    process.env = { ...env, HOST_STORAGE: 'on', NODE_ENV: 'development' };
    delete process.env.HOST_STORAGE_OWNER;
    hostRow = null;
    users = [
      { id: OWNER, email: 'me@example.com' },
      { id: OTHER, email: 'friend@example.com' },
    ];
    db = {
      query: jest.fn(),
      queryOne: jest.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('FROM users WHERE LOWER(email)')) return users.find((u) => u.email === params[0]) ?? null;
        if (sql.includes('FROM users ORDER BY created_at')) return users[0] ?? null;
        if (sql.includes('FROM devices WHERE user_id = $1 AND is_host')) return hostRow && hostRow.user_id === params[0] ? hostRow : null;
        if (sql.startsWith('INSERT INTO devices')) {
          hostRow = { id: 'host-dev', user_id: params[0] as string, device_name: params[1] as string, deleted_at: null };
          return hostRow;
        }
        return null;
      }),
    };
    service = new HostAgentService(db as any, { isOnline: () => false } as any);
    start = jest.spyOn(service as any, 'start').mockImplementation(() => {});
  });

  afterAll(() => {
    process.env = env;
  });

  it('gives the first account the server’s computer outside production, and starts its agent', async () => {
    const host = await service.ensureForUser(OWNER);
    expect(host).toMatchObject({ id: 'host-dev', name: expect.stringContaining('(this server)') });
    expect(start).toHaveBeenCalledWith('host-dev');
    expect(service.isHostDevice('host-dev')).toBe(true);
    // Created once
    await service.ensureForUser(OWNER);
    expect(db.queryOne.mock.calls.filter(([sql]) => String(sql).startsWith('INSERT')).length).toBe(1);
  });

  it('never gives it to other accounts', async () => {
    await expect(service.ensureForUser(OTHER)).resolves.toBeNull();
    expect(start).not.toHaveBeenCalled();
  });

  it('uses HOST_STORAGE_OWNER when set', async () => {
    process.env.HOST_STORAGE_OWNER = 'Friend@Example.com';
    await expect(service.ensureForUser(OWNER)).resolves.toBeNull();
    await expect(service.ensureForUser(OTHER)).resolves.toMatchObject({ id: 'host-dev' });
  });

  it('is off in production unless an owner is configured', async () => {
    process.env.NODE_ENV = 'production';
    await expect(service.ensureForUser(OWNER)).resolves.toBeNull();
    process.env.HOST_STORAGE_OWNER = 'me@example.com';
    await expect(service.ensureForUser(OWNER)).resolves.toMatchObject({ id: 'host-dev' });
  });

  it('respects the owner removing it', async () => {
    hostRow = { id: 'host-dev', user_id: OWNER, device_name: 'PC (this server)', deleted_at: new Date() };
    await expect(service.ensureForUser(OWNER)).resolves.toBeNull();
    expect(start).not.toHaveBeenCalled();
  });

  it('offers a removed server computer again, and adds it back as a new device', async () => {
    hostRow = { id: 'old-host', user_id: OWNER, device_name: 'PC (this server)', deleted_at: new Date() };
    await expect(service.removedFor(OWNER)).resolves.toEqual({ name: expect.stringContaining('(this server)') });
    await expect(service.removedFor(OTHER)).resolves.toBeNull();

    const restored = await service.restore(OWNER);
    expect(restored.id).toBe('host-dev'); // a fresh device, not the removed one
    expect(start).toHaveBeenCalledWith('host-dev');
    expect(service.isHostDevice('host-dev')).toBe(true);
    await expect(service.removedFor(OWNER)).resolves.toBeNull();
  });

  it('only lets the owner add it back, and not when turned off', async () => {
    await expect(service.restore(OTHER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    process.env.HOST_STORAGE = 'off';
    await expect(service.restore(OWNER)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('can be turned off', async () => {
    process.env.HOST_STORAGE = 'off';
    await expect(service.ensureForUser(OWNER)).resolves.toBeNull();
    expect(db.queryOne).not.toHaveBeenCalled();
  });

  it('starts at boot for an existing owner', async () => {
    await service.onApplicationBootstrap();
    expect(start).toHaveBeenCalledWith('host-dev');
  });
});
