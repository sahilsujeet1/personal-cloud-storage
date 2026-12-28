/**
 * The local-network https certificate: covers this computer's addresses, is kept,
 * and is made again when the addresses change.
 */

import * as fs from 'fs';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';
import * as forge from 'node-forge';
import { lanCertificate } from '../../src/modules/server/lan-certificate';

const hostsOf = (pem: string) =>
  ((forge.pki.certificateFromPem(pem).getExtension('subjectAltName') as any).altNames as { ip?: string; value?: string }[]).map((n) => n.ip || n.value);

describe('lanCertificate', () => {
  let dir: string;
  beforeAll(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-cert-'))));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('covers localhost and the LAN addresses, and serves https', async () => {
    const { key, cert } = await lanCertificate(dir, ['192.168.1.20']);
    expect(hostsOf(cert)).toEqual(expect.arrayContaining(['localhost', '127.0.0.1', '192.168.1.20']));
    const server = https.createServer({ key, cert }, (_req, res) => res.end('ok'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;
    const body = await new Promise<string>((resolve, reject) =>
      https.get({ host: '127.0.0.1', port, path: '/', ca: cert }, (res) => {
        let data = '';
        res.on('data', (c) => (data += c)).on('end', () => resolve(data));
      }).on('error', reject)
    );
    server.close();
    expect(body).toBe('ok');
  }, 60_000);

  it('keeps the certificate, and makes a new one when an address is new', async () => {
    const first = await lanCertificate(dir, ['192.168.1.20']);
    expect((await lanCertificate(dir, ['192.168.1.20'])).cert).toBe(first.cert);
    const changed = await lanCertificate(dir, ['192.168.1.20', '10.0.0.7']);
    expect(changed.cert).not.toBe(first.cert);
    expect(hostsOf(changed.cert)).toContain('10.0.0.7');
  }, 60_000);
});
