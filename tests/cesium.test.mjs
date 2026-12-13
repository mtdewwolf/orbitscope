import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { initSync } from 'cesium-rs'
import {
  applyNdcShift,
  eciToEcefMeters,
  isOccludedByEarth,
  julianDate,
  projectEcef,
  WGS84_RADIUS,
  wrapEngine,
} from '../src/cesiumMath.ts'

const wasmBytes = readFileSync(
  new URL('../node_modules/cesium-rs/dist/cesium_rs_bg.wasm', import.meta.url),
)
const engine = wrapEngine(initSync({ module: wasmBytes }))

test('cesium-rs WASM builds WGS84 globe, graticule, and starfield meshes', () => {
  const globe = engine.globe(32, 64)
  assert.equal(globe.vertices.length, 33 * 65 * 8)
  assert.equal(globe.indices.length, 32 * 64 * 6)
  // North pole vertex should sit near +polar radius along +Z
  assert.ok(globe.vertices[2] > 6.35e6 && globe.vertices[2] < 6.36e6)

  const graticule = engine.graticule(30)
  assert.ok(graticule.length > 0 && graticule.length % 6 === 0)

  const stars = engine.stars(500, 7)
  assert.equal(stars.length, 500 * 4)
})

test('cesium-rs converts Cape Canaveral LLH to WGS84 ECEF and back accurately', () => {
  const lon = (-80.5772 * Math.PI) / 180
  const lat = (28.5619 * Math.PI) / 180
  const [x, y, z] = engine.toCartesian(lon, lat, 120)
  const radius = Math.hypot(x, y, z)
  assert.ok(radius > 6.36e6 && radius < 6.38e6)
  const llh = engine.toCartographic(x, y, z)
  assert.ok(llh)
  assert.ok(Math.abs(llh.longitude - lon) < 1e-6)
  assert.ok(Math.abs(llh.latitude - lat) < 1e-6)
})

test('cesium-rs camera_look_at projects focused surface point to viewport center and honors NDC shift', () => {
  const lon = 0
  const lat = 0
  const frame = engine.lookAt({
    lon,
    lat,
    height: 0,
    heading: 0,
    pitch: -Math.PI / 2,
    range: 2e7,
    fovY: (46 * Math.PI) / 180,
    aspect: 16 / 9,
    near: 10000,
    far: 1e8,
  })
  const [x, y, z] = engine.toCartesian(lon, lat, 0)
  const center = projectEcef(frame.viewProjection, x, y, z, 1440, 900)
  assert.ok(center)
  assert.ok(Math.abs(center.x - 720) < 1.5)
  assert.ok(Math.abs(center.y - 450) < 1.5)

  const shiftedVp = applyNdcShift(frame.viewProjection, 0.2, 0)
  const shifted = projectEcef(shiftedVp, x, y, z, 1440, 900)
  assert.ok(shifted)
  assert.ok(Math.abs(shifted.x - (720 + 0.2 * 720)) < 1.5)

  // Point on far side of Earth should be detected as occluded
  assert.equal(isOccludedByEarth(frame.eye, [-x * 1.1, 0, 0]), true)
  assert.equal(isOccludedByEarth(frame.eye, [x * 1.1, 0, 0]), false)
})

test('cesium-rs solar direction and ECI-to-ECEF conversion return unit/scaled vectors', () => {
  const jd = julianDate(Date.UTC(2026, 5, 21, 12, 0, 0))
  const sun = engine.sun(jd)
  const len = Math.hypot(...sun.direction)
  assert.ok(Math.abs(len - 1) < 1e-5)
  // June solstice sun should be near +23.4° north latitude
  assert.ok((sun.latitude * 180) / Math.PI > 22 && (sun.latitude * 180) / Math.PI < 24.5)

  const ecef = eciToEcefMeters({ x: 1, y: 0, z: 0 }, Math.PI / 2)
  assert.ok(Math.abs(ecef[0]) < 1e-3)
  assert.ok(Math.abs(ecef[1] + WGS84_RADIUS) < 1e-3)
  assert.equal(ecef[2], 0)
})
