# OrbitScope

OrbitScope tracks Solar System objects, satellites, Starlink, space debris, JWST, and real-time space launches on interactive 3D maps using a **unified 11-layer system** and a **CesiumRS (Rust WASM) + WebGL** WGS84 Earth globe. It runs in modern browsers and on Android via Capacitor with local orbital snapshots—no API key is needed.

## Run locally

Use Node.js 22.14 or newer.

```sh
npm ci
npm run dev
```

Run `npm test` for the orbital, layer, history, launch, and `cesium-rs` WebAssembly checks. Use `npm run build` for the static site and `npm run preview` to serve the production build locally. Deploy the contents of `dist` at the site root.

## Android & CI / Release

OrbitScope packages for Android (`io.github.mtdewwolf.orbitscope`) using Capacitor:

```sh
npm run android:sync     # build web bundle and sync assets into android/
npm run android:debug    # build debug APK (requires JDK 21 & Android SDK)
npm run android:release  # build release APK
npm run android:bundle   # build Play Store AAB
```

- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): Runs `npm test`, `npm run build`, and builds + lints an installable Android Debug APK on every push and PR to `main`.
- **Android Release** ([`.github/workflows/android-release.yml`](.github/workflows/android-release.yml)): Triggered on `v*.*.*` tags or manual dispatch; builds signed/unsigned APK + AAB, publishes a GitHub Release with `SHA256SUMS.txt`, and optionally uploads to Google Play.
- See [`docs/ANDROID_RELEASE_PLAN.md`](docs/ANDROID_RELEASE_PLAN.md) for signing keystore setup, versioning, and staged rollout steps.

## Explore

- **History & facts** opens the selected object's timeline, sources and orbital details. Try Jupiter, Io, Halley's comet, Ceres, the ISS or fragment `29750`. On small screens, tap **History & facts** in the bottom card. The timeline stays tied to the object's record when you change the simulation clock.
- **Solar System** opens the Sun-centered map. Click an object or press `/` to search by name, number or designation. Try `Vesta`, `99942`, `2025 OT898`, `1P/Halley` or `3I/ATLAS`. Use the category filters to browse. Small bodies added from search are saved in this browser.
- **JWST · James Webb** at `/#jwst` shows the telescope in a frame rotating with the Sun–Earth line. Search for `Webb` or `JWST` in Solar System or Satellites. Drag to rotate the view and scrub the timeline to follow the transfer and halo orbit. The gold trail shows up to the preceding 168 days. The cyan dot marks the approximate location of L2.
- **Moons** switches to a planet-centered view. Select a moon from the list or search for it directly. The view shows the selected moon and a few nearby orbits. The back button returns to the Solar System.
- **Satellites** at `/#earth` shows active satellites and lets you add debris alongside them. Cyan points mark Starlink, violet points mark other satellites. Select a point or search by name, NORAD ID or international designator. Use the eye to hide a path, or the selected object's menu to remove it.
- **Starlink** at `/#starlink` opens a separate saved list with the other satellite layer switched off. **SpaceX** searches for Starlink, Dragon and named Falcon 9, Falcon Heavy and Starship objects in both Earth catalogs. These are name matches, so other operators' payloads launched by SpaceX can be absent. The bundled catalog includes 16,960 active satellites, of which 11,158 are Starlink.
- **Launches** at `/#launches` shows a UTC countdown, launch window, site on Earth and mission status. Use **Schedule** on smaller screens. Filter by SpaceX or Starlink, search by vehicle, site or mission, and choose **Follow mission** to save it in this browser. **Following** shows saved missions still in the schedule. Open a listed webcast or visit the provider's launch page for live coverage.
- **Space debris** opens the debris map at `/#debris`. Amber points show fragments and pink points show rocket bodies. Click a point or search for a NORAD ID such as `33773` or `28499`. Toggle either category to filter the background field. Tracked orbits have individual visibility controls and a separate saved list. On small screens open **Objects** for those controls.
- Drag to rotate, scroll or pinch to zoom. **Focus object** centers the subject. The Solar System camera follows the focused object as time advances.
- Click the clock to set UTC time, drag the timeline to scrub or use playback speeds up to 30 days per second in the Solar System. Space toggles playback. **Now** returns to the current time.

## Launch updates

