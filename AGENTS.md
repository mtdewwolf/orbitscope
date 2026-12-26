# Checking OrbitScope changes

Use Node 22.14 or newer. Use the checked-in catalogs for offline tests. The Python refresh scripts contact upstream services and rewrite snapshots.

- For a small edit, start with the affected files. For example, run `npm run test:files -- tests/traffic.test.mjs` for traffic calculations or `npm run test:files -- tests/compact.test.mjs tests/universe.test.mjs` for deep-sky rendering.
- Run `npm run typecheck` for incremental diagnostics without copying the catalogs to `dist/`. Use `npm test` for the full suite and `npm run build` for a production bundle. The build includes type checking.
- For Android changes, check JDK 21 and SDK 36 first. Set `JAVA_HOME` and `ANDROID_HOME` if needed. Run `npm run android:check` for one web build, one asset sync, debug APK and app lint. On a constrained machine, append `-- --max-workers=2`. For a native-only retry with current assets, use `cd android && ./gradlew :app:assembleDebug :app:lintDebug`.
- When RAM is tight, run large checks sequentially. For a handoff, record the changed files, checks already run, failures and next step. Keep long build logs out of the conversation and preserve the command exit status when summarizing them.
