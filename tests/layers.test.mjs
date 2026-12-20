import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  activeLayerCount,
  allDataLayers,
  allLayersEnabled,
  eclipticToEci,
  hasAnyEarthLayer,
  hasAnySolarLayer,
  layerCatalog,
  layerForEarthEntry,
  layerForSolarObject,
  noDataLayers,
  outerShellRadius,
  parseHashPreset,
  sanitizeDataLayers,
  webbRotatingToEci,
  webbRotatingToEcliptic,
} from '../src/layers.ts'
import { displayPosition } from '../src/orbits.ts'
import { webb, webbState } from '../src/solar/webb.ts'
import { groupLaunchPins } from '../src/launches/data.ts'

test('all 35 data layers can be enabled at once, cleared, and sanitized', () => {
  assert.equal(layerCatalog.length, 35)
  assert.equal(activeLayerCount(allDataLayers), layerCatalog.length)
  assert.equal(allLayersEnabled(allDataLayers), true)
  assert.equal(hasAnyEarthLayer(allDataLayers), true)
  assert.equal(hasAnySolarLayer(allDataLayers), true)

  assert.equal(activeLayerCount(noDataLayers), 0)
  assert.equal(allLayersEnabled(noDataLayers), false)
  assert.equal(hasAnyEarthLayer(noDataLayers), false)
  assert.equal(hasAnySolarLayer(noDataLayers), false)

  const partial = sanitizeDataLayers({ starlink: false, planets: false, bogus: true })
  assert.equal(partial.starlink, false)
  assert.equal(partial.planets, false)
  assert.equal(partial.fragments, true)
  assert.equal(partial.deepspace, true)
  assert.equal(partial.galaxies, true)
  assert.equal(activeLayerCount(partial), layerCatalog.length-2)
})

test('earth and solar objects map cleanly to their data layers', () => {
  assert.equal(layerForEarthEntry({ OBJECT_NAME: 'STARLINK-1007', NORAD_CAT_ID: 44714 }), 'starlink')
  assert.equal(layerForEarthEntry({ OBJECT_NAME: 'ISS (ZARYA)', NORAD_CAT_ID: 25544 }), 'satellites')
  assert.equal(
    layerForEarthEntry({ OBJECT_NAME: 'COSMOS 2251 DEB', OBJECT_TYPE: 'DEB', NORAD_CAT_ID: 33773 }),
    'fragments',
  )
  assert.equal(
    layerForEarthEntry({ OBJECT_NAME: 'FALCON 9 R/B', OBJECT_TYPE: 'R/B', NORAD_CAT_ID: 50000 }),
    'rockets',
  )

  assert.equal(layerForSolarObject({ id: 'Sun', name: 'Sun', kind: 'Star', color: '#fff' }), null)
  assert.equal(layerForSolarObject({ id: 'Mars', name: 'Mars', kind: 'Planet', color: '#f00' }), 'planets')
  assert.equal(
    layerForSolarObject({ id: 'a134340', name: 'Pluto', kind: 'Dwarf planet', color: '#a0f' }),
    'dwarfs',
  )
  assert.equal(layerForSolarObject({ id: 'm1', name: 'Moon', kind: 'Moon', color: '#ccc' }), 'moons')
  assert.equal(
    layerForSolarObject({ id: 'a4', name: 'Vesta', kind: 'Asteroid', color: '#fa0' }),
    'asteroids',
  )
  assert.equal(layerForSolarObject({ id: 'c0', name: '1P/Halley', kind: 'Comet', color: '#0ff' }), 'comets')
  assert.equal(layerForSolarObject(webb), 'jwst')
  assert.equal(
    layerForSolarObject({ id: 'VGR1', name: 'Voyager 1', kind: 'Spacecraft', color: '#f9c74f' }),
    'deepspace',
  )
})

test('hash presets configure camera frames and layers without breaking legacy routes', () => {
  const all = parseHashPreset('#all')
  assert.equal(all.frame, 'earth')
  assert.equal(allLayersEnabled(all.replace), true)

  const debris = parseHashPreset('#debris')
  assert.equal(debris.frame, 'earth')
  assert.equal(debris.patch.fragments, true)
  assert.equal(debris.patch.rockets, true)

  const launches = parseHashPreset('#launches')
  assert.equal(launches.frame, 'earth')
  assert.equal(launches.patch.launches, true)
  assert.equal(launches.openLaunches, true)

  const jwst = parseHashPreset('#jwst')
  assert.equal(jwst.frame, 'solar')
  assert.equal(jwst.patch.jwst, true)
  assert.equal(jwst.focusWebb, true)

  const cosmos = parseHashPreset('#cosmos')
  assert.equal(cosmos.frame, 'cosmos')
  assert.equal(cosmos.patch.galaxies, true)
  assert.equal(cosmos.patch.blackholes, true)

  const exo = parseHashPreset('#exoplanets')
  assert.equal(exo.frame, 'cosmos')
  assert.equal(exo.presetKey, 'exoplanets')
})

