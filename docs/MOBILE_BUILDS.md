# Building the phone and TV apps with EAS

Run every command from `frontend/`. EAS builds in the cloud; log in once with `npx eas-cli login`.

| Profile | What you get | Needs Metro on your PC? | Use it for |
|---|---|---|---|
| `development` | Debug build with the dev launcher (looks like Expo Go) | **Yes**: `npm run start:dev-client` | Developing with live reload, incl. native modules Expo Go lacks |
| `development-emulator` | Development build that also runs on the Android emulator (x86_64) | Yes | Android emulator on a PC |
| `development-simulator` | Same, for the iOS Simulator | Yes | Mac + Simulator |
| `preview` | **Standalone release app**: Android `.apk`, iOS ad-hoc | No | Installing on your own phones for testing |
| `production` | Store build: Android `.aab`, iOS App Store | No | Google Play / App Store |

A development build opening a screen that looks like Expo Go is expected: it's waiting for Metro. For a
normal app, build `preview`.

## Android

### App size

Android builds include only what phones from 2020 on need (settings in `app.config.js`, chosen per
profile with `env` in `eas.json`):

| | `development` | `development-emulator` | `preview` (APK) | `production` (AAB) |
|---|---|---|---|---|
| CPU types | arm64-v8a | arm64-v8a + x86_64 | arm64-v8a | arm64-v8a |
| Native libraries compressed in the file | yes | yes | yes | no (Google Play optimises downloads itself) |
| Unused code/resources removed (R8) | no (debug build) | no (debug build) | yes | yes |

Every Android phone sold since 2020 is 64-bit ARM (arm64-v8a); 32-bit ARM and x86 were dropped. A
build won't install on a 32-bit-only phone or (except `development-emulator`) on an x86 emulator.
Compressed native libraries make the file much smaller; Android unpacks them on install.

```
npm run build:android:apk      # preview  -> .apk, install directly on phones
npm run build:android:prod     # production -> .aab for Google Play
npm run build:android:dev      # development client (.apk) for your phone
npm run build:android:emulator # development client that also runs on the Android emulator
```

- When the build finishes, EAS shows a link and QR code. Open it on the phone, download the APK, and allow
  "Install unknown apps" for the browser when Android asks.
- On the first build EAS offers to create the Android signing keystore. Accept it; EAS stores it, and
  every later build (including production) must use the same one.
- To sideload a release build, use `preview`. Google Play needs `production` (`.aab`); upload it in the
  Play Console, or use `npx eas-cli submit -p android --profile production`.

## iOS

```
npm run build:ios:preview      # ad-hoc build for registered iPhones
npm run build:ios:prod         # App Store / TestFlight
npm run build:ios:dev          # development client for registered iPhones
```

- Any EAS build for a real iPhone (`preview`, `production`, `development`) needs a **paid Apple Developer
  Program** membership ($99/year). Internal builds also need each iPhone registered first:
  `npx eas-cli device:create` (open the link on the iPhone), then build.
- Upload production builds to TestFlight / the App Store with
  `npx eas-cli submit -p ios --profile production`.
- With a free Apple ID, build on a Mac with Xcode instead: see `docs/IOS_BUILD.md` (the app runs for 7 days).

## Android TV / Google TV

The same app runs on TVs as a separate app, **`com.personalsolutions.pcs.tv`** (its own launcher entry
and store listing; it installs next to the phone app). It is built from the same code with `EXPO_TV=1`:
React Native is the TV fork `react-native-tvos` (same version, phones and web keep working with it) and
the `@react-native-tvos/config-tv` plugin makes it a TV app (Android TV home-screen banner
`assets/tv-banner.png`, `touchscreen` not required, no microphone, no photo-gallery permission).

| Profile | What you get | CPU types |
|---|---|---|
| `development_tv` | Development client for a TV or the TV emulator (needs Metro) | armeabi-v7a + arm64-v8a + x86_64 |
| `preview_tv` | **Standalone TV app** (`.apk`) to sideload | armeabi-v7a + arm64-v8a |
| `production_tv` | Store build (`.aab`) for Google Play (TV) | armeabi-v7a + arm64-v8a |

Many TVs and streaming sticks are still 32-bit ARM, so TV builds include armeabi-v7a too.

```
npm run build:tv:apk     # preview_tv  -> .apk for TVs
npm run build:tv:prod    # production_tv -> .aab for Google Play
npm run build:tv:dev     # development client for TVs / the TV emulator
```

**Installing on a TV** (sideloading): on the TV enable *Developer options* (Settings → System → About →
press *Build* 7 times; on Google TV: Settings → System → About → *Android TV OS build*), turn on
*USB debugging* / *Network debugging*, then from the PC:

```
adb connect <tv-ip>:5555        # accept the prompt on the TV
adb install pcs-tv.apk
```

**Local build and the TV emulator** (Android Studio → Device Manager → Create Virtual Device → TV →
"Television (4K)" → Android TV / Google TV image, x86_64, 4 GB RAM):

```
npm run tv:prebuild                                   # regenerates android/ as the TV app (EXPO_TV=1)
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=x86_64
adb install -r app/build/outputs/apk/release/app-release.apk
```

Run `npx expo prebuild --clean -p android` (without `EXPO_TV`) before building the phone app locally
again. The emulator reaches the PC at `10.0.2.2` (e.g. server `10.0.2.2:3001`). Check 1080p on the same
4K emulator with `adb shell wm size 1920x1080` + `adb shell wm density 320` (back with
`wm size reset` / `wm density reset`).

**On the TV** everything is reached with the remote (`frontend/src/tv`):

- The focused item has a blue ring; each screen starts on its first item.
- **OK** opens; **long-press OK** starts selecting (then OK toggles, *Select all* in the bar).
- Viewer: **← / →** change photo (the remote's ⏪ / ⏩ too); zoom with the + / − buttons; videos use
  the player's own controls, and the on-screen arrows change file.
- **Refresh** buttons replace pull-to-refresh (My Devices, folder toolbar, Uploads).
- Uploads: *Files* only (no photo gallery on TVs); a TV without a file-picker app says so.
- Text (sign-in, server address, search, rename) uses the TV keyboard.
- The app fills the whole screen (no extra TV margins). Sizes are not scaled up:
  Android lays TV apps out on ~960×540 dp at both 1080p and 4K, already sized for viewing from the couch.
- On 4K screens photos are requested larger (640 px tiles, 2560 px viewer) so they stay sharp; 1080p
  and phones keep 320 / 1600 px. Computers with an older agent send the smaller sizes.

## Server address

The apps ask for the server address on the sign-in screen: enter the internet (Cloudflare) address.
On the same Wi-Fi as the PC the app then switches to the direct address by itself.

To build an address into a profile instead (the sign-in screen then skips the question), set an EAS
environment variable:

```
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://your-backend.example.com/api --visibility plaintext
```

Use `--environment production` for production builds.

## Versions

`appVersionSource: remote`: EAS keeps the Android `versionCode` / iOS `buildNumber`, and `production`
increments them on every build. The user-facing version is `version` in `app.json` (now `0.1.0`); raise it
for releases.
