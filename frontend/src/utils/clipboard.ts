import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';

/** Copy text; returns false if the platform refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    } else {
      await Clipboard.setStringAsync(text);
    }
    return true;
  } catch {
    return false;
  }
}
