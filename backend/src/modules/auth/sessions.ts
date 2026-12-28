/**
 * Sign-in sessions: is the session a token belongs to still active?
 *
 * Tokens carry the session id ("sid"). The guards ask here on every request;
 * answers are cached briefly, and a revoked session is forgotten at once, so
 * signing out ends its tokens immediately (on this server instance).
 * Until AuthService registers the database lookup (and in unit tests without a
 * database) every session counts as active.
 */

type Lookup = (sid: string) => Promise<{ revokedAt: Date | null; expiresAt: Date } | null>;

const CACHE_MS = 30_000;
let lookup: Lookup | null = null;
const cache = new Map<string, { active: boolean; until: number; expiresAt: number }>();

export function setSessionLookup(fn: Lookup | null): void {
  lookup = fn;
  cache.clear();
}

export async function isSessionActive(sid: string): Promise<boolean> {
  if (!lookup) return true;
  const now = Date.now();
  const hit = cache.get(sid);
  if (hit && hit.until > now) return hit.active && hit.expiresAt > now;
  const row = await lookup(sid);
  const expiresAt = row ? new Date(row.expiresAt).getTime() : 0;
  const active = !!row && !row.revokedAt && expiresAt > now;
  cache.set(sid, { active, until: now + CACHE_MS, expiresAt });
  if (cache.size > 10_000) cache.delete(cache.keys().next().value as string);
  return active;
}

/** After revoking a session: stop accepting its tokens now. */
export function forgetSession(sid: string): void {
  cache.set(sid, { active: false, until: Date.now() + CACHE_MS, expiresAt: 0 });
}