[The Space Devs Launch Library 2](https://ll.thespacedevs.com/docs) supplies up to 40 launches starting three UTC days ago, including recent results. The schedule checks for updates about every five minutes while the launch view is visible. The development and preview servers cache responses across visitors. Static builds query the public API from the browser. If updates fail, the view labels the saved schedule and shows its timestamp.

The launch clock always uses real time, independent of orbital simulation playback. A countdown reaching zero waits for a status update. Elapsed flight time requires a reported liftoff. Timeline events are planned offsets and the pin marks the launch site. Live rocket telemetry is unavailable. Broadcast availability and any playback restrictions depend on the provider.

## Coverage and accuracy

The Solar System snapshot was retrieved on December 12, 2026 UTC. It contains the Sun, eight planets, 460 distinct moons, 4,095 comet entries and 1,598,899 minor planet entries. The latter include Ceres, Pluto, Eris, Makemake and Haumea, which have their own dwarf planet filter. The searchable catalog reflects the source tables at download time. Discoveries, alternative names and objects without orbital elements can be missing.

- [JPL approximate planetary positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html) provide time-dependent elements. Earth represents the Earth–Moon barycenter. Table 1 covers 1800–2050 and tables 2a/b supply the longer-range model.
- [JPL small-body tables](https://ssd.jpl.nasa.gov/sb/elem_tables.html) supply the numbered and unnumbered asteroid and comet records. The two-body model handles elliptical, parabolic and hyperbolic paths. It does not account for later encounters or outgassing. Accuracy decreases away from the element epoch. Long and unbound paths display the portion near the Sun.
- [JPL satellite mean elements](https://ssd.jpl.nasa.gov/sats/elem/) provide illustrative local moon orbits. Each is shown relative to its reference plane without precession. The phases and relative orientations are approximate. Use [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) for precision ephemerides.
- [JPL Horizons for Webb](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27-170%27&MAKE_EPHEM=%27NO%27) supplies the spacecraft trajectory. The saved table runs from December 25, 2021 at 14:00 UTC through December 6, 2031 at 14:00 UTC. The December 8, 2026 solution uses reconstructed positions through December 6, 2026 and predictions afterward. The viewer interpolates hourly samples for the first three days, then daily samples. Distances are geometric and light time is one-way to Earth's center. No position is displayed outside the table.
- [CelesTrak](https://celestrak.org/NORAD/elements/) supplies active Earth satellite elements. [Satellite.js](https://github.com/shashwatak/satellite-js) uses SGP4 to predict positions. The development and preview servers check for updates on demand every four hours for satellites and every twelve hours for debris. Static hosting uses the bundled snapshots.
- The December 12, 2026 debris snapshot contains 10,307 fragments and 2,172 rocket bodies. It matches [CelesTrak GP](https://celestrak.org/NORAD/documentation/gp-data-formats.php) name searches for `DEB` and `R/B` to [SATCAT](https://celestrak.org/pub/satcat.csv) by NORAD ID. Only Earth-orbiting entries classified as debris or rocket bodies without a recorded decay date are included. Other names, inactive payloads, objects without public orbital elements and untracked particles are outside this set. The field interpolates SGP4 state vectors every three minutes. Selected objects use SGP4 directly.

Both servers keep the last good data under `node_modules/.cache/orbitscope/`. A non-200 response pauses automated CelesTrak requests in accordance with the [usage policy](https://celestrak.org/usage-policy.php). Check the `refresh-paused` file in that directory and the server log. After investigating and resolving the cause, remove that file and restart the server to resume updates. **Orbital details** shows the element epoch and indicates when updates are paused.

**Live** follows the current clock. All trajectories are calculated estimates. The Solar System uses logarithmic spacing and Earth orbit exaggerates altitudes by default. Use **Layers** for true distances. Body sizes, textures, lighting and comet tails are illustrative. The asteroid belt displays a sample of 1,600 catalog orbits.

## Refresh the Solar System data

For Webb, run `python3 scripts/webb.py /tmp/orbitscope-webb` with a fresh directory. It transforms Earth-centered Horizons vectors for targets –170 and 10 into a rotating reference frame and writes `public/solar/webb.gz`. Check the definitive trajectory cutoff in the Horizons header when updating the date range and prediction boundary.

Run `python3 scripts/catalog.py /tmp/orbitscope-jpl` from the project root with a new, empty download directory. The script reuses existing source files if present. It writes compressed data to `public/solar`. Rebuild and run the tests after refreshing. The viewer loads the core catalog at startup, searches the asteroid name index in a worker, and fetches individual blocks of 8,192 orbits as needed. Keep index and orbit files together when deploying.

## Object history

The viewer loads history files on demand. The December 12, 2026 archive has launch records for 29,437 distinct Earth orbiters, discovery credits for 459 moons, and observation records for 4,070 comet entries and 1,598,856 minor planets. Earth's Moon has a separate timeline. Dates in an orbit solution describe the observations used to calculate it. They can precede discovery or cover only part of an object's history. A fragment's launch date refers to its parent. Newly added spacecraft can show just the launch year from the international designator.

Selected objects have hand-written facts and milestones with links to their sources. Other objects get a comparison calculated from orbital elements. Where an observation record is missing, the viewer can show an explicitly labeled model date or element epoch. The archive does not contain past telemetry.

After changing the bundled catalogs, rebuild the matching history files. Save the following inputs in a directory such as `/tmp/orbitscope-history`.

- [JPL moon discovery table](https://ssd.jpl.nasa.gov/sats/discovery.html) as `moons.html`
- [JPL comet observation query](https://ssd-api.jpl.nasa.gov/sbdb_query.api?sb-kind=c&fields=full_name,first_obs,last_obs,n_obs_used) as `jpl-comets.json`
- [Minor Planet Center orbit archive](https://minorplanetcenter.net/iau/MPCORB/MPCORB.DAT.gz) as `MPCORB.DAT.gz`

Reuse the [CelesTrak SATCAT CSV](https://celestrak.org/pub/satcat.csv) from the debris refresh. Run `python3 scripts/history.py /tmp/orbitscope-history /path/to/satcat.csv`, check the printed coverage, then run `npm test` and `npm run build`. Deploy `public/history` alongside the matching catalogs. Unnumbered asteroid records depend on the order of the search index.

## Credits

Planet, Moon, Sun, cloud and Milky Way maps are resized and projected from [Solar System Scope textures](https://www.solarsystemscope.com/textures/) by INOVE, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
