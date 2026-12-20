import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  deepSpaceState,
  deepSpaceTrail,
  formatLightTime,
  isDeepSpaceId,
  matchDeepSpace,
} from '../src/solar/deepspace.ts'
import { estimateDiameterMeters, formatDiameter, neaDangerTier, parseCadDate } from '../src/solar/nea.ts'
import {
  compassDirection,
  defaultObserver,
  observerFootprintRing,
  predictPassesForBody,
} from '../src/passes.ts'
import { body } from '../src/orbits.ts'
import {
  buildTilePatchGeometry,
  latLonToTile,
  tileBoundsRad,
  tileZoomForRange,
  visibleTiles,
} from '../src/earthTiles.ts'
import {
  buildRingMesh,
  buildSolarStars,
  buildSphereMesh,
  lookAtMat4,
  mapSolarWorld,
  multiplyMat4,
  perspectiveMat4,
  projectSolarPoint,
} from '../src/solar/webgl.ts'

test('deep space catalog includes all 24 JPL Horizons missions with accurate distances and light times', () => {
  const catalog = JSON.parse(
    gunzipSync(readFileSync(new URL('../public/solar/deepspace.gz', import.meta.url))),
  )
  assert.equal(catalog.missions.length, 24)
  for (const m of catalog.missions) {
    assert.ok(isDeepSpaceId(m.id), m.id)
    assert.ok(matchDeepSpace(m.name).some((x) => x.id === m.id), m.name)
    assert.ok(m.rows.every((r, i) => !i || r[0] > m.rows[i - 1][0]))
  }
  for (const id of ['VGR1', 'VGR2', 'NHOR', 'PSP']) {
    const m = catalog.missions.find(x => x.id === id)
    assert.equal(m.startDay, Date.parse(m.launched) / 86400000 + 1)
  }
  for (const id of ['CASS', 'ROSE', 'BEPI', 'JUICE', 'SOLO', 'GALI', 'JUNO', 'MESS', 'DAWN', 'KEPL', 'SPIT', 'PION', 'PIO2'])
    assert.ok(catalog.missions.find((m) => m.id === id)?.rows.length > 50, id)
  assert.equal(catalog.missions.find((m) => m.id === 'GALI').status, 'Historical mission · Jupiter orbiter')
  const vgr1 = catalog.missions.find((m) => m.id === 'VGR1')
  const psp = catalog.missions.find((m) => m.id === 'PSP')
  assert.ok(vgr1 && psp)
  assert.equal(isDeepSpaceId('VGR1'), true)
  assert.equal(isDeepSpaceId('JWST'), false)
  assert.ok(matchDeepSpace('voyager').length === 2)

  const earthHelio = { x: 0.08, y: 0.98, z: 0 }
  const t = Date.parse('2026-12-18T12:00:00Z')
  const stVgr1 = deepSpaceState(vgr1, t, earthHelio)
  assert.ok(stVgr1)
  assert.ok(stVgr1.sunAu > 155, `Expected Voyager 1 > 155 AU, got ${stVgr1.sunAu}`)
  assert.ok(stVgr1.lightTimeSec > 20 * 3600, 'Voyager 1 one-way light time should exceed 20 hours')
  assert.match(formatLightTime(stVgr1.lightTimeSec), /\d+h \d{2}m/)
  assert.ok(deepSpaceTrail(vgr1).length > 100)

  const stPsp = deepSpaceState(psp, t, earthHelio)
  assert.ok(stPsp)
  assert.ok(stPsp.sunAu < 1.1, `Expected Parker Solar Probe in inner Solar System, got ${stPsp.sunAu}`)
})

test('NEA close-approach snapshot parses JPL CAD dates, diameters, and proximity tiers', () => {
  const nea = JSON.parse(readFileSync(new URL('../public/solar/nea.json', import.meta.url), 'utf8'))
  assert.ok(nea.items.length >= 20)
  const sample = nea.items[0]
  const ts = parseCadDate(sample.cd)
  assert.ok(Number.isFinite(ts) && ts > Date.parse('2026-01-01T00:00:00Z'))
  assert.ok(sample.distLd > 0)
  assert.ok(['close', 'watch', 'routine'].includes(neaDangerTier(sample)))
  const est = estimateDiameterMeters(sample)
  assert.ok(est && est.meters > 0)
  assert.ok(formatDiameter(sample).length > 0)
})

