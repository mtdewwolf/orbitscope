# OrbitScope

OrbitScope tracks Solar System objects, satellites, Starlink, space debris, JWST, and real-time space launches on interactive 3D maps using a **unified 29-layer system** and a **CesiumRS (Rust WASM) + WebGL** WGS84 Earth globe. It runs in modern browsers and on Android via Capacitor with local orbital snapshots—no API key is needed.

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
- **Starlink** at `/#starlink` opens a separate saved list with the other satellite layer switched off. **SpaceX** searches for Starlink, Dragon and named Falcon 9, Falcon Heavy and Starship objects in both Earth catalogs. These are name matches, so other operators' payloads launched by SpaceX can be absent. The bundled December 19, 2026 catalog includes 16,954 active satellites, of which 11,141 are Starlink.
- **Launches** at `/#launches` shows a UTC countdown, launch window, site on Earth and mission status. Use **Schedule** on smaller screens. Filter by SpaceX or Starlink, search by vehicle, site or mission, and choose **Follow mission** to save it in this browser. **Following** shows saved missions still in the schedule. Open a listed webcast or visit the provider's launch page for live coverage.
- **Space debris** opens the debris map at `/#debris`. Amber points show fragments and pink points show rocket bodies. Click a point or search for a NORAD ID such as `33773` or `28499`. Toggle either category to filter the background field. Tracked orbits have individual visibility controls and a separate saved list. On small screens open **Objects** for those controls.
- Drag to rotate, scroll or pinch to zoom. **Focus object** centers the subject. The Solar System camera follows the focused object as time advances.
- Click the clock to set UTC time, drag the timeline to scrub or use playback speeds up to 30 days per second in the Solar System. Space toggles playback. **Now** returns to the current time.

## Exploring the universe

Start at `/#solar` with Earth selected. Use the wheel, pinch, keyboard + and −, or drag **Universe zoom**. Zooming in enters Earth orbit and surface imagery. Zooming out travels through the Solar System to the Sun's neighborhood and the wider Cosmos. These are linked WebGL views with different scales. Each scale uses its own renderer and the same simulation clock. The slider follows the Earth–Sun route. When another object is selected, the controls zoom locally.

