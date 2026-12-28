/**
 * Whether this device can show an original HEIC/HEIF photo (iPhone photos) itself.
 * Elsewhere they are shown as a JPEG preview made on the computer.
 *   - iOS app: iOS decodes HEIC natively
 *   - Web: Apple's WebKit shows HEIC in images from version 17 — every browser on iPhone/iPad
 *     (iOS 17+, all use WebKit) and Safari 17+ on the Mac. Chrome, Firefox and Edge on desktop don't.
 */

import { Platform } from 'react-native';

export function showsHeicNatively(): boolean {
  if (Platform.OS === 'ios') return true;
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const ios = /\b(iPhone|iPad|iPod)\b.*\bOS (\d+)_/.exec(ua);
  if (ios) return Number(ios[2]) >= 17;
  // Safari on the Mac (iPadOS in desktop mode also says "Macintosh")
  const safari = /\bMacintosh\b/.test(ua) && !/\b(Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR)\b/.test(ua) && /\bVersion\/(\d+)/.exec(ua);
  return !!safari && Number(safari[1]) >= 17;
}
