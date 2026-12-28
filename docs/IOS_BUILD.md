# Running PCS on your iPhone (free, with a Mac)

This puts the PCS app on your own iPhone using a Mac, Xcode and a free Apple ID.
You don't need a paid Apple Developer account ($99/year). The catch: **an app signed
with a free Apple ID stops opening after 7 days.** To renew it, connect the phone and run
the build command again (step 6). Your data and the saved server address are kept.

The app is the same as the web app (`frontend/`, Expo SDK 58). It talks to the PCS
backend on your Windows PC over Wi-Fi.

---

## What you need

| | |
|---|---|
| Mac | macOS recent enough for the current Xcode (Xcode's App Store page shows the minimum) |
| Xcode | Latest version from the Mac App Store (free, about 10 GB) |
| Node.js | 22 LTS or 24 on the Mac (from nodejs.org, or `brew install node@22`) |
| Apple ID | Your normal Apple ID. It's used as a free "Personal Team". |
| USB cable | To connect the iPhone to the Mac (needed for the first install and each 7-day renewal) |
| Windows PC | Running the PCS backend, on the **same Wi-Fi** as the iPhone |

---

## Part A: prepare the Windows PC (the server)

1. **Start the backend** as usual from the repo root:
   ```
   npm run db
   npm run dev:backend
   ```
   It listens on port **3001** on every network interface.

2. **Find the PC's Wi-Fi address.** In a terminal, run `ipconfig` and look for
   **IPv4 Address** under "Wireless LAN adapter Wi-Fi", e.g. `192.168.1.20`.
   Your router may hand out a different address later. To stop that, reserve the
   address for the PC in the router settings ("DHCP reservation").

3. **Allow port 3001 through Windows Firewall.** Open PowerShell **as Administrator** and run:
   ```powershell
   New-NetFirewallRule -DisplayName "PCS backend" -Direction Inbound -Protocol TCP -LocalPort 3001 -Action Allow -Profile Private
   ```
   Your Wi-Fi network must be set to **Private** in Windows (Settings → Network & internet
   → Wi-Fi → your network → Network profile type: Private).

4. **Check from the iPhone.** In Safari on the iPhone, open
   `http://192.168.1.20:3001/api/v1/auth/me` (use your PC's address).
   You should see a short JSON error with `401`/"Unauthorized". That's correct: it means
   the phone can reach the server. If the page never loads, recheck steps 1–3.

---

## Part B: one-time Mac setup

1. **Install Xcode** from the App Store and open it once. Accept the license and let it
   install its components. When it offers platforms, include **iOS**.

2. **Sign in with your Apple ID:** Xcode → Settings → Accounts → **+** → Apple ID.
   Afterwards it shows a team called "*Your Name* (Personal Team)".

3. **Install CocoaPods** (iOS library manager). With Homebrew:
   ```
   brew install cocoapods
   ```
   (If you skip this, Expo offers to install it during the first build.)

4. **Get the code onto the Mac.** Use either:
   - `git clone <your repo URL>` and `git checkout dev`, or
   - copy the `PCS` folder over **without** any `node_modules` folders. Those hold
     Windows-only binaries.

5. **Install the app's packages** from the repo root on the Mac:
   ```
   cd PCS
   npm install --workspace frontend
   ```
   Only the app's packages are needed. The backend stays on the PC.

---

## Part C: prepare the iPhone (one time)

1. Connect the iPhone to the Mac with the cable. Unlock it and tap **Trust** when it asks
   about the computer.
2. Turn on **Developer Mode**: Settings → Privacy & Security → **Developer Mode** → On.
   The phone restarts and asks you to confirm.
   The Developer Mode switch only appears after the phone has been connected to a Mac
   running Xcode. If you don't see it, open Xcode → Window → Devices and Simulators
   with the phone connected, then look again.

---

## Part D: build and install

Run these in the `frontend` folder on the Mac:

```
cd frontend
```

1. **Generate the iOS project** (creates `frontend/ios/`, which git ignores):
   ```
   npx expo prebuild --platform ios
   ```

2. **Choose your signing team.** Open the project in Xcode:
   ```
   xed ios
   ```
   In Xcode, click **PCS** at the top of the left sidebar, then select the **PCS** target
   → **Signing & Capabilities**:
   - tick **Automatically manage signing**
   - **Team:** "*Your Name* (Personal Team)"

   If Xcode says the bundle identifier `com.personalsolutions.pcs` **is not available**,
   another account already uses that name. Make it unique: in `frontend/app.json`, change
   `"bundleIdentifier"` to something like `com.yourname.pcs`. Then run
   `npx expo prebuild --platform ios --clean` and repeat this step.

   Optional: so you never have to pick the team again, put your team ID in
   `frontend/app.json` under `"ios"` as `"appleTeamId": "XXXXXXXXXX"`. The ID is the
   10-character code shown next to the team in Xcode → Settings → Accounts.

3. **Build and install on the phone** (phone connected and unlocked):
   ```
   npm run ios:device
   ```
   This runs `npx expo run:ios --device --configuration Release`. Pick your iPhone from
   the list. The first build takes 10–20 minutes; later builds are faster.
   A **Release** build bundles the app's code inside the app. The phone then doesn't
   need the Mac after installation.

4. **Trust yourself as a developer.** The first time you tap the PCS icon, iOS says
   "Untrusted Developer". Go to Settings → General → **VPN & Device Management** → your
   Apple ID → **Trust**. Then open PCS again.

5. **Connect to your PC.** On first launch the app asks for the server address:
   - When iOS asks whether PCS may find devices on your **local network**, tap **Allow**.
     Without this the app can't reach the PC.
   - Type the PC's address and port, e.g. `192.168.1.20:3001`, and tap **Connect**.
     The app checks that a PCS server answers there, then saves the address.
   - Sign in with your PCS account.

   You can change the server later from the sign-in screen ("Server: … Change").

   **Tip:** enter the **internet address** (e.g. your Cloudflare URL) here. When the phone is on the
   same Wi-Fi as the PC, the app finds the PC's local address by itself and uses it (faster); away from
   home it uses the internet address. The bottom of My Devices shows which connection is in use.

---

## Part E: every 7 days (or after code changes)

When the app stops opening ("PCS is no longer available"), renew it:

```
cd PCS && git pull          # only if you want the latest code
npm install --workspace frontend
cd frontend
npm run ios:device
```

The phone must be connected by cable. Your sign-in and saved server address survive
the reinstall.

If `app.json` changed (icon, permissions, bundle ID, new native package), regenerate
the iOS project first with `npx expo prebuild --platform ios --clean`. Then set the team
again (Part D step 2), unless you added `appleTeamId`.

Free Apple ID limits: at most **3 apps** you built yourself on the phone at a time, and
10 new bundle IDs per week.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "No PCS server answered at …" in the app | Check Part A step 4 in Safari. Make sure the backend is running, the address is right, the firewall rule exists, the network profile is Private, and the phone is on the same Wi-Fi (not mobile data or a guest network). |
| App can't connect, but Safari can | The Local Network permission was denied. Turn it on in Settings → Privacy & Security → Local Network → PCS. |
| "Untrusted Developer" | Part D step 4. |
| "Failed to register bundle identifier" / "not available" | Change `bundleIdentifier` in app.json (Part D step 2). |
| "No signing certificate" / "requires a development team" | Set the Team in Xcode (Part D step 2), or add `appleTeamId`. |
| Phone not listed by `npm run ios:device` | Unlock the phone, check the cable, tap Trust, and enable Developer Mode (Part C). |
| `pod install` errors | Run `cd ios && pod install --repo-update`, then try again. |
| Build fails after pulling new code | `npx expo prebuild --platform ios --clean`, set the Team, rebuild. |
| App stopped opening | 7-day expiry. Rebuild (Part E). |

---

## Notes for developers

- `app.json` → `ios.infoPlist` allows plain `http://` connections
  (`NSAppTransportSecurity.NSAllowsArbitraryLoads`), because the backend on the LAN has no
  TLS certificate. `NSLocalNetworkUsageDescription` is the text of the Local Network
  prompt. Android gets the same through `expo-build-properties`
  (`android.usesCleartextTraffic`).
- The server address is saved in AsyncStorage under `pcs.serverUrl`
  (`src/services/api.ts`: `loadServerUrl`, `setServerUrl`, `checkServer`). The login
  screen shows `ServerSettings` on native platforms only. A build made with
  `EXPO_PUBLIC_API_URL` set uses that address until another one is saved.
- During development you can run a **Debug** build instead (`npx expo run:ios --device`).
  It loads code live from Metro on the Mac, so the Mac and phone must stay on the same
  Wi-Fi.
