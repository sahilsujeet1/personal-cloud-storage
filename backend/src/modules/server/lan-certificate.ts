/**
 * An HTTPS certificate for this computer's addresses on the local network.
 *
 * A web app opened over https (e.g. through Cloudflare) may only call https
 * addresses, so the server also listens with https on the LAN (LAN_HTTPS_PORT,
 * default 3443). The certificate is self-signed: each browser asks once to
 * accept it (the app shows the link). It is kept in the server's data folder and
 * made again only when the computer's addresses change.
 */

import { promises as fsp } from 'fs';
import * as path from 'path';
import * as forge from 'node-forge';

export interface LanCertificate {
  key: string;
  cert: string;
}

const VALID_YEARS = 5;

function create(hosts: string[]): LanCertificate {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = forge.util.bytesToHex(forge.random.getBytesSync(16)).replace(/^[89a-f]/, '0');
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + VALID_YEARS * 365 * 24 * 3600 * 1000);
  const subject = [{ name: 'commonName', value: 'PCS server (local network)' }, { name: 'organizationName', value: 'PCS' }];
  cert.setSubject(subject);
  cert.setIssuer(subject);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
    { name: 'extKeyUsage', serverAuth: true },
    {
      name: 'subjectAltName',
      altNames: hosts.map((host) => (/^[\d.]+$/.test(host) || host.includes(':') ? { type: 7, ip: host } : { type: 2, value: host })),
    },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { key: forge.pki.privateKeyToPem(keys.privateKey), cert: forge.pki.certificateToPem(cert) };
}

/** Hosts (IPs and names) a stored certificate covers. */
function coveredHosts(pem: string): string[] {
  const altNames = (forge.pki.certificateFromPem(pem).getExtension('subjectAltName') as { altNames?: { ip?: string; value?: string }[] } | null)?.altNames || [];
  return altNames.map((n) => n.ip || n.value || '').filter(Boolean);
}

/** The stored certificate if it covers `hosts`, else a new one (saved for next time). */
export async function lanCertificate(dir: string, hosts: string[]): Promise<LanCertificate> {
  const wanted = [...new Set(['localhost', '127.0.0.1', ...hosts])];
  const keyFile = path.join(dir, 'lan-key.pem');
  const certFile = path.join(dir, 'lan-cert.pem');
  try {
    const [key, cert] = await Promise.all([fsp.readFile(keyFile, 'utf8'), fsp.readFile(certFile, 'utf8')]);
    const covered = coveredHosts(cert);
    if (wanted.every((h) => covered.includes(h))) return { key, cert };
  } catch {
    // none yet (or unreadable): make one
  }
  const made = create(wanted);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(keyFile, made.key, { mode: 0o600 });
  await fsp.writeFile(certFile, made.cert);
  return made;
}
