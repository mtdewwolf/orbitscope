import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { encounterPlane, collisionProbability } from '../src/observatory/conjunction.ts'
import { encounterExample } from '../src/observatory/encounterExample.ts'
import { importEncounters } from '../src/observatory/screen.ts'
import { importReentries, groundTrack } from '../src/observatory/reentry.ts'

test('Gaussian disk integral matches the exact isotropic result across scales', () => {
  for (const radius of [0.00001, 0.01, 0.5, 1, 4, 50, 10000]) {
    const got = collisionProbability({ x: 0, y: 0, sigmaX: 1, sigmaY: 1 }, radius)
    assert.ok(Math.abs(got / -Math.expm1(-(radius ** 2) / 2) - 1) < 1e-10, String(got))
  }
  assert.throws(() => collisionProbability({ x: 0, y: 0, sigmaX: 1, sigmaY: 1 }, 0))
  assert.equal(collisionProbability({ x: 2000, y: 0, sigmaX: 1, sigmaY: 100 }, 20), 0)
})

// NASA CARA_Analysis_Tools / DistributedMatlab/ProbabilityOfCollision/UnitTests/Pc2D_Foster_UnitTest.m
test('independent inertial projection matches NASA CARA circular Omitron reference', () => {
  const state = (r, v, [a, b, c, d, e, f]) => ({
    position: r.map((x) => x * 1000),
    velocity: v.map((x) => x * 1000),
    covariance: [
      [a, b, c],
      [b, d, e],
      [c, e, f],
    ].map((row) => row.map((x) => x * 1e6)),
  })
  const first = state(
    [378.39559, 4305.721887, 5752.767554],
    [2.360800244, 5.580331936, -4.322349039],
    [
      44.5757544811362, 81.6751751052616, -67.8687662707124, 158.453402956163, -128.616921644857,
      105.490542562701,
    ],
  )
  const second = state(
    [374.5180598, 4307.560983, 5751.130418],
    [-5.388125081, -3.946827739, 3.322820358],
    [
      2.31067077720423, 1.69905293875632, -1.4170164577661, 1.24957388457206, -1.04174164279599,
      0.869260558223714,
    ],
  )
  for (const pair of [
    [first, second],
    [second, first],
  ]) {
    const p = collisionProbability(encounterPlane(...pair, 'inertial'), 20)
    assert.ok(Math.abs(p / 2.70601573490125e-5 - 1) < 1e-3, String(p))
  }
  assert.throws(() => encounterPlane(first, first, 'inertial'), /geometry/)
})

const object = (id, vy) => `OBJECT = OBJECT${id}
OBJECT_DESIGNATOR = ${id}
REF_FRAME = GCRF
X = 7000 [km]
Y = 0
Z = 0
X_DOT = 0
Y_DOT = ${vy} [km/s]
Z_DOT = 0
CR_R = 2 [m**2]
CT_R = 0
CT_T = 9
CN_R = 0
CN_T = 0
CN_N = 8`
const msg = `CCSDS_CDM_VERS = 1.0
TCA = 2025-12-01T00:00:00
COLLISION_PROBABILITY = 0.02
${object(1, 7)}
${object(2, -7)}`
test('CDM separates source Pc from computed Pc and rejects unsupported inputs', () => {
  const e = importEncounters(msg)[0].encounter
  assert.equal(e.radius, undefined)
  assert.equal(e.reported, 0.02)
  assert.equal(e.sigmaX, 2)
  assert.equal(e.sigmaY, 4)
  assert.equal(e.speed, 14000)
  for (const bad of ['CR_R = -2', 'CR_R = 2 [km**2]', 'CR_R = 2\nCR_R = 4', 'NOT_PRESENT = 2']) {
    assert.throws(() => importEncounters(msg.replace('CR_R = 2 [m**2]', bad)))
  }
  assert.throws(() => importEncounters(msg.replace('GCRF', 'ITRF')))
  assert.throws(() => importEncounters(msg.replace('2025-12-01', '2025-02-31')))
  assert.throws(() => importEncounters(msg.replace('OBJECT2', 'OBJECT1')))
  assert.throws(() => importEncounters(msg.replace('X = 7000', 'ORBIT_CENTER = MARS\nX = 7000')))
  const sample = encounterExample().encounter
  assert.equal(sample.radius, 20)
  assert.ok(Math.abs(collisionProbability(sample, 20) - 0.4202164) < 1e-6)
})

test('TIP imports keep the latest prediction per object, validate fields and normalize longitudes', () => {
  const base = {
    NORAD_CAT_ID: '40589',
    DECAY_EPOCH: '2015-04-22 19:00:00',
    WINDOW: '1',
    MSG_EPOCH: '2015-04-22 20:20:00',
    LAT: '26',
    LON: '359',
  }
  const earlier = { ...base, MSG_EPOCH: '2015-04-22 16:52:00', WINDOW: '120' }
  for (const list of [
    [base, earlier],
    [earlier, base],
  ]) {
    const rows = importReentries(JSON.stringify(list))
    assert.equal(rows.length, 1)
    assert.equal(rows[0].at, '2015-04-22T19:00:00.000Z')
    assert.equal(rows[0].reentry.windowMinutes, 1)
    assert.equal(rows[0].reentry.location.lon, -1)
  }
  for (const bad of [
    { WINDOW: null },
    { WINDOW: -1 },
    { DECAY_EPOCH: '2015-02-31 00:00:00' },
    { MSG_EPOCH: 'bad' },
  ]) {
    assert.throws(() => importReentries(JSON.stringify({ ...base, ...bad })))
  }
})

test('ground tracks cover both endpoints, refuse stale orbits and bound long-window sampling', () => {
  const sat = JSON.parse(gunzipSync(readFileSync('public/catalog.gz'))).find(
    (x) => x.NORAD_CAT_ID === 25544,
  )
  const center = Date.parse(sat.EPOCH + 'Z')
  const track = groundTrack(sat, center, 15)
  assert.equal(track.length, 181)
  assert.equal(track[0].at, center - 900000)
  assert.equal(track[90].at, center)
  assert.equal(track[180].at, center + 900000)
  assert.ok(track.every((s) => s.point && Math.abs(s.point.lat) < 90 && Math.abs(s.point.lon) <= 180))
  assert.equal(groundTrack(sat, center, 0).length, 1)
  assert.ok(groundTrack(sat, center, 1440 * 3).length <= 4321)
  assert.deepEqual(groundTrack(sat, center + 20 * 86400000, 15), [])
  assert.deepEqual(groundTrack(undefined, center, 15), [])
})
