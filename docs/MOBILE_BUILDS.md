# Building the phone apps with EAS

Run every command from `frontend/`. EAS builds in the cloud; log in once with `npx eas-cli login`.

| Profile | What you get | Needs Metro on your PC? | Use it for |
|---|---|---|---|
| `development` | Debug build with the dev launcher (looks like Expo Go) | **Yes**: `npm run start:dev-client` | Developing with live reload, incl. native modules Expo Go lacks |
| `development-simulator` | Same, for the iOS Simulator | Yes | Mac + Simulator |
| `preview` | **Standalone release app**: Android `.apk`, iOS ad-hoc | No | Installing on your own phones for testing |
| `production` | Store build: Android `.aab`, iOS App Store | No | Google Play / App Store |

A development build opening a screen that looks like Expo Go is expected: it's waiting for Metro. For a
normal app, build `preview`.

## Android

```
npm run build:android:apk      # preview  -> .apk, install directly on phones
npm run build:android:prod     # production -> .aab for Google Play
npm run build:android:dev      # development client (.apk)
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
