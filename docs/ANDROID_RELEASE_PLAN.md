# OrbitScope Android CI & Release Plan

This document outlines the architecture, continuous integration pipeline, signing setup, and staged release workflow for shipping **OrbitScope** on Android (`io.github.mtdewwolf.orbitscope`).

---

## 1. Packaging Architecture

- **Runtime**: Capacitor Android (`@capacitor/android`, `minSdk 24`, `targetSdk 36`, `compileSdk 36`) hosting the Vite + React + TypeScript bundle (`dist/`) over Capacitor’s built-in `https://localhost` secure origin.
- **3D Engine**:
  - **Earth Globe**: `cesium-rs` (Rust WebAssembly) + WebGL WGS84 oblate ellipsoid with hardware acceleration enabled (`android:hardwareAccelerated="true"`), astronomical day/night terminator, night city lights, clouds, lat/lon graticule, and GPU-rendered SGP4 orbital clouds (29,439 objects).
  - **Solar System**: Custom Canvas 2D multi-scale heliocentric renderer with 1.6M+ searchable bodies, major moons, comets, and JWST L2 halo.
- **Asset Packaging**:
  - `android/app/build.gradle` sets `noCompress 'gz', 'wasm'` so Android AAPT stores `cesium_rs_bg.wasm` and gzipped orbital/history catalogs uncompressed inside the APK/AAB for fast WebView streaming without double compression.
  - Bundled `dist/` is ~69 MB, well within Google Play’s 200 MB base AAB limit.

---

## 2. Continuous Integration (`.github/workflows/ci.yml`)

Triggered on every push and pull request targeting `main` (and manually via `workflow_dispatch`):

| Stage | Runner / Toolchain | Checks | Artifact |
| :--- | :--- | :--- | :--- |
| **`web`** | Ubuntu, Node 22 | `npm ci`, `npm test` (29 tests incl. `cesium-rs` WASM), `npm run build` (`tsc --noEmit && vite build`) | `orbitscope-web-dist` (7 days) |
| **`android-debug`** | Ubuntu, Node 22, Java 21 (Temurin), Android SDK, Gradle 8.14 | Downloads `dist/`, runs `npx cap sync android`, `./gradlew assembleDebug lintDebug` | `OrbitScope-android-debug-apk` (14 days) + Lint HTML report |

Every PR and commit to `main` yields an installable debug APK for immediate on-device testing.

---

## 3. Release Workflow (`.github/workflows/android-release.yml`)

Triggered by pushing a semantic version tag (`vX.Y.Z`) or manually via **Actions → Android Release → Run workflow**:

1. Runs the full automated test suite (`npm test`) and production web build (`npm run build`).
2. Computes `versionName` (`X.Y.Z`) and monotonic `versionCode` (`MAJOR * 10000 + MINOR * 100 + PATCH`, e.g. `0.1.0` → `100`, `1.2.3` → `10203`).
3. Syncs Capacitor (`npx cap sync android`).
4. Decodes the release signing keystore if `ANDROID_KEYSTORE_BASE64` is configured.
5. Builds both:
   - **APK** (`assembleRelease`) for direct sideloading / GitHub Releases.
   - **AAB** (`bundleRelease`) for Google Play distribution.
6. Computes `SHA256SUMS.txt` and always deletes the temporary keystore file after building.
7. Publishes a **GitHub Release** with auto-generated release notes, APK, AAB, and checksums.
8. Optionally uploads the signed AAB to Google Play (`internal`, `alpha`, `beta`, or `production`) when `play_track` is selected and `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is configured.

---

## 4. Signing & Secret Setup

Generate a dedicated upload keystore locally (never commit `.keystore` or `.jks` files—they are gitignored):

```bash
keytool -genkeypair -v \
  -keystore orbitscope-upload.keystore \
  -alias orbitscope \
  -keyalg RSA \
  -keysize 4096 \
  -validity 10000
```

Encode the keystore as base64:

```bash
base64 -w 0 orbitscope-upload.keystore
```

Add the following **Repository Secrets** in GitHub (**Settings → Secrets and variables → Actions**):

| Secret | Required for | Description |
| :--- | :--- | :--- |
| `ANDROID_KEYSTORE_BASE64` | Signed APK / AAB | Base64-encoded contents of `orbitscope-upload.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | Signed APK / AAB | Keystore password |
| `ANDROID_KEY_ALIAS` | Signed APK / AAB | Key alias (e.g. `orbitscope`) |
| `ANDROID_KEY_PASSWORD` | Signed APK / AAB | Key password |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Play Store upload | Google Play Console API service account JSON key |

> Without signing secrets configured, `android-release.yml` still succeeds and publishes clearly labeled `-unsigned.apk` / `-unsigned.aab` artifacts so the pipeline can be tested immediately.

---

## 5. Staged Release Tracks

1. **CI Nightly / PR Validation (`main` pushes & PRs)**
   - Install `OrbitScope-android-debug-apk` via `adb install app-debug.apk`.
   - Verify WebGL2 / `cesium-rs` WASM loads, all 11 layers render smoothly, touch gestures (drag, pinch zoom, tap selection) respond cleanly, and offline catalog fallback works in Airplane Mode.
2. **Pre-release / Internal Testing (`v0.1.0-beta.1` or `play_track: internal`)**
   - Push a prerelease tag or dispatch `android-release.yml` with `play_track: internal`.
   - Smoke-test on physical Android devices (Android 7.0 / API 24 through Android 16 / API 36) across phone and tablet viewports.
3. **Beta / Open Testing (`play_track: beta`)**
   - Validate crash-free sessions, WebView memory usage with all 29,439 Earth objects enabled, and Launch Library 2 network refreshes.
4. **Production Release (`vX.Y.Z` tag + `play_track: production`)**
   - Bump `version` in `package.json`, commit, tag `git tag vX.Y.Z && git push origin vX.Y.Z`.
   - Verify checksums on the GitHub Release and roll out via Play Console staged rollout (10% → 50% → 100%).

---

## 6. Pre-Release QA Checklist

- [ ] `npm test` passes (all 29 orbital, layer, history, launch, and `cesium-rs` WASM tests).
- [ ] `npm run build` passes with zero TypeScript errors.
- [ ] `npx cap sync android` copies fresh `dist/` assets including `cesium_rs_bg.wasm`.
- [ ] On-device check: Earth WGS84 globe renders via WebGL (`cesium-rs`) with live solar terminator, clouds, and graticule.
- [ ] On-device check: **Layers → All on** renders Starlink, satellites, debris, rocket bodies, launch pins, Moon, and JWST simultaneously at interactive frame rates.
- [ ] On-device check: Unified search finds Solar System asteroids/comets, satellites, debris, and launches.
- [ ] On-device check: Airplane Mode loads bundled catalogs and history archives with no fatal errors.
