/**
 * The agent trusts the PCS server's own (self-signed) certificate for its local
 * https address - checked properly - and explains certificate errors.
 */

import * as fs from 'fs';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';
import * as forge from 'node-forge';
import { isCertificateError, postWithCa, serverTls } from '../src/server-tls';

function selfSigned(hosts: string[]): { key: string; cert: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  const subject = [{ name: 'commonName', value: 'PCS test' }];
  cert.setSubject(subject);
  cert.setIssuer(subject);
  cert.setExtensions([{ name: 'subjectAltName', altNames: hosts.map((ip) => ({ type: 7, ip })) }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { key: forge.pki.privateKeyToPem(keys.privateKey), cert: forge.pki.certificateToPem(cert) };
}

describe('serverTls', () => {
  let home: string;
  beforeAll(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-home-'));
    fs.mkdirSync(path.join(home, '.pcs-server', 'lan-https'), { recursive: true });
    fs.writeFileSync(path.join(home, '.pcs-server', 'lan-https', 'lan-cert.pem'), 'OWN-CERT');
    fs.writeFileSync(path.join(home, 'copied.pem'), 'COPIED-CERT');
  });
  afterAll(() => fs.rmSync(home, { recursive: true, force: true }));

  it("uses the server's own certificate for its local https address on the same computer", () => {
    expect(serverTls('https://192.168.2.184:3443', {}, home)).toEqual({ ca: 'OWN-CERT', source: path.join(home, '.pcs-server', 'lan-https', 'lan-cert.pem') });
  });

  it('needs nothing for http or internet addresses', () => {
    expect(serverTls('http://192.168.2.184:3001', {}, home)).toEqual({});
    expect(serverTls('https://pcs.example.com', {}, home)).toEqual({});
  });

  it('uses PCS_SERVER_CA when set (another computer), and says when it is unreadable', () => {
    expect(serverTls('https://192.168.2.184:3443', { PCS_SERVER_CA: path.join(home, 'copied.pem') }, home).ca).toBe('COPIED-CERT');
    expect(() => serverTls('https://192.168.2.184:3443', { PCS_SERVER_CA: path.join(home, 'missing.pem') }, home)).toThrow('PCS_SERVER_CA');
  });
});

describe('postWithCa', () => {
  it('talks to a server with that certificate (and only that one), checking the address', async () => {
    const own = selfSigned(['127.0.0.1']);
    const server = https.createServer({ key: own.key, cert: own.cert }, (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, method: req.method }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const url = `https://127.0.0.1:${(server.address() as any).port}/api/v1/devices/register-init`;
    try {
      await expect(postWithCa(own.cert)(url, { a: 1 })).resolves.toEqual({ status: 200, data: { ok: true, method: 'POST' } });
      const other = selfSigned(['127.0.0.1']);
      await expect(postWithCa(other.cert)(url, {})).rejects.toMatchObject({ code: expect.stringMatching(/SELF_SIGNED|UNABLE_TO_VERIFY|CERT/) });
      const wrongAddress = url.replace('127.0.0.1', 'localhost'); // not in the certificate
      await expect(postWithCa(own.cert)(wrongAddress, {})).rejects.toMatchObject({ code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
    } finally {
      server.close();
    }
  }, 60_000);
});

it('recognises certificate errors', () => {
  expect(isCertificateError('server unreachable (DEPTH_ZERO_SELF_SIGNED_CERT)')).toBe(true);
  expect(isCertificateError('ERR_TLS_CERT_ALTNAME_INVALID')).toBe(true);
  expect(isCertificateError('ECONNREFUSED')).toBe(false);
  expect(isCertificateError(undefined)).toBe(false);
});
