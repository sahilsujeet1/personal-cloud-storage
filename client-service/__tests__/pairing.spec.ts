/**
 * Pairing keeps going when the server is unreachable or busy (exponential
 * backoff) and shows a new code when the old one expires.
 */

import { Backoff } from '../src/backoff';
import { pairDevice } from '../src/pairing';

type Reply = { status: number; body?: unknown } | 'unreachable';

const API = 'http://server/api';
const ok = (body: unknown): Reply => ({ status: 200, body });
const code = (n: number, expiresIn = 300) => ok({ registrationCode: `CODE${n}`, registrationToken: `token-${n}`, expiresIn });
const pending = ok({ status: 'pending' });
const confirmed = ok({ status: 'confirmed', deviceId: 'dev-1', deviceToken: 'device-token' });

/** fetch answering from a script, recording the requested paths. */
function scriptFetch(replies: Reply[]) {
  const calls: string[] = [];
  global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(`${String(url).replace(API, '')} ${init?.body ?? ''}`);
    const reply = replies.shift();
    if (!reply) throw new Error('no more scripted replies');
    if (reply === 'unreachable') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    return { status: reply.status, json: async () => reply.body ?? {} } as Response;
  }) as typeof fetch;
  return calls;
}

function harness() {
  let clock = 0;
  const waits: number[] = [];
  const retries: [string, number][] = [];
  const shown: string[] = [];
  let expired = 0;
  const options = {
    pollMs: 3_000,
    backoff: new Backoff(1_000, 60_000, () => 0),
    sleep: async (ms: number) => {
      waits.push(ms);
      clock += ms;
    },
    now: () => clock,
    onRetry: (reason: string, delayMs: number) => retries.push([reason, delayMs]),
    onExpired: () => expired++,
    deviceName: 'Office PC',
  };
  const run = () => pairDevice(API, 'uuid-1', (c) => shown.push(c), options);
  return { run, waits, retries, shown, expired: () => expired };
}

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

describe('Backoff', () => {
  it('doubles from 1 s up to 60 s, with up to 30% jitter, and resets', () => {
    const backoff = new Backoff(1_000, 60_000, () => 0);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(() => backoff.next())).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]);
    backoff.reset();
    expect(backoff.next()).toBe(1000);
    expect(new Backoff(1_000, 60_000, () => 1).next()).toBe(1300);
  });
});

describe('pairDevice', () => {
  it('waits for an unreachable server, retrying with growing delays', async () => {
    const calls = scriptFetch(['unreachable', 'unreachable', 'unreachable', code(1), confirmed]);
    const h = harness();

    await expect(h.run()).resolves.toEqual({ deviceId: 'dev-1', deviceToken: 'device-token' });
    expect(h.retries).toEqual([
      ['server unreachable (ECONNREFUSED)', 1000],
      ['server unreachable (ECONNREFUSED)', 2000],
      ['server unreachable (ECONNREFUSED)', 4000],
    ]);
    expect(h.shown).toEqual(['CODE1']);
    expect(calls.filter((c) => c.startsWith('/v1/devices/register-init'))).toHaveLength(4);
  });

  it('keeps polling through a server outage while the code is shown', async () => {
    scriptFetch([code(1), pending, 'unreachable', { status: 503 }, { status: 429 }, confirmed]);
    const h = harness();
    await expect(h.run()).resolves.toMatchObject({ deviceId: 'dev-1' });
    expect(h.retries.map(([reason]) => reason)).toEqual(['server unreachable (ECONNREFUSED)', 'server error (HTTP 503)', 'too many requests']);
    expect(h.shown).toEqual(['CODE1']);
  });

  it('shows a new code when the old one expires', async () => {
    // Code 1 lasts 10 s (polls at 3, 6, 9 s; expired at 12 s), code 2 is entered
    const calls = scriptFetch([code(1, 10), pending, pending, pending, code(2), confirmed]);
    const h = harness();
    await expect(h.run()).resolves.toMatchObject({ deviceToken: 'device-token' });
    expect(h.shown).toEqual(['CODE1', 'CODE2']);
    expect(h.expired()).toBe(1);
    expect(calls.at(-1)).toContain('token-2');
  });

  it('gets a new code when the server says the old one is gone', async () => {
    scriptFetch([code(1), { status: 410 }, code(2), confirmed]);
    const h = harness();
    await h.run();
    expect(h.shown).toEqual(['CODE1', 'CODE2']);
  });

  it('stops on an answer that retrying cannot fix', async () => {
    scriptFetch([{ status: 409, body: { error: 'Device already registered' } }]);
    await expect(harness().run()).rejects.toThrow('Pairing failed (HTTP 409): Device already registered');
  });
});
