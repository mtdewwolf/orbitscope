import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { propagate } from 'satellite.js'
import { body, debrisDefaults, telemetry, position, displayPosition } from '../src/orbits.ts'
import { interpolate } from '../src/orbitField.ts'
import { classifications, matchDebris, parseElements } from '../scripts/earth.ts'

const entries = JSON.parse(gunzipSync(readFileSync(new URL('../public/debris.gz', import.meta.url))))
test('the debris snapshot has unique NORAD IDs and both object classes', () => {
  const fragments = entries.filter((o) => o.OBJECT_TYPE === 'DEB')
  const rockets = entries.filter((o) => o.OBJECT_TYPE === 'R/B')
  assert.ok(fragments.length > 10000 && rockets.length > 2000)
  assert.equal(fragments.length + rockets.length, entries.length)
  assert.equal(new Set(entries.map((o) => o.NORAD_CAT_ID)).size, entries.length)
})

test('classification excludes payloads, decayed and non-Earth objects and keeps the latest elements', () => {
  const types = classifications(`NORAD_CAT_ID,OBJECT_TYPE,ORBIT_CENTER,DECAY_DATE,LAUNCH_DATE
101,DEB,EA,,2001-01-01
102,R/B,EA,,2003-01-01
103,PAY,EA,,2001-01-01
104,DEB,EA,2002-01-01,2001-01-01
105,R/B,SU,,2003-01-01`)
  const rows = [101, 102, 103, 104, 105, 106].map((id) => ({ NORAD_CAT_ID: id, EPOCH: '2025-01-01' }))
  const result = matchDebris(types, [{ NORAD_CAT_ID: 101, EPOCH: '2026-01-01' }, ...rows])
  assert.deepEqual(
    result.map((o) => [o.NORAD_CAT_ID, o.OBJECT_TYPE, o.LAUNCH_DATE, o.EPOCH]),
    [
      [101, 'DEB', '2001-01-01', '2026-01-01'],
      [102, 'R/B', '2003-01-01', '2025-01-01'],
    ],
  )
})
test('CSV elements preserve quoted names, six-digit IDs and SGP4 positions', () => {
  const o = { ...entries[0], OBJECT_NAME: 'DEB, TEST', NORAD_CAT_ID: 100001 }
  const csv =
    Object.keys(o).join(',') +
    '\r\n' +
    Object.values(o)
      .map((v) => JSON.stringify(v))
      .join(',')
  const [parsed] = parseElements(csv)
  assert.equal(parsed.OBJECT_NAME, o.OBJECT_NAME)
  assert.equal(parsed.NORAD_CAT_ID, 100001)
  const t = Date.parse(o.EPOCH + 'Z')
  assert.deepEqual(telemetry(body(parsed), t), telemetry(body(o), t))
  assert.throws(() => parseElements('OBJECT_NAME,NORAD_CAT_ID\nDEB,1'))
})
test('debris field agrees with individually tracked positions across the sampling interval', () => {
  for (const track of debrisDefaults) {
    const obj = body(entries.find((entry) => entry.NORAD_CAT_ID === track.id))
    const start = Date.parse(obj.entry.EPOCH + 'Z')
    const frame = (time) => {
      const { position: p, velocity: v } = propagate(obj.rec, new Date(time))
      return { time, points: new Float32Array([p.x, p.y, p.z, v.x, v.y, v.z]) }
    }
    const a = frame(start),
      b = frame(start + 180000)
    for (const offset of [0, 45000, 90000, 135000, 180000]) {
      const time = start + offset
      const p = displayPosition(interpolate(a, b, time)(0), true),
        q = position(obj, time, true)
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) * 6371 < 0.1)
    }
    assert.equal(interpolate(a, { ...b, points: new Float32Array(6) }, start)(0), null)
  }
})
