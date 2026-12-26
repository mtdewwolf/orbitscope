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

// Run catalog-specific assertions while each large archive is already decoded.
const checkCatalog = {
  stars(rows) {
    assert.ok(rows.length > 300000)
    assert.ok(rows.some((x) => x.name === 'Sirius' && x.ly > 8 && x.ly < 9))
  },
  quasars(rows) {
    assert.equal(rows.length, 100000)
    assert.ok(rows.every((x) => x.redshift > 0 && x.ly > 1e6))
  },
  clusters(rows) {
    assert.ok(rows.length > 2000)
    assert.ok(rows.every((x) => x.kind === 'Galaxy cluster' && x.redshift > 0 && x.ly > 1e5))
  },
  seti(rows) {
    assert.equal(rows.length, 698)
    assert.ok(
      rows.every((x) => x.kind === 'SETI target' && x.url === 'https://seti.berkeley.edu/exotica'),
    )
  },
}

test('observatory navigation covers every section and archives have stable unique identifiers', () => {
  assert.deepEqual(groups.flatMap((g) => g[1]).sort(), Object.keys(topics).sort())
  for (const key of Object.keys(checkCatalog)) assert.ok(Object.hasOwn(archives, key), key)
  for (const key of Object.keys(archives)) {
    const rows = load(key)
    assert.ok(rows.length, key)
    checkCatalog[key]?.(rows)
    if (key.startsWith('rover')) {
      assert.ok(rows.length > 500)
      assert.ok(
        rows.every(
          ([sol, x, y, d]) => sol >= 0 && Number.isFinite(x) && Number.isFinite(y) && d >= 0,
        ),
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
    if (key === 'wind') assert.equal(rows.length, 2)
    if (key === 'aurora') assert.ok(rows[0].series.length >= 64000)
    assert.ok(
      rows.every(
        (x) =>
          x.id && x.name && !x.name.includes('NaN') && (!x.at || Number.isFinite(Date.parse(x.at))),
      ),
      key,
    )
    assert.equal(new Set(rows.map((x) => x.id)).size, rows.length, key)
  }
  assert.equal(
    parseChannel('fire', JSON.stringify({ data: [['2020-01-01 01:02:03', 1, 2, 3, 'S', 4, 'W']] }))[0]
      .lon,
    -4,
  )
})

test('GCN circulars distinguish transient event types', () => {
  const kinds = parseChannel(
    'gcn',
    JSON.stringify([
      { id: '1', title: 'LIGO/Virgo candidate GW241231' },
      { id: '2', title: 'CHIME/FRB detection of FRB 20261219A' },
      { id: '3', title: 'IceCube neutrino candidate' },
      { id: '4', title: 'GRB 261219A: Swift detection' },
      { id: '5', title: 'Supernova SN 2026abc in NGC 1234' },
    ]),
  ).map((x) => x.kind)
  assert.deepEqual(kinds, ['Gravity', 'Fast radio burst', 'Neutrino', 'Gamma-ray burst', 'Supernova'])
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

test('GraceDB reports exclude exercises and keep creation times, significance and retractions', () => {
  const archived = parseChannel('grace', load('grace'))
  assert.ok(archived.length && archived.every((x) => x.id.startsWith('S')))
  const base = { category: 'Production', created: '2025-11-01 00:15:23 UTC', labels: [], far: 1e-12 }
  const rows = parseChannel(
    'grace',
    JSON.stringify({
      superevents: [
        { ...base, superevent_id: 'MS251101a', category: 'MDC' },
        { ...base, superevent_id: 'S251101a', category: 'Test' },
        { ...base, superevent_id: 'S251101b', labels: ['LOW_SIGNIF_PRELIM_SENT'] },
        { ...base, superevent_id: 'S251101c', labels: ['RETRACTED'] },
        { ...base, superevent_id: 'S251101d', created: '2025-11-01 12:34:56 UTC' },
      ],
    }),
  )
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['GW candidate', 'Low significance', 'Retracted'],
  )
  assert.equal(rows[0].at, '2025-11-01T12:34:56.000Z')
  assert.equal(rows[0].quality, 'Candidate')
  assert.equal(rows[2].quality, 'Reported')
})

test('biosignature evidence distinguishes claims from habitability and links to real targets', async () => {
 const {biosignatures}=await import('../src/observatory/biosignatures.ts')
 const worlds=load('worlds')
 assert.equal(biosignatures.length,6)
 for(const row of biosignatures){
   assert.ok(row.studies.length>0)
   assert.ok(row.studies.every(s=>s.year>=2017 && s.url.startsWith('https://') && s.result))
   if(row.target.startsWith('worlds:'))assert.ok(worlds.some(x=>x.id===row.target.slice(7)))
   else assert.ok(['Venus','Mars','Europa','Enceladus'].includes(row.target))
 }
 assert.equal(biosignatures.filter(x=>x.kind==='Disputed signal').length,2)
})

test('SOCRATES, impending decay, and Europe PMC biosignature snapshots parse cleanly', () => {
  const socrates = parseChannel('socrates', load('socrates'))
  assert.equal(socrates.length, 50)
  assert.equal(new Set(socrates.map((x) => x.id)).size, socrates.length)
  assert.ok(
    socrates.every(
      (x) =>
        x.kind === 'SOCRATES screen' &&
        x.quality === 'Forecast' &&
        x.target?.startsWith('sat:') &&
        x.target.split(':').length === 3 &&
        Number.isFinite(Date.parse(x.at)) &&
        x.info.includes('not measured CDM covariance'),
    ),
  )

  const decays = parseChannel('decays', load('decays'))
  assert.ok(decays.length >= 5)
  assert.equal(new Set(decays.map((x) => x.id)).size, decays.length)
  const timed = decays.filter((x) => x.reentry)
  const untimed = decays.filter((x) => !x.reentry)
  assert.ok(timed.length > 0 && untimed.length > 0)
  assert.ok(
    timed.every(
      (x) =>
        x.kind === 'Impending decay' &&
        Number.isFinite(Date.parse(x.at)) &&
        x.reentry.windowMinutes == null &&
        x.info.includes('no official TIP uncertainty window'),
    ),
  )
  assert.ok(untimed.every((x) => !x.at && x.target?.startsWith('sat:')))

  const biolit = parseChannel('biolit', load('biolit'))
  assert.ok(biolit.length >= 20)
  assert.equal(new Set(biolit.map((x) => x.id)).size, biolit.length)
  assert.ok(biolit.some((x) => x.kind === 'Peer-reviewed study' && x.quality === 'Reported'))
  assert.ok(biolit.some((x) => x.kind === 'Preprint' && x.quality === 'Candidate'))
  assert.ok(biolit.every((x) => !/<[^>]+>/.test(x.name) && x.url?.startsWith('https://')))
})

test('GraceDB alert evaluation fires on fresh Production events and ignores retracted, stale, future, and fallback inputs', async () => {
  const { evaluateActivityAlerts } = await import('../src/observatory/reminders.ts')
  const now = Date.parse('2026-12-19T22:00:00Z')
  const build = (events) =>
    parseChannel('grace', JSON.stringify({ superevents: events })).map((row) => ({
      ...row,
      source: 'grace',
    }))

  const seen = new Map()
  const archived = build([
    {
      superevent_id: 'S251118cm',
      category: 'Production',
      created: '2025-11-18 12:41:31 UTC',
      labels: ['LOW_SIGNIF_PRELIM_SENT'],
      far: 5.9e-6,
    },
  ])
  // Fallback snapshot must not fire or initialize seen
  assert.deepEqual(evaluateActivityAlerts(['grace'], archived, ['grace'], seen, now), [])
  assert.equal(seen.has('grace'), false)

  // First live poll sets baseline silently
  assert.deepEqual(evaluateActivityAlerts(['grace'], archived, [], seen, now), [])
  assert.equal(seen.get('grace'), '2025-11-18T12:41:31.000Z')

  // Future-dated event is ignored and must not poison seen
  const future = build([
    {
      superevent_id: 'S261219zz',
      category: 'Production',
      created: '2026-12-19 22:15:00 UTC',
      labels: [],
      far: 1e-11,
    },
    {
      superevent_id: 'S251118cm',
      category: 'Production',
      created: '2025-11-18 12:41:31 UTC',
      labels: [],
      far: 5.9e-6,
    },
  ])
  assert.deepEqual(evaluateActivityAlerts(['grace'], future, [], seen, now), [])
  assert.equal(seen.get('grace'), '2025-11-18T12:41:31.000Z')

  // Fresh retracted event does not alert
  const retracted = build([
    {
      superevent_id: 'S261219a',
      category: 'Production',
      created: '2026-12-19 21:55:00 UTC',
      labels: ['RETRACTED'],
      far: 1e-9,
    },
    {
      superevent_id: 'S251118cm',
      category: 'Production',
      created: '2025-11-18 12:41:31 UTC',
      labels: [],
      far: 5.9e-6,
    },
  ])
  assert.deepEqual(evaluateActivityAlerts(['grace'], retracted, [], seen, now), [])

  // Stale (>6h) event advances baseline silently
  const stale = build([
    {
      superevent_id: 'S261219b',
      category: 'Production',
      created: '2026-12-19 14:00:00 UTC',
      labels: [],
      far: 1e-10,
    },
  ])
  assert.deepEqual(evaluateActivityAlerts(['grace'], stale, [], seen, now), [])
  assert.equal(seen.get('grace'), '2026-12-19T14:00:00.000Z')

  // Fresh Production candidate (with fractional seconds) fires once
  const fresh = build([
    {
      superevent_id: 'S261219c',
      category: 'Production',
      created: '2026-12-19 21:50:12.250 UTC',
      labels: ['EM_READY'],
      far: 2.5e-12,
    },
  ])
  const alerts = evaluateActivityAlerts(['grace'], fresh, [], seen, now)
  assert.equal(alerts.length, 1)
  assert.match(alerts[0], /GraceDB S261219c/)
  assert.match(alerts[0], /2\.50e-12 Hz/)
  // Duplicate poll does not re-fire
  assert.deepEqual(evaluateActivityAlerts(['grace'], fresh, [], seen, now), [])

  // Newer fresh low-significance candidate fires with explicit label
  const lowSignif = build([
    {
      superevent_id: 'S261219d',
      category: 'Production',
      created: '2026-12-19 21:58:00 UTC',
      labels: ['LOW_SIGNIF_PRELIM_SENT'],
      far: 8e-6,
    },
  ])
  const lowAlerts = evaluateActivityAlerts(['grace'], lowSignif, [], seen, now)
  assert.equal(lowAlerts.length, 1)
  assert.match(lowAlerts[0], /GraceDB S261219d/)
  assert.match(lowAlerts[0], /low significance/)
})
