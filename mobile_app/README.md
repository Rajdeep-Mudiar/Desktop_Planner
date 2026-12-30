# LIFE OS Mobile (Android)

Standalone **Tauri 2 Android** build of LIFE OS (`v1.3.2`) — completely separate from the Windows desktop app in the parent directory.

## Install the APK

Copy **`LIFE-OS-mobile.apk`** to your Android phone (USB, Quick Share, Google Drive, etc.), tap to open it, allow *"Install unknown apps"* if prompted, and install **LIFE OS**.

- **App ID:** `com.lifeos.mobile`
- **Target ABI:** `arm64-v8a` (`aarch64-linux-android` — covers modern Android phones)
- **Local storage:** SQLite database and attachments live privately inside Android's `app_local_data_dir/LIFE_OS_DATA/`

## How In-App Mobile Updates Work

Because `tauri-plugin-updater` is desktop-only, **LIFE OS Mobile** checks GitHub Releases directly via Rust (`check_mobile_update`):

1. On launch (and when tapping **Settings → General → Check for Updates**), the app queries:
   `https://api.github.com/repos/Rajdeep-Mudiar/Desktop_Planner/releases/latest`
2. It looks for an attached `.apk` asset (preferring a file containing `life-os`, e.g., `LIFE-OS-mobile.apk`) and compares the release tag (`vX.Y.Z`) against the installed version.
3. If a newer version is found, the pastel clay **Update Available · vX.Y.Z** banner appears.
4. Tapping **Update Now** calls the native Android bridge (`LifeOsAndroid.openExternal`) to open the `.apk` download in Android's downloader/browser.
5. Opening the downloaded APK prompts Android's native **Update** dialog, keeping **100% of the user's SQLite data and settings intact**.

### CRITICAL: Always Sign With the Same Keystore

Android only allows updating an installed app in-place if the new APK is signed with the **exact same keystore** as the installed version.

- **Debug APKs built on this PC** automatically use the same `~/.android/debug.keystore`. Keep building on the same PC (or back up `~/.android/debug.keystore`) so every update installs cleanly over the previous APK.
- **For public releases (recommended):** Create one permanent release keystore outside git and back it up safely:
  ```powershell
  keytool -genkey -v -keystore C:\Users\Rajdeep\.tauri\lifeos-android.jks -keyalg RSA -keysize 2048 -validity 10000 -alias lifeos
  ```

## How to Publish a Mobile Update

1. Bump `"version"` identically in:
   - `mobile_app/package.json`
   - `mobile_app/src-tauri/Cargo.toml`
   - `mobile_app/src-tauri/tauri.conf.json`
   *(Android `versionCode` is derived automatically by Tauri from the version string.)*
2. Rebuild the APK:
   ```powershell
   $env:ANDROID_HOME = "C:\Users\Rajdeep\AppData\Local\Android\Sdk"
   $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
   $env:NDK_HOME = "$env:ANDROID_HOME\ndk\27.0.12077973"
   $env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.16.8-hotspot"

   cd mobile_app
   npx tauri android build --apk --target aarch64 --debug
   Copy-Item "src-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk" "..\LIFE-OS-mobile.apk" -Force
   ```
3. Go to your **GitHub Release** for `vX.Y.Z` on `Rajdeep-Mudiar/Desktop_Planner` (created automatically when you push a desktop tag `vX.Y.Z`) and upload **`LIFE-OS-mobile.apk`** as a release asset!
4. Every installed mobile user will immediately see **Update Available · vX.Y.Z** on launch or when tapping **Check for Updates**.

## Notes on Local AI (Ollama)

Android devices do not run a local Ollama server at `127.0.0.1:11434` by default. All planner, tracking, notes, goals, focus, analytics, and backup modules work 100% offline. You can optionally configure an encrypted API key under **Settings → AI & RAG** for mobile AI chat.