- **Layers** saves 29 independent data switches. All can be enabled together. Detail depends on viewing scale. In Solar System, **Earth light delay** displays modeled planets, minor bodies and deep-space probes at estimated emission time. The main clock remains at reception time. This correction excludes local moon orbits, the Webb halo model and decorative particles.
- **Cosmos** draws catalog points in a worker-assisted WebGL layer. Tap a point or use Observatory search and **View in 3D**. Distances are compressed. Objects without distances appear on a sky sphere in All scales. Catalog exoplanet orbits use circular motion and illustrative phases. A temperate flux estimate alone does not establish habitability.
- **Clusters & galaxies** offers a selectable right ascension versus redshift plot for OpenNGC galaxies and groups. Low-redshift distances use the approximation cz/H₀ for 0.003 ≤ z ≤ 0.1 with H₀ = 70 km/s/Mpc. This incomplete sample cannot establish the boundaries of cosmic voids.
- **Transient reports** maps candidate decimal coordinate pairs from GCN circulars. Category and year filters apply to the map. The feed checks the four newest circulars for coordinates. The Cosmos point layer uses the saved archive. A candidate may be a follow-up source or a retracted detection. Check the linked circular.
- Select the Moon or Mars and choose **Explore surface**. Choose a landing site, a Mars rover route or a spacecraft. The high-resolution Moon and Mars textures load on demand. Rover sliders replay recorded waypoints. The spacecraft slider sets the simulation clock. MRO and LRO use a December 12–22, 2026 sample window. Artemis I uses November 16–December 11, 2022 and compressed radial distance. The paths use sub-observer longitude, latitude and center range from [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/). Run `python3 scripts/orbiters.py "$(mktemp -d)"` to regenerate them.
- **Mission replay** includes 12 heliocentric spacecraft paths, with Cassini and Rosetta among the historical missions. Select a path, choose **View in 3D** and start playback. The two historical breakup illustrations model orbital spreading. They do not reconstruct fragment positions.
- **Close approaches** scans the loaded satellite and debris catalog over 15 minutes. It groups identical orbital elements, screens 30-second intervals using a spatial grid, refines candidate separations with SGP4 and shows the closest 100 pairs within 10 km. Selecting **View in 3D** adds both objects and pauses at the modeled time. Screening can miss encounters. Check the element epochs. No operational collision probability is inferred. To inspect external estimates, import a JSON array of records with numeric NORAD IDs `SAT_1_ID` and `SAT_2_ID`, UTC `TCA`, probability `PC` from 0 to 1 and optional `PC_METHOD`. The decay map in **Space traffic** illustrates a ±15 minute ground track around an uncertain extrapolation. It is unsuitable for predicting impact locations.
- **Earth** shows schematic radiation belts, reported fireball positions and active DSN dish directions. The radio rays are shortened and their moving dots illustrate transmission. They use the report timestamp independent of the simulation clock. **Solar eruptions** models CME fronts using reported angle and a constant speed for up to five days or 2 AU. These are visualizations, not arrival forecasts.
- **Space weather** checks hourly corrected neutron counts from Oulu through the local feed server. We acknowledge [NMDB](https://www.nmdb.eu/nest/) (EU FP7 contract 213007) and the Oulu neutron monitor, Sodankylä Geophysical Observatory, University of Oulu, Finland. The feed is for noncommercial use under the providers' terms. No neutron count archive is bundled.
- **Sky & camera** saves heading, elevation and field-of-view calibration on this device. In **Watchlist** on Android, enable alerts and opt into **Background alerts** for periodic checks of selected sources. Android schedules checks about every 30 minutes, restores a missing job when OrbitScope next opens, and may delay delivery. The first check establishes a baseline. **Send test alert** queues a local notification through the same background job, and the status line reports the last check time or a feed/TLS error.

## Optional telemetry

**Launches** uses scheduled liftoff for T0. **Replay ×10** displays a generic two-stage ascent with a booster leg for Falcon 9. The profile uses available separation timing and an illustrative eastward path. For measured positions use **Load track** with a JSON array of samples ordered by seconds relative to T0. Each sample requires numeric `seconds`, `lat`, `lon` (degrees) and `km` (altitude). Optional fields are `stage` and a boolean `booster`. Provide at least two primary vehicle samples. No interpolation is displayed outside a supplied track.

For the selected mission, **Connect feed** accepts a public HTTPS URL for that launch only; `{id}` is replaced with the URL-encoded Launch Library mission ID. Credentials and URL fragments are rejected. A deployment can instead set `VITE_LAUNCH_TELEMETRY_URL` to a public URL template containing `{id}`. The feed must return the same cumulative JSON array with CORS enabled. While the mission is selected, updates are checked every five seconds in the foreground. Responses that move backward in time are ignored, and the last valid track is kept with an error status if a later check fails. The panel reports receipt time and sample coverage. No universal public launch-position feed is bundled; without a configured source the illustrative profile and manual import remain available.

For **Antennas & signals**, `VITE_MISSION_REPORTS_URL` can serve a public JSON array of mission records. Each needs `id`, a timestamp `at` with UTC offset and at least one measurement. Supported fields include `name`, `powerW`, `fuelKg`, `remainingDays` and paired J2000 pointing angles `ra` and `dec` in degrees. For example, use `JWST` as the ID for Webb. The STScI observing plan shows scheduled targets and does not establish actual pointing. Both URL variables are public build settings. Keep credentials out of them.

## Observatory

Select the telescope in the top bar or open `/#observatory`. On small screens the section selector is above the results. Select a record for its details, source and available actions.

- **Event feed** combines the launch schedule, estimated visible passes, asteroid flybys, sky events, space weather and transient reports. **Happening now** highlights a nearby event or a recent report. Times are UTC. Forecasts and catalog entries can become stale.
- **Space weather** shows measurements, charts and forecasts. Choose **Aurora forecast → View in 3D** or enable **NOAA aurora forecast** in Earth’s Layers panel. This is a projection of the latest available forecast grid on Earth. Its timestamp stays independent of the simulation clock.
- **Sky & camera** has independent planet, bright star, tracked orbit and watchlist overlays. Choose a preset city or opt into geolocation. The observer is shared with Passes and stored locally. The optional camera uses an approximate field of view and absolute orientation where supported. Manual controls also work without sensors. Video stays on the device. Camera and location access require a secure context or localhost.
- **Sky calendar** uses [Astronomy Engine](https://github.com/cosinekitty/astronomy) for eclipses and transits. Pairings are approximate local angular minima for the Moon and bright planets. Occultations need confirmation. Meteor shower dates are approximate annual peaks.
- **Space traffic** screens up to ten visible tracked objects over 24 hours using SGP4 and a local refinement of the best one-minute sample. This can miss close passes. It provides no collision odds, maneuver advice or ground impact predictions. The heatmap counts perigee and inclination bins. The short decay projection extrapolates mean motion from the catalog epoch to a modeled 120 km perigee. See **Impact monitoring** for JPL Sentry asteroid probabilities, a separate dataset.
- **Mission replay** steps through dated milestones. Filter by a mission first. The historical launch, docking, EVA and reentry archives also support timeline playback. The two rover sections replay drive waypoints. **Jump to time** sets the simulator date. Orbit estimates far from an element epoch are unreliable.
- **Watchlist** stores lightweight snapshots on this device. Reopen the source for full plots. Enable individual in-app alerts to check for new GCN reports, solar flares or storm-level Kp readings every five minutes while the app is visible. Alerts skip saved feeds. On Android, **Background alerts** registers a persisted JobScheduler job that checks those same sources about every 30 minutes even when the app is in the background. **Send test alert** verifies notification delivery, and the status line shows the last check time or a feed/TLS error. Background delivery was verified on an Android 15 emulator; physical-device testing still depends on the device's OEM battery and notification settings. **Remind me** uses the event time or ten minutes before it. Reminders use the saved time even when a schedule changes. Browser reminders need the app open. Android requests notification access on demand and uses inexact local alarms that the OS may delay.
- **Compare** accepts up to four records and charts known diameters and distances. Light travel times use the selected simulation date. Cosmic expansion, lensing, radio propagation, stellar evolution, magnetosphere, fuel and power diagrams are illustrative models. Fuel inputs are hypothetical. Cosmic-ray measurements are linked through NMDB.

### Sources and updates

The December 19, 2026 snapshot includes reports and archives with different observation dates. Vite dev and preview serve a fixed list of feeds under `/api/observatory/`. The server discovers the latest two STScI schedule files and falls back to bundled schedules on failure. The server caches results for five minutes, or an hour for slower feeds. A static deployment or Android installation can fetch CORS-enabled sources directly. Other feeds, including GCN updates and DONKI CMEs without the proxy, use bundled snapshots. The app labels saved or unavailable feeds. A successful check indicates when the feed was fetched. Check each observation’s own timestamp for freshness.

To rebuild the compressed archives from the repository root, use Python 3.10+ and an empty cache directory. The script reuses any input files already present there.

```sh
python3 scripts/observatory.py "$(mktemp -d)"
npm test
```

[Source URLs](scripts/observatory.json) include two dated [STScI Webb schedules](https://www.stsci.edu/jwst/science-execution/observing-schedules) for December 2026. Update the two report URLs to change that coverage. Large archives load on demand. New circulars supplement the [NASA GCN](https://gcn.nasa.gov/circulars) archive. The archive classifies circulars by subject text and includes follow-ups and retractions.

- [HYG 4.1 by David Nash](https://github.com/astronexus/HYG-Database) and [OpenNGC by Mattia Verga](https://github.com/mattiaverga/OpenNGC) are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted tables `stars.gz`, `bright.gz` and `ngc.gz` retain that license. Changes include field selection, filtering, coordinate and distance conversion, category labels, sorting and compression.
- [Jonathan McDowell’s GCAT](https://planet4589.org/space/gcat/) and [spacewalk list](https://planet4589.org/space/astro/lists/evas.html) supply launch, spacecraft, docking, reentry, site and EVA records. The [People in Space project](https://github.com/corquaid/international-space-station-APIs) supplies the crew roster.
- [NOAA SWPC](https://www.swpc.noaa.gov/), [NASA DONKI](https://kauai.ccmc.gsfc.nasa.gov/DONKI/), [NASA DSN Now](https://eyes.nasa.gov/apps/dsn/), [JPL CNEOS](https://cneos.jpl.nasa.gov/), [NASA Mars](https://science.nasa.gov/mars/) and the [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/) supply measurements, reports, predictions and catalogs.
- Pulsar parameters come from the [ATNF Pulsar Catalogue](https://www.atnf.csiro.au/research/pulsar/psrcat/) by Manchester et al. (2005, AJ 129, 1993). Burst and gravitational wave records come from [CHIME/FRB Catalog 1](https://www.chime-frb.ca/catalog) and the [Gravitational Wave Open Science Center](https://gwosc.org/).

## Launch updates

[The Space Devs Launch Library 2](https://ll.thespacedevs.com/docs) supplies up to 40 launches starting three UTC days ago, including recent results. The schedule checks for updates about every five minutes while the launch view is visible. The development and preview servers cache responses across visitors. Static builds query the public API from the browser. If updates fail, the view labels the saved schedule and shows its timestamp.

The launch clock always uses real time, independent of orbital simulation playback. A countdown reaching zero waits for a status update. Elapsed flight time requires a reported liftoff. Timeline events are planned offsets and the pin marks the launch site. Measured ascent positions appear only when a public telemetry feed is configured or a track is imported; the generic replay is always labeled as a simulation. Broadcast availability and any playback restrictions depend on the provider.

## Coverage and accuracy

The Solar System snapshot was retrieved on December 12, 2026 UTC. It contains the Sun, eight planets, 460 distinct moons, 4,095 comet entries and 1,598,899 minor planet entries. The latter include Ceres, Pluto, Eris, Makemake and Haumea, which have their own dwarf planet filter. The searchable catalog reflects the source tables at download time. Discoveries, alternative names and objects without orbital elements can be missing.

- [JPL approximate planetary positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html) provide time-dependent elements. Earth represents the Earth–Moon barycenter. Table 1 covers 1800–2050 and tables 2a/b supply the longer-range model.
- [JPL small-body tables](https://ssd.jpl.nasa.gov/sb/elem_tables.html) supply the numbered and unnumbered asteroid and comet records. The two-body model handles elliptical, parabolic and hyperbolic paths. It does not account for later encounters or outgassing. Accuracy decreases away from the element epoch. Long and unbound paths display the portion near the Sun.
- [JPL satellite mean elements](https://ssd.jpl.nasa.gov/sats/elem/) provide illustrative local moon orbits. Each is shown relative to its reference plane without precession. The phases and relative orientations are approximate. Use [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) for precision ephemerides.
- [JPL Horizons for Webb](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27-170%27&MAKE_EPHEM=%27NO%27) supplies the spacecraft trajectory. The saved table runs from December 25, 2021 at 14:00 UTC through December 6, 2031 at 14:00 UTC. The December 8, 2026 solution uses reconstructed positions through December 6, 2026 and predictions afterward. The viewer interpolates hourly samples for the first three days, then daily samples. Distances are geometric and light time is one-way to Earth's center. No position is displayed outside the table.
- [CelesTrak](https://celestrak.org/NORAD/elements/) supplies active Earth satellite elements. [Satellite.js](https://github.com/shashwatak/satellite-js) uses SGP4 to predict positions. The development and preview servers check for updates on demand every four hours for satellites and every twelve hours for debris. Static hosting uses the bundled snapshots. The December 19, 2026 bundled active snapshot contains 16,954 satellites; median element epoch is December 19, 2026 08:11 UTC.
- The December 19, 2026 debris snapshot contains 10,333 fragments and 2,175 rocket bodies. It matches [CelesTrak GP](https://celestrak.org/NORAD/documentation/gp-data-formats.php) name searches for `DEB` and `R/B` to [SATCAT](https://celestrak.org/pub/satcat.csv) by NORAD ID. Only Earth-orbiting entries classified as debris or rocket bodies without a recorded decay date are included. Other names, inactive payloads, objects without public orbital elements and untracked particles are outside this set. The field interpolates SGP4 state vectors every three minutes. Selected objects use SGP4 directly.

Both servers keep the last good data under `node_modules/.cache/orbitscope/`. Updates are validated before replacing a working catalog: truncated or duplicate lists, missing ISS/debris classes and older median element epochs are rejected. A non-200 response pauses automated CelesTrak requests in accordance with the [usage policy](https://celestrak.org/usage-policy.php), and both feeds stay paused across server restarts. Check the `refresh-paused` file in that directory and the server log; it retains the HTTP status and response excerpt. After investigating and resolving the cause, run `npm run catalog:resume` to verify fresh downloads and re-enable updates. The previous pause note is kept as `last-pause`. **Layers → Earth catalogs** and **Orbital details** show whether catalogs use auto updates, a saved snapshot, an overdue update or paused refresh, along with the element epoch.

**Live** follows the current clock. All trajectories are calculated estimates. The Solar System uses logarithmic spacing and Earth orbit exaggerates altitudes by default. Use **Layers** for true distances. Body sizes, textures, lighting and comet tails are illustrative. The asteroid belt displays a sample of 1,600 catalog orbits.

## Refresh the Solar System data

For Webb, run `python3 scripts/webb.py /tmp/orbitscope-webb` with a fresh directory. It transforms Earth-centered Horizons vectors for targets –170 and 10 into a rotating reference frame and writes `public/solar/webb.gz`. Check the definitive trajectory cutoff in the Horizons header when updating the date range and prediction boundary.

Run `python3 scripts/catalog.py /tmp/orbitscope-jpl` from the project root with a new, empty download directory. The script reuses existing source files if present. It writes compressed data to `public/solar`. Rebuild and run the tests after refreshing. The viewer loads the core catalog at startup, searches the asteroid name index in a worker, and fetches individual blocks of 8,192 orbits as needed. Keep index and orbit files together when deploying.

## Object history

The viewer loads history files on demand. The December 19, 2026 archive has launch records for all 29,460 distinct Earth orbiters in the refreshed satellite and debris catalogs, plus discovery credits for 459 moons and observation records for 4,070 comet entries and 1,598,856 minor planets. Earth's Moon has a separate timeline. Dates in an orbit solution describe the observations used to calculate it. They can precede discovery or cover only part of an object's history. A fragment's launch date refers to its parent. Newly added spacecraft can show just the launch year from the international designator.

Selected objects have hand-written facts and milestones with links to their sources. Other objects get a comparison calculated from orbital elements. Where an observation record is missing, the viewer can show an explicitly labeled model date or element epoch. The archive does not contain past telemetry.

After changing the bundled catalogs, rebuild the matching history files. Save the following inputs in a directory such as `/tmp/orbitscope-history`.

- [JPL moon discovery table](https://ssd.jpl.nasa.gov/sats/discovery.html) as `moons.html`
- [JPL comet observation query](https://ssd-api.jpl.nasa.gov/sbdb_query.api?sb-kind=c&fields=full_name,first_obs,last_obs,n_obs_used) as `jpl-comets.json`
- [Minor Planet Center orbit archive](https://minorplanetcenter.net/iau/MPCORB/MPCORB.DAT.gz) as `MPCORB.DAT.gz`

Reuse the [CelesTrak SATCAT CSV](https://celestrak.org/pub/satcat.csv) from the debris refresh. Run `python3 scripts/history.py /tmp/orbitscope-history /path/to/satcat.csv`, check the printed coverage, then run `npm test` and `npm run build`. Deploy `public/history` alongside the matching catalogs. Unnumbered asteroid records depend on the order of the search index.

## Credits

Planet, Moon, Sun, cloud and Milky Way maps are resized and projected from [Solar System Scope textures](https://www.solarsystemscope.com/textures/) by INOVE, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