test('ecliptic-to-ECI and JWST rotating-frame transforms preserve distances and align anti-Sun', () => {
  const v = { x: 100000, y: 200000, z: 300000 }
  const eci = eclipticToEci(v)
  assert.ok(Math.abs(Math.hypot(eci.x, eci.y, eci.z) - Math.hypot(v.x, v.y, v.z)) < 1e-6)
  assert.equal(eci.x, v.x)

  const track = JSON.parse(gunzipSync(readFileSync(new URL('../public/solar/webb.gz', import.meta.url))))
  const st = webbState(track, Date.parse('2026-12-12T14:00Z'))
  const earthHelio = { x: 0.16, y: 0.97, z: 0.0001 }
  const ecl = webbRotatingToEcliptic(st.point, earthHelio)
  assert.ok(Math.abs(Math.hypot(ecl.x, ecl.y, ecl.z) - st.range) < 1e-6)
  // JWST lies generally in the anti-Sun (+earthHelio) direction
  const dot = ecl.x * earthHelio.x + ecl.y * earthHelio.y + ecl.z * earthHelio.z
  assert.ok(dot > 0)

  const webbEci = webbRotatingToEci(st.point, earthHelio)
  assert.ok(Math.abs(Math.hypot(webbEci.x, webbEci.y, webbEci.z) - st.range) < 1e-6)

  // Outer Solar System shell stays cleanly beyond JWST in both scale modes
  const jwstEnhanced = Math.hypot(
    ...Object.values(displayPosition(webbEci, false)),
  )
  const jwstTrue = Math.hypot(...Object.values(displayPosition(webbEci, true)))
  assert.ok(outerShellRadius(0.3, false) > jwstEnhanced)
  assert.ok(outerShellRadius(5.0, false) > outerShellRadius(0.3, false))
  assert.ok(outerShellRadius(0.3, true) > jwstTrue)
})

test('launch pins group co-located pads and keep the selected launch as primary', () => {
  const base = {
    provider: 'SpaceX',
    rocket: 'Falcon 9',
    place: 'Cape Canaveral, FL',
    pad: 'SLC-40',
    point: { lat: 28.5619, lon: -80.5772 },
    precision: 'MIN',
    status: 'Go',
    statusName: 'Go for Launch',
    statusId: 1,
    live: false,
    start: 0,
    end: 0,
    videos: [],
    events: [],
  }
  const missions = [
    { ...base, id: 'm1', name: 'First', net: 1000 },
    { ...base, id: 'm2', name: 'Second', net: 2000 },
    { ...base, id: 'm3', name: 'Done', net: 500, statusId: 3, status: 'Success' },
  ]
  const pins = groupLaunchPins(missions, 'm2', false)
  assert.equal(pins.length, 1)
  assert.equal(pins[0].count, 2)
  assert.equal(pins[0].primary.id, 'm2')
})

test('readCompressed falls back from .gz to .gz.bin on 404 or HTML fallback (Android AAPT2)', async () => {
  const { gzipSync } = await import('node:zlib')
  const { readCompressed } = await import('../src/compressed.ts')
  const payload = JSON.stringify({ ok: true, count: 42 })
  const gz = gzipSync(payload)
  const originalFetch = globalThis.fetch
  const requested = []
  try {
    globalThis.fetch = async (url) => {
      requested.push(url)
      if (url === '/solar/objects.gz') {
        return new Response('Not found', { status: 404 })
      }
      if (url === '/solar/objects.gz.bin') {
        return new Response(gz, {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        })
      }
      throw new Error('Unexpected URL: ' + url)
    }
    const text = await readCompressed('/solar/objects.gz')
    assert.equal(text, payload)
    assert.deepEqual(requested, ['/solar/objects.gz', '/solar/objects.gz.bin'])
  } finally {
    globalThis.fetch = originalFetch
  }
})
