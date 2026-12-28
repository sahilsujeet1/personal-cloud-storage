/**
 * Generates the Android TV native project locally (for the Android TV emulator):
 * EXPO_TV=1, x86_64 (emulator) + arm64-v8a. Then: cd android && gradlew assembleDebug
 */
import { spawnSync } from 'child_process';

const env = { ...process.env, EXPO_TV: '1', PCS_ANDROID_ARCHS: process.env.PCS_ANDROID_ARCHS || 'x86_64,arm64-v8a' };
const result = spawnSync('npx', ['expo', 'prebuild', '--clean', '--platform', 'android'], { stdio: 'inherit', env, shell: true });
process.exit(result.status ?? 1);
