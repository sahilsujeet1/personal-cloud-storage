import { lanApiUrls, serverId } from '../../src/modules/server/lan-addresses';

const iface = (address: string, internal = false) => ({
  address,
  family: 'IPv4' as const,
  internal,
  netmask: '255.255.255.0',
  mac: '00:00:00:00:00:00',
  cidr: `${address}/24`,
});

describe('lanApiUrls', () => {
  it('lists private IPv4 addresses, physical adapters before virtual ones', () => {
    const urls = lanApiUrls(
      {
        'vEthernet (WSL)': [iface('172.24.160.1')],
        'Wi-Fi': [iface('192.168.1.20'), { ...iface('fe80::1'), family: 'IPv6' as const, scopeid: 0 }],
        Loopback: [iface('127.0.0.1', true)],
        Ethernet: [iface('10.0.0.5')],
        'Public adapter': [iface('8.8.8.8')],
      },
      3001,
      ''
    );
    expect(urls).toEqual(['http://192.168.1.20:3001/api', 'http://10.0.0.5:3001/api', 'http://172.24.160.1:3001/api']);
  });

  it('adds the https addresses (for web apps opened over https) after the http ones', () => {
    expect(lanApiUrls({ 'Wi-Fi': [iface('192.168.1.20')] }, 3001, '', 3443)).toEqual(['http://192.168.1.20:3001/api', 'https://192.168.1.20:3443/api']);
  });

  it('uses LAN_URLS when set', () => {
    expect(lanApiUrls({ 'Wi-Fi': [iface('192.168.1.20')] }, 3001, 'http://pc.local:3001, http://192.168.1.9:3001/api/')).toEqual([
      'http://pc.local:3001/api',
      'http://192.168.1.9:3001/api',
    ]);
  });
});

describe('serverId', () => {
  it('is stable for one secret, differs between servers, and hides the secret', () => {
    expect(serverId('secret-a')).toBe(serverId('secret-a'));
    expect(serverId('secret-a')).not.toBe(serverId('secret-b'));
    expect(serverId('secret-a')).toMatch(/^[0-9a-f]{16}$/);
    expect(serverId('secret-a')).not.toContain('secret');
  });
});
