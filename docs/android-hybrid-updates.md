# Android hybrid updates

Open Chess has two Android update paths:

- **APK updates** replace native Android code and are installed through Android's normal package installer. They must use the permanent release signing key.
- **Hybrid web updates** replace only the Vite web bundle inside the app's private storage. The native Android code remains unchanged.

The Android updater checks the latest GitHub Release for `open-chess-update.json` and `open-chess-web-update.zip`. It downloads the bundle over HTTPS, verifies the SHA-256 hash from the release manifest, rejects unsafe ZIP paths and oversized archives, extracts into app-private storage, then switches Capacitor's local asset server. The previous bundle is retained as a rollback target until React starts successfully.

## Native compatibility

`android/native-version.txt` is the minimum Android APK version that can run the current OTA web bundle.

- For a web-only change that uses the existing native plugin/API surface, leave this file unchanged.
- Whenever Android native code, Capacitor plugins, permissions, or native/web contracts change, set this file to the current `package.json` version before publishing.
- The updater will not apply a bundle whose `minNativeVersion` is newer than the installed APK.

A newly installed APK clears any older OTA override and starts from the web assets packaged inside that APK. This ensures a native APK update always starts with its matching web bundle.

## Publishing

The signed Android release workflow publishes three assets on each GitHub Release:

- `open-chess-<tag>.apk`
- `open-chess-web-update.zip`
- `open-chess-update.json`

The workflow requires the permanent repository Actions secrets:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`.

The debug APK workflow does not use release signing secrets and is only for testing. It is not suitable for updating a release-signed installation.

## Safety behavior

- The updater never replaces native libraries or Android code.
- A bundle must pass SHA-256 verification before extraction.
- ZIP extraction is restricted to the target directory.
- Downloads and expanded archives have size limits.
- The updater silently skips checks when offline or when GitHub is unavailable.
- A newly activated bundle must reach the React startup confirmation; otherwise the next process launch restores the previous bundle.
- User data remains in the app's existing storage; OTA bundle files live in a separate private directory.
