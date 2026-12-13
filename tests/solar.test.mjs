import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { catalog } from '../src/solar/catalog.ts'
import { days, elements, state, trajectory } from '../src/solar/dynamics.ts'

const read = (file) =>
  gunzipSync(readFileSync(new URL('../public/solar/' + file + '.gz', import.meta.url))).toString()
const system = catalog(JSON.parse(read('objects')))
const t = days(Date.parse('2026-12-12T00:00:00Z'))

test('all catalog entries have valid orbits and every moon has a parent', () => {
  assert.equal(system.planets.length, 8)
  assert.equal(system.dwarfs.length, 5)
  assert.ok(system.moons.length >= 460 && system.comets.length >= 4095)
  for (const body of system.all) {
    if (body.kind === 'Star' || body.kind === 'Spacecraft') continue
    if (body.parent) assert.ok(system.all.some((p) => p.name === body.parent))
    const orbit = elements(body, t)
    const { speed, distance, point } = state(orbit)
    assert.ok(Number.isFinite(speed) && speed > 0, body.name)
    assert.ok(distance >= orbit.q - 1e-7, body.name)
    assert.ok(Math.abs(distance - Math.hypot(point.x, point.y, point.z)) < 1e-6)
    if (body.kind === 'Moon') assert.ok(distance > 1000)
    if (body.kind === 'Planet') assert.ok(Number.isFinite(state(elements(body, 36525)).distance))
  }
})

test('all asteroid data blocks align with the searchable index', () => {
  const index = read('names')
  let count = 0
  for (let pos = 0; pos < index.length; pos++) if (index[pos] === '\n') count++
  assert.equal(count + 1, system.minorCount)
  let rows = 0
  for (let i = 0; i < Math.ceil(system.minorCount / system.chunk); i++) {
    const block = read(i).split('\n')
    assert.equal(block.length, Math.min(system.chunk, system.minorCount - rows))
    for (const row of block) {
      const fields = row.split(' ').map(Number)
      fields[0] -= 51544.5
      const orbit = elements({ kind: 'Asteroid', elements: fields }, t)
      const position = state(orbit)
      assert.ok(orbit.q > 0 && Number.isFinite(position.speed) && Number.isFinite(position.point.x), row)
      rows++
    }
  }
  assert.equal(rows, system.minorCount)
})

test('Earth matches JPL Horizons within 0.0001 AU at J2000', () => {
  // Horizons, target 3, center 500@10, ecliptic vectors, JD 2451545.0 TDB.
  assert.equal(days(Date.UTC(2000, 0, 1, 12)), 0)
  const { point } = state(elements(system.map.get('Earth'), 0))
  assert.ok(
    Math.hypot(point.x + 0.177158784184, point.y - 0.967219352461, point.z + 0.000001139276) < 0.0001,
  )
})

test('closed, parabolic and escape paths pass through perihelion and only bound paths return', () => {
  for (const comet of [
    system.comets[0],
    system.comets.find((o) => o.elements[1] === 1),
    system.comets.find((o) => o.name.startsWith('3I/')),
  ]) {
    const tp = comet.elements[5]
    const orbit = elements(comet, tp)
    const { point, distance } = state(orbit)
    assert.ok(Math.abs(distance - orbit.q) < 1e-9)
    const path = trajectory(orbit, 120)
    const diff = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    assert.ok(diff(path[180], point) < 1e-7)
    if (orbit.e < 1) {
      assert.ok(diff(path[0], path.at(-1)) < 1e-4)
      assert.ok(diff(point, state(elements(comet, tp + orbit.period)).point) < 1e-7)
    } else {
      assert.equal(orbit.period, Infinity)
      assert.ok(diff(path[0], path.at(-1)) > 1)
      assert.ok(state(elements(comet, tp + 365)).distance > distance)
    }
  }
})

test('Webb uses the Horizons trajectory with a clear prediction boundary and no extrapolation', async () => {
  const { webbState, webbTrail, matchesWebb } = await import('../src/solar/webb.ts')
  const track = JSON.parse(read('webb'))
  const first = Date.parse(track.start)
  const last = Date.parse('2031-12-06T14:00Z')
  assert.equal(system.map.get('JWST').kind, 'Spacecraft')
  for (const q of [
    'JWST',
    'James Webb Telescope',
    'James Webb Space Telescope',
    'Webb',
    '50463',
    '2021-130A',
  ])
    assert.ok(matchesWebb(q))
  assert.ok(!matchesWebb('504'))
  assert.equal(webbState(track, first - 1), null)
  assert.equal(webbState(track, last + 1), null)
  assert.ok(webbState(track, last).predicted)
  assert.equal(webbState(track, Date.parse(track.prediction) - 1).predicted, false)
  assert.equal(webbState(track, Date.parse(track.prediction)).predicted, true)
  // JPL Horizons geocentric ecliptic vector on 2021-12-25 at 14:00 UTC.
  const initial = webbState(track, first)
  assert.ok(Math.abs(initial.range - Math.hypot(20936.265, 18399.813, -9616.27)) < 1)
  const now = webbState(track, Date.parse('2026-12-12T14:00Z'))
  assert.ok(now.range > 1600000 && now.range < 1800000)
  assert.equal(now.delay, now.range / 299792.458)
  const trail = webbTrail(track, now)
  assert.deepEqual(trail[0], now.point)
  assert.ok(trail.length >= 168 && trail.length <= 170)
  const mid = webbState(track, first + 1800000)
  assert.equal(mid.point.x, (track.rows[0][1] + track.rows[1][1]) / 2)
})