test('overhead pass predictor computes real ISS passes and observer visibility footprint', () => {
  const satEntries = JSON.parse(
    gunzipSync(readFileSync(new URL('../public/catalog.gz', import.meta.url))),
  )
  const issEntry = satEntries.find((e) => e.NORAD_CAT_ID === 25544)
  assert.ok(issEntry, 'ISS should exist in bundled catalog')
  const iss = body(issEntry)
  const start = Date.parse('2026-12-12T12:00:00Z')
  const passes = predictPassesForBody(iss, defaultObserver, start, 24, 10, 6, '#53e5ff')
  assert.ok(passes.length >= 1, 'ISS should have at least 1 pass above 10° in 24h')
  const p = passes[0]
  assert.ok(p.startTime < p.peakTime && p.peakTime < p.endTime)
  assert.ok(p.maxElevationDeg >= 10 && p.maxElevationDeg <= 90)
  assert.ok(p.samples.length >= 10)
  assert.ok(['visible', 'daylight', 'eclipsed'].includes(p.visibility))
  assert.ok(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].includes(compassDirection(p.peakAzimuthDeg)))

  const ring = observerFootprintRing(defaultObserver, 420, 48)
  assert.equal(ring.length, 49)
  assert.ok(Math.abs(ring[0].lat - ring[48].lat) < 1e-4)
})

test('zoomable Earth tile math builds curved WGS84 ellipsoid patches and selects visible tiles', () => {
  assert.equal(tileZoomForRange(2.5e7), 0)
  assert.equal(tileZoomForRange(6e6), 3)
  assert.ok(tileZoomForRange(25e3) >= 10)

  const kscTile = latLonToTile((28.5729 * Math.PI) / 180, (-80.649 * Math.PI) / 180, 6)
  const bounds = tileBoundsRad(6, kscTile.x, kscTile.y)
  assert.ok(bounds.east > bounds.west && bounds.north > bounds.south)

  const tiles = visibleTiles((-80.649 * Math.PI) / 180, (28.5729 * Math.PI) / 180, 9e5, 6)
  assert.ok(tiles.length >= 1 && tiles.length <= 28)
  assert.equal(tiles[0].x, kscTile.x)
  assert.equal(tiles[0].y, kscTile.y)

  const patch = buildTilePatchGeometry(6, kscTile.x, kscTile.y, 4)
  assert.equal(patch.vertices.length, 25 * 10)
  assert.equal(patch.indices.length, 16 * 6)
  // Check first vertex lies on WGS84 surface (~6.35-6.38e6 m) with unit normal
  const r = Math.hypot(patch.vertices[0], patch.vertices[1], patch.vertices[2])
  const nLen = Math.hypot(patch.vertices[3], patch.vertices[4], patch.vertices[5])
  assert.ok(r > 6.35e6 && r < 6.39e6)
  assert.ok(Math.abs(nLen - 1) < 1e-5)
})

test('unified WebGL Solar System math builds spheres, rings, stars, and perspective projections', () => {
  const sphere = buildSphereMesh(12, 16)
  assert.equal(sphere.vertices.length, 13 * 17 * 8)
  assert.equal(sphere.indices.length, 12 * 16 * 6)

  const ring = buildRingMesh(1.4, 2.4, 32)
  assert.equal(ring.vertices.length, 33 * 2 * 5)
  assert.equal(ring.indices.length, 32 * 6)

  const stars = buildSolarStars(500, 9)
  assert.equal(stars.length, 500 * 5)
  assert.ok(Math.abs(Math.hypot(stars[0], stars[1], stars[2]) - 1) < 1e-4)

  const view = lookAtMat4([0, 20, 50], [0, 0, 0], [0, 1, 0])
  const proj = perspectiveMat4((45 * Math.PI) / 180, 16 / 9, 0.25, 1000)
  const vp = multiplyMat4(proj, view)
  const center = projectSolarPoint(vp, [0, 0, 0], 1280, 720)
  assert.ok(center)
  assert.ok(Math.abs(center.x - 640) < 1 && Math.abs(center.y - 360) < 1)

  const w = mapSolarWorld({ x: 1, y: 0, z: 0 }, 1, false, false, 10)
  assert.ok(w[0] > 0 && Math.abs(w[1]) < 1e-9 && Math.abs(w[2]) < 1e-9)
})
