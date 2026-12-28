/**
 * The addresses at which phones on the same network can reach this server
 * directly (faster than going through an internet tunnel such as Cloudflare).
 *
 * `LAN_URLS` (comma-separated, e.g. "http://192.168.1.20:3001") replaces the
 * detected list. Otherwise: private IPv4 addresses of this computer's network
 * adapters, physical adapters first (Wi-Fi/Ethernet before virtual ones from
 * Hyper-V, WSL, Docker, VirtualBox, VMware, VPNs).
 */

import { createHash } from 'crypto';
import type { NetworkInterfaceInfo } from 'os';

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

const VIRTUAL = /vethernet|virtualbox|vmware|vbox|wsl|docker|hyper-v|loopback|tailscale|zerotier|hamachi|vpn|tap|tun|utun|br-|virbr|bridge/i;

function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** This computer's private IPv4 addresses, physical adapters first. */
export function lanAddresses(interfaces: Interfaces): string[] {
  const found: { address: string; virtual: boolean }[] = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const info of addresses || []) {
      const ipv4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!ipv4 || info.internal || !isPrivateIPv4(info.address)) continue;
      found.push({ address: info.address, virtual: VIRTUAL.test(name) });
    }
  }
  const unique = [...new Map(found.map((f) => [f.address, f])).values()];
  return [...unique.filter((f) => !f.virtual), ...unique.filter((f) => f.virtual)].map((f) => f.address);
}

/**
 * API base URLs (ending in /api) to try on the local network, best first: http
 * (phone apps), then https on `httpsPort` (web apps opened over https can only use those).
 */
export function lanApiUrls(interfaces: Interfaces, port: number | string, override = process.env.LAN_URLS, httpsPort?: number | string | null): string[] {
  if (override?.trim()) {
    return override
      .split(',')
      .map((url) => url.trim().replace(/\/+$/, ''))
      .filter(Boolean)
      .map((url) => (/\/api$/i.test(url) ? url : `${url}/api`));
  }
  const addresses = lanAddresses(interfaces);
  return [
    ...addresses.map((address) => `http://${address}:${port}/api`),
    ...(httpsPort ? addresses.map((address) => `https://${address}:${httpsPort}/api`) : []),
  ];
}

/**
 * Identifies this server the same way at every address (LAN or tunnel), so the
 * app only switches to an address that really is the same server. Derived from
 * the JWT secret, which it doesn't reveal.
 */
export function serverId(secret = process.env.JWT_SECRET || ''): string {
  return createHash('sha256').update(`pcs-server-id:${secret}`).digest('hex').slice(0, 16);
}

/** The https port on the local network, once that listener is running (see main.ts). */
let activeHttpsPort: number | null = null;
let activeCertificate: string | null = null;
export function setLanHttpsPort(port: number | null, certificate: string | null = null): void {
  activeHttpsPort = port;
  activeCertificate = port ? certificate : null;
}
/** The local https certificate (PEM) in use, for devices that want to trust it. */
export function lanCertificatePem(): string | null {
  return activeCertificate;
}
export function lanHttpsPort(): number | null {
  return activeHttpsPort;
}
