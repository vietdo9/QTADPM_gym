# Android wrapper

The Android app wraps the same native ESM web client in a WebView and packages all files under `web/` into the APK. Its local HTTPS origin is `mobile.nhiptap.local`; assets are served only from that origin. HTTPS subresource requests remain available for the user's configured API backend, while non-HTTPS resources and external top-level navigation are blocked. The browser can request camera permission only from the local origin.

## Build

On Windows, install Android SDK platform 35, build-tools 36.0.0, and a JDK. Then run from the repository root:

```powershell
.\android\build.ps1
```

The script uses `ANDROID_HOME` and `JAVA_HOME` when set, or the local defaults `E:\Android\Sdk` and `E:\androistudio\jbr`. Pass `-Sdk`, `-Jdk`, or `-BuildTools` to select other local installations. It compiles Java with `javac`, packages with `aapt2` and D8, aligns and signs the APK, and verifies the signature. It downloads no build dependencies.

The output is `release/NhipTap-v2-Android.apk`. The first build creates a local debug signing key under `android/.build/`; subsequent builds reuse it. ZIP timestamps are normalized, so repeated builds from identical inputs and this same key produce the same APK. The key and generated APK are ignored by Git.

Before invoking Android tools, the script checks the requested build-tools version, SDK/JDK files, and the web shell, workout modules, MediaPipe model, and SIMD WebAssembly input. A missing input stops the build before packaging. The local debug key is for development and QA builds; distribution builds need a separately managed signing configuration.

The bundled MediaPipe Tasks Vision runtime and lightweight pose model live under `web/vendor/`. Their upstream package metadata and Apache license are included beside the assets.
