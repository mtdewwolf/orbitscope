import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { body, defaults, orbit, position, telemetry } from '../src/orbits.ts'

const catalog = JSON.parse(gunzipSync(readFileSync(new URL('../public/catalog.gz', import.meta.url))))
const iss = body(catalog.find((entry) => entry.NORAD_CAT_ID === 25544))
const epoch = Date.parse(iss.entry.EPOCH + 'Z')
const length = ({ x, y, z }) => Math.hypot(x, y, z)

test('the saved catalog supports all default tracks at its epoch', () => {
  for (const track of defaults) {
    const obj = body(catalog.find((entry) => entry.NORAD_CAT_ID === track.id))
    const data = telemetry(obj, epoch)
    assert.ok(data.altitude > 200 && data.altitude < 1200)
    assert.ok(data.speed > 7 && data.speed < 8)
    assert.ok(Math.abs(data.lat) <= 90 && Math.abs(data.lon) <= 180)
  }
})

test('ISS passes the opposite hemisphere and returns after one orbit', () => {
  const start = position(iss, epoch, true)
  const alignment = (p) => (start.x * p.x + start.y * p.y + start.z * p.z) / (length(start) * length(p))
  assert.ok(iss.period / 60000 > 90 && iss.period / 60000 < 95)
  assert.ok(alignment(position(iss, epoch + iss.period / 2, true)) < -0.99)
  assert.ok(alignment(position(iss, epoch + iss.period, true)) > 0.99)
})

test('both distance modes place the marker on the path and preserve direction', () => {
  const real = position(iss, epoch, true)
  const enhanced = position(iss, epoch, false)
  assert.ok(length(real) > 1.05 && length(real) < 1.08)
  assert.ok(length(enhanced) > length(real))
  for (const key of ['x', 'y', 'z'])
    assert.ok(Math.abs(real[key] / length(real) - enhanced[key] / length(enhanced)) < 1e-12)
  for (const mode of [false, true]) {
    const curve = orbit(iss, epoch, mode)
    assert.deepEqual(curve[Math.floor(curve.length / 2)], position(iss, epoch, mode))
  }
})
