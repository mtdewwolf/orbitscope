import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { archives, day, groups, topics } from '../src/observatory/catalog.ts'
import { calendar, skyBodies, ancient } from '../src/observatory/calculate.ts'
import { closest, scan } from '../src/observatory/traffic.ts'
import { solarList, radioRange } from '../src/observatory/guides.ts'
import { parseChannel } from '../src/observatory/feeds.ts'
import { catalog } from '../src/solar/catalog.ts'

const read = (key) =>
  JSON.parse(gunzipSync(readFileSync(new URL('../public/' + key + '.gz', import.meta.url))))
const load = (key) => read('observatory/' + key)
const location = { label: 'Dallas', lat: 32.78, lon: -96.8 }
const epoch = Date.parse('2024-04-01T00:00:00Z')

test('observatory navigation covers every section and archives have stable unique identifiers', () => {
  assert.deepEqual(groups.flatMap((g) => g[1]).sort(), Object.keys(topics).sort())
  for (const key of Object.keys(archives)) {
    const rows = load(key)
    assert.ok(rows.length, key)
    if (key.startsWith('rover')) {
      assert.ok(rows.length > 500)
      assert.ok(
        rows.every(([sol, x, y, d]) => sol >= 0 && Number.isFinite(x) && Number.isFinite(y) && d >= 0),
      )
      continue
    }
    assert.equal(new Set(rows.map((x) => x.id)).size, rows.length, key)
    assert.ok(
      rows.every(
        (x) =>
          x.id &&
          x.name &&
          x.kind &&
          (!x.at || Number.isFinite(Date.parse(x.at))) &&
          (!x.end || Number.isFinite(Date.parse(x.end))),
      ),
      key,
    )
    assert.ok(
      rows.every(
        (x) =>
          Math.abs(x.lat ?? 0) <= 90 &&
          Math.abs(x.lon ?? 0) <= 180 &&
          Math.abs(x.dec ?? 0) <= 90 &&
          (x.ra ?? 0) >= 0 &&
          (x.ra ?? 0) <= 360,
      ),
      key,
    )
  }
  assert.equal(load('bright').length, 3000)
})
test('topocentric calendar and sky agree on the April 2024 Dallas eclipse', () => {
  const events = calendar(epoch, location)
  const local = events.find((x) => x.kind === 'Local eclipse')
  assert.match(local.at, /^2024-04-08T18:4/)
  assert.match(local.name, /total/i)
  assert.ok(events.some((x) => x.kind === 'Transit'))
  assert.ok(events.some((x) => x.kind === 'Meteor shower' && x.info.includes('Halley')))
  const sky = skyBodies(Date.parse(local.at), location)
  assert.ok(sky[0].altitude > 60)
  assert.ok(Math.abs(sky[0].altitude - sky[1].altitude) < 0.1)
  assert.equal(ancient().length, 40)
})
test('Earth traffic uses the selected objects and a bounded time window', () => {
  const entries = read('catalog').filter((x) => [25544, 20580].includes(x.NORAD_CAT_ID))
  assert.equal(entries.length, 2)
  const t = Date.parse(entries[0].EPOCH + 'Z')
  assert.equal(closest(entries[0], entries[0], t).km, 0)
  const rows = scan(entries, [25544, 20580], t)
  const pairs = rows.filter((x) => x.kind === 'Approach')
  assert.equal(pairs.length, 1)
  assert.ok(Date.parse(pairs[0].at) >= t && Date.parse(pairs[0].at) <= t + day)
  assert.equal(
    rows[0].series.flat().reduce((a, b) => a + b, 0),
    2,
  )
  assert.equal(scan(entries, [25544], t).filter((x) => x.kind === 'Approach').length, 0)
})
test('signal times use Earth-relative distances and lunar elements in km', () => {
  const rows = solarList(catalog(read('solar/objects')), null, epoch)
  const delay = (name) => rows.find((x) => x.name === name).ly * 31557600
  assert.equal(delay('Earth'), 0)
  assert.ok(delay('Moon') > 1 && delay('Moon') < 1.5)
  assert.ok(delay('Sun') > 480 && delay('Sun') < 520)
  assert.equal(radioRange(Date.parse('1974-11-16')), 0)
  assert.ok(rows.some((r) => r.kind === 'Interstellar'))
})
test('saved weather, spaceflight and impact feeds decode into usable records', () => {
  for (const key of [
    'kp',
    'wind',
    'mag',
    'spots',
    'protons',
    'sw',
    'flares',
    'flare',
    'people',
    'sent',
    'fire',
    'aurora',
  ]) {
    const rows = parseChannel(key, load(key))
    assert.ok(rows.length > 0, key)
    assert.ok(
      rows.every(
        (x) => x.id && x.name && !x.name.includes('NaN') && (!x.at || Number.isFinite(Date.parse(x.at))),
      ),
      key,
    )
    assert.equal(new Set(rows.map((x) => x.id)).size, rows.length, key)
  }
  assert.equal(parseChannel('wind', load('wind')).length, 2)
  assert.ok(parseChannel('aurora', load('aurora'))[0].series.length >= 64000)
  assert.equal(
    parseChannel('fire', JSON.stringify({ data: [['2020-01-01 01:02:03', 1, 2, 3, 'S', 4, 'W']] }))[0]
      .lon,
    -4,
  )
})

test('aurora texture maps signed latitudes and wraps longitude at the date line', async () => {
  const { ovalTexture } = await import('../src/observatory/aurora.ts')
  const map = ovalTexture([
    [180, 90, 32],
    [0, -90, 30],
    [359, 5, 55],
    [30, 0, 1],
  ])
  assert.ok(map[1] > 0)
  assert.ok(map[4 * (360 * 180 + 180) + 1] > 0)
  assert.ok(map[4 * (360 * 85 + 179) + 1] > 0)
  assert.equal(map[4 * (360 * 90 + 210) + 1], 0)
})
