/**
 * Remembers a share link opened while signed out, so the app can return to it
 * right after signing in (the navigator switches to the signed-in screens then).
 */

let pendingToken: string | null = null;

export function setPendingShare(token: string | null): void {
  pendingToken = token;
}

export function takePendingShare(): string | null {
  const token = pendingToken;
  pendingToken = null;
  return token;
}
