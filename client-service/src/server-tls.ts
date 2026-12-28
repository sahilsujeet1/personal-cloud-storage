/**
 * Trusting the PCS server's own certificate on the local network.
 *
 * The server's local https address (port 3443) uses a self-signed certificate,
 * which Node rejects ("DEPTH_ZERO_SELF_SIGNED_CERT"). The agent trusts it - and
 * still checks it properly, address included - when it has that certificate:
 *   PCS_SERVER_CA   path to the server's certificate (PEM), or
 *   on the server's own computer: ~/.pcs-server/lan-https/lan-cert.pem
 *   (only for https addresses on this computer or the local network).
 * Internet addresses (e.g. Cloudflare) use normal certificates and need nothing.
 */

import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';

export interface ServerTls {
  ca?: string;
  source?: string; // where the trusted certificate came from (for the log)
}

const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i;

export function serverTls(serverUrl: string, env = process.env, home = os.homedir()): ServerTls {
  let url: URL;
  try {
    url = new URL(serverUrl);
  } catch {
    return {};
  }
  if (url.protocol !== 'https:') return {};
  const read = (file: string) => {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      return undefined;
    }
  };
  if (env.PCS_SERVER_CA) {
    const ca = read(env.PCS_SERVER_CA);
    if (!ca) throw new Error(`PCS_SERVER_CA: can't read ${env.PCS_SERVER_CA}`);
    return { ca, source: env.PCS_SERVER_CA };
  }
  if (LOCAL_HOST.test(url.hostname)) {
    const ownFile = path.join(home, '.pcs-server', 'lan-https', 'lan-cert.pem');
    const ca = read(ownFile);
    if (ca) return { ca, source: ownFile };
  }
  return {};
}

/** Node's names for "the certificate isn't trusted / doesn't match". */
export function isCertificateError(code: string | undefined): boolean {
  return !!code && /SELF_SIGNED|UNABLE_TO_VERIFY|CERT_|ERR_TLS_CERT_ALTNAME_INVALID|UNABLE_TO_GET_ISSUER/i.test(code);
}

export type JsonPost = <T>(url: string, body: unknown) => Promise<{ status: number; data: T }>;

/** POST JSON trusting `ca` (fetch can't take a custom certificate). Network errors carry Node's `code`. */
export function postWithCa(ca: string): JsonPost {
  const agent = new https.Agent({ ca, keepAlive: true });
  return <T>(url: string, body: unknown) =>
    new Promise<{ status: number; data: T }>((resolve, reject) => {
      const payload = Buffer.from(JSON.stringify(body));
      const request = (url.startsWith('https:') ? https : http).request(
        url,
        { method: 'POST', agent: url.startsWith('https:') ? agent : undefined, headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length } },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => (text += chunk));
          res.on('end', () => {
            let data = {} as T;
            try {
              data = JSON.parse(text || '{}');
            } catch {
              // not JSON
            }
            resolve({ status: res.statusCode || 0, data });
          });
        }
      );
      request.on('error', reject);
      request.setTimeout(30_000, () => request.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
      request.end(payload);
    });
}
