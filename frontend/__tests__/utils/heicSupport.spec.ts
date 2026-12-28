/**
 * Which devices can show an original HEIC photo themselves (then zooming loads the original).
 */

import { Platform } from 'react-native';
import { showsHeicNatively } from '../../src/utils/heicSupport';

const os = Platform.OS;
const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { value, configurable: true });
const setUA = (ua: string) => Object.defineProperty(global, 'navigator', { value: { userAgent: ua }, configurable: true });
afterEach(() => setOS(os));

const UA = {
  iphone17: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iphone16: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  chromeOnIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1',
  ipadDesktopMode: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
  macSafari16: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.3; rv:123.0) Gecko/20100101 Firefox/123.0',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36',
};

it('the iOS app shows HEIC itself; the Android app does not', () => {
  setOS('ios');
  expect(showsHeicNatively()).toBe(true);
  setOS('android');
  expect(showsHeicNatively()).toBe(false);
});

it.each([
  ['Safari on iPhone, iOS 17', UA.iphone17, true],
  ['Chrome on iPhone, iOS 17 (WebKit)', UA.chromeOnIphone, true],
  ['iPad in desktop mode, Safari 17', UA.ipadDesktopMode, true],
  ['Safari on iPhone, iOS 16', UA.iphone16, false],
  ['Safari 16 on the Mac', UA.macSafari16, false],
  ['Chrome on the Mac', UA.macChrome, false],
  ['Firefox on the Mac', UA.macFirefox, false],
  ['Chrome on Windows', UA.windowsChrome, false],
  ['Edge on Windows', UA.windowsEdge, false],
  ['Chrome on Android', UA.android, false],
])('web: %s → %s', (_name, ua, expected) => {
  setOS('web');
  setUA(ua);
  expect(showsHeicNatively()).toBe(expected);
});
