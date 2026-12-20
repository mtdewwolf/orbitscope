import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { atScale, scaleFor, localZoom, bounds, centerWeight, home } from '../src/universe/navigation.ts'
import { telemetryTrack, flightModel, sample } from '../src/universe/flight.ts'
import { orbitGeometry, orbitSample } from '../src/universe/orbiters.ts'
import { parseSchedule, visitAt } from '../src/observatory/schedule.ts'
import { screen, importEncounters } from '../src/observatory/screen.ts'
import { beam, solarFront, belts } from '../src/universe/reports.ts'
import { fieldData, pickPoint, cosmicRecord } from '../src/universe/fields.ts'
import { parseChannel } from '../src/observatory/feeds.ts'

const archive = (name) =>
  JSON.parse(gunzipSync(readFileSync(new URL('../public/' + name + '.gz', import.meta.url))))
test('universe zoom is invertible across the full Earth–Sol–cosmos route', () => {
  for (let s = bounds.min; s <= bounds.max; s += 0.005) {
    const frame = atScale(s)
    assert.ok(Math.abs(scaleFor(frame, localZoom(frame, s)) - s) < 1e-10)
  }
  for (const [frame, s] of Object.entries(home)) assert.equal(atScale(s), frame)
  assert.equal(atScale(3.0001), 'earth')
  assert.equal(atScale(-2.5001), 'cosmos')
  assert.equal(centerWeight(1), 0)
  assert.equal(centerWeight(4), 1)
})
test('field picking, scale cuts, and host systems preserve catalog identity', () => {
  const rows = [{}, { ra: 0, dec: 0, ly: 100 }, { ra: 3, dec: 40 }]
  const local = fieldData(rows, 'stars', 'local')
  assert.deepEqual(local.indices, [1])
  assert.deepEqual(fieldData(rows, 'stars', 'all').indices, [1, 2])
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  assert.equal(pickPoint(new Float32Array(8), identity, 200, 100, 100, 50, 3).index, 0)
  assert.equal(pickPoint(new Float32Array(8), identity, 200, 100, 108, 50, 3).index, -1)
  const planets = archive('observatory/worlds').filter((r) => r.host === 'TRAPPIST-1')
  const record = cosmicRecord({ ...planets[0], source: 'worlds' }, planets)
  assert.equal(record.planets.length, 7)
  assert.ok(record.planets.every((x) => x.periodDays > 0))
  const distant = fieldData(archive('observatory/ngc'), 'ngc', 'extragalactic')
  assert.ok(distant.indices.length > 9000)
  assert.ok(distant.vertices.every(Number.isFinite))
})
test('flight import validates time ordering and interpolates across the antimeridian', () => {
  const a = { seconds: 0, lon: 179, lat: 1, km: 0 },
    b = { seconds: 5, lon: -179, lat: 2, km: 12 }
  const track = telemetryTrack([a, b], 'id')
  assert.equal(sample(track.points, 2.5).lon, -180)
  assert.equal(sample(track.points, 5).km, 12)
  assert.equal(sample(track.points, 6), undefined)
  assert.throws(() => telemetryTrack([a, a], 'id'))
  assert.throws(() => telemetryTrack([a, { ...b, lat: 91 }], 'id'))
  const model = flightModel({
    id: 'a',
    net: 1,
    rocket: 'Falcon 9',
    point: a,
    events: [{ title: 'MECO', seconds: 165 }],
  })
  assert.equal(model.model, true)
  assert.equal(model.booster[0].seconds, 165)
  assert.equal(model.booster.at(-1).km, 0)
})
test('body-fixed orbiter positions honor the Horizons interval and coordinate axes', () => {
  const data = archive('solar/orbiters')
  assert.equal(data.length, 3)
  for (const track of data) {
    const [start, lon, lat] = track.points[0]
    const p = orbitSample(track, start)
    assert.ok(Math.abs(p.lon - lon) < 1e-5 && Math.abs(p.lat - lat) < 1e-5)
    assert.equal(orbitSample(track, start - 1), undefined)
    assert.equal(orbitSample(track, track.points.at(-1)[0] + 1), undefined)
    const g = orbitGeometry(track, start + 7200000, [0, 0, 0], 1)
    assert.ok(Math.hypot(...g.marker) > 1)
    assert.ok(g.path.every(Number.isFinite))
  }
  assert.ok(data.find((x) => x.key === 'MRO').points[0][1] < 0)
})
test('report layers use finite coordinates and bound their models by time', () => {
  assert.ok(belts().every((b) => b.every(Number.isFinite)))
  const north = beam({ lon: 0, lat: 0, az: 0, el: 0 })
  assert.equal(north[2], 1)
  const row = { speed: 500, width: 40, az: 0, el: 0, at: '2026-12-15T00:00:00Z' }
  const t = Date.parse(row.at)
  assert.equal(solarFront(row, t - 1, 0), undefined)
  const first = solarFront(row, t + 3600000, 0)[0]
  assert.ok(Math.abs(Math.hypot(first.x, first.y, first.z) - (500 * 3600) / 149597870.7) < 1e-6)
  assert.equal(solarFront(row, t + 6 * 86400000, 0), undefined)
  assert.equal(parseChannel('neutrons', JSON.stringify([[row.at, 96.32]]))[0].points[0], 96.32)
})
test('Webb schedule changes visits at the exact end time', () => {
  const line =
    '999:11:1'.padEnd(58) +
    '2026-12-14T01:11:00Z  00/01:37:06  ' +
    'MIRI Imaging'.padEnd(52) +
    'Wolf-1516'.padEnd(33) +
    'Star'
  const rows = parseSchedule('Visit Information\n' + line)
  assert.equal(visitAt(rows, Date.parse(rows[0].at)).name, 'Wolf-1516')
  assert.equal(visitAt(rows, Date.parse('2026-12-14T02:48:06Z')), undefined)
})
test('screening groups identical orbits, refines nearby pairs and separates reported probabilities', () => {
  const sat = archive('catalog').find((s) => s.NORAD_CAT_ID === 25544)
  const t = Date.parse(sat.EPOCH + 'Z')
  const results = screen(
    [
      sat,
      { ...sat, NORAD_CAT_ID: 1 },
      { ...sat, NORAD_CAT_ID: 2, MEAN_ANOMALY: +sat.MEAN_ANOMALY + 0.01 },
    ],
    t,
    1,
  )
  assert.equal(results.length, 2)
  assert.ok(results[1].separation > 0 && results[1].separation < 2)
  assert.ok(Date.parse(results[1].at) >= t && Date.parse(results[1].at) <= t + 30000)
  const row = { TCA: new Date(t).toISOString(), SAT_1_ID: 1, SAT_2_ID: 2, PC: 0.01 }
  assert.match(importEncounters(JSON.stringify(row))[0].info, /1.000%/)
  assert.throws(() => importEncounters(JSON.stringify({ ...row, PC: 5 })))
})
test('mission feeds retain true zero values and never invent missing spacecraft status', () => {
  const status = { id: 'JWST', at: '2026-12-19T00:00:00Z', fuelKg: 0, ra: 10, dec: 0 }
  const reports = parseChannel(
    'telemetry',
    JSON.stringify([status, { ...status, at: 'invalid' }, { id: 'VGR1', at: status.at, powerW: -1 }]),
  )
  assert.equal(reports.length, 1)
  assert.equal(reports[0].target, 'JWST')
  assert.match(reports[0].info, /0 kg propellant/)
  assert.equal(reports[0].dec, 0)
  assert.doesNotMatch(reports[0].info, /available/)
})
