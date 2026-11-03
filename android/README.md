# Android wrapper

The Android app wraps the same native ESM web client in a WebView and packages all files under `web/` into the APK. Its local HTTPS origin is `mobile.nhiptap.local`; the wrapper only serves bundled files on that origin. The browser can request camera permission only from that origin.

## Build

On Windows, install Android SDK platform 35, build-tools 36.0.0, and a JDK. Then run from the repository root:

```powershell
.\android\build.ps1
```

The script uses `ANDROID_HOME` and `JAVA_HOME` when set, or the local defaults `E:\Android\Sdk` and `E:\androistudio\jbr`. Pass `-Sdk`, `-Jdk`, or `-BuildTools` to select other local installations. It compiles Java with `javac`, packages with `aapt2` and D8, aligns and signs the APK, and verifies the signature. It downloads no build dependencies.

The output is `release/NhipTap-v2-Android.apk`. The first build creates a local debug signing key under `android/.build/`; subsequent builds reuse it. ZIP timestamps are normalized, so repeated builds from identical inputs and this same key produce the same APK. The key and generated APK are ignored by Git.

The bundled MediaPipe Tasks Vision runtime and lightweight pose model live under `web/vendor/`. Their upstream package metadata and Apache license are included beside the assets.
