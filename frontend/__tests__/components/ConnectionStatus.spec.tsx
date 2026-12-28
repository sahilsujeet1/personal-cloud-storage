/**
 * The connection line on My Devices (phones and web).
 */

import { render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { api, resetServerUrlForTests, setServerUrl } from '../../src/services/api';
import { learnLanAddresses, resetServerRouteForTests } from '../../src/services/serverRoute';
import { ConnectionStatus } from '../../src/components/ConnectionStatus';

const LAN = 'http://192.168.1.20:3001/api';

beforeEach(async () => {
  jest.restoreAllMocks();
  resetServerRouteForTests();
  resetServerUrlForTests();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  await setServerUrl('https://pcs.example.com');
});

it('shows the internet address until the Wi-Fi address answers', async () => {
  render(<ConnectionStatus />);
  expect(screen.getByText('Connected through pcs.example.com')).toBeTruthy();

  jest.spyOn(api, 'get').mockResolvedValue({ data: { serverId: 's', lanUrls: [LAN] } } as any);
  jest.spyOn(axios, 'get').mockResolvedValue({ data: { serverId: 's' } });
  await learnLanAddresses();
  expect(await screen.findByText('Fast connection on this Wi-Fi (192.168.1.20:3001)')).toBeTruthy();
});

it('counts a chosen address on the local network as a fast connection', async () => {
  await setServerUrl('192.168.1.20:3001');
  render(<ConnectionStatus />);
  expect(screen.getByTestId('connection-direct')).toBeTruthy();
});

it('calls the same computer a direct connection', async () => {
  await setServerUrl('localhost:3001');
  render(<ConnectionStatus />);
  expect(screen.getByText('Direct connection to this computer (localhost:3001)')).toBeTruthy();
});
