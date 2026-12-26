import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { loadCompact, compactRow, indexLines } from '../src/universe/compact.ts'
import { searchDeepSky } from '../src/universe/search.ts'
import { cosmicRecord, compactFieldData, pickPoint } from '../src/universe/fields.ts'
import { cosmicWorldPosition, matchCosmic, voidOutline } from '../src/cosmos/catalog.ts'

function local(t) {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(readFileSync('public' + path)))
}

test('name lookup prioritizes exact results beyond the first page of partial matches', () => {
  const names = indexLines('Alpha 12\n'.repeat(150) + 'Alpha\nBeta\n', 152)
  assert.equal(names.row(151), 'Beta')
  assert.deepEqual(names.search('alpha', 1), [{ index: 150, score: 0 }])
  assert.throws(() => indexLines('Alpha\n', 2))
})

test('full compact fields and search agree on coordinates, classes, IDs and missing values', async (t) => {
  local(t)
  const stars = await loadCompact('starfield')
  assert.equal(stars.count, 2558653)
  const q = await loadCompact('quasarfield')
  assert.equal(q.count, 1021800)
  const { hits, failed } = await searchDeepSky('3C 273')
  assert.deepEqual(failed, [])
  assert.equal(hits[0].key, 'quasars')
  assert.equal(hits[0].object.subtype, 'Quasar')
  assert.match(hits[0].object.summary, /z 0\.158/)
  assert.ok(hits.some((h) => h.key === 'seti'))
  const first = await compactRow(stars, 0)
  assert.equal(first.name, 'HD 224701')
  assert.equal(first.id, '2')
  assert.equal((await searchDeepSky('AT-HYG 2')).hits[0].object.name, first.name)
  assert.match((await searchDeepSky('HIP 32349')).hits[0].object.name, /Sirius/)
  const faint = await compactRow(
    stars,
    stars.mag.findIndex((m) => m > 1100),
  )
  assert.ok(faint.mag > 11)
  const unknown = await compactRow(q, q.ly.indexOf(0))
  assert.equal(unknown.ly, undefined)
  assert.equal(unknown.redshift, undefined)
  const small = { ...stars, count: 75 }
  const { vertices, lookup } = compactFieldData(small, 'stars', 'all')
  assert.equal(new Set(lookup).size, 75)
  for (let i = 0; i < lookup.length; i++) {
    const row = await compactRow(stars, lookup[i])
    const pos = cosmicWorldPosition(cosmicRecord({ ...row, source: 'stars' }))
    assert.ok(pos.every((v, k) => Math.abs(v - vertices[8 * i + k]) < 0.00001))
  }
  const identity = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
  assert.equal(
    pickPoint(Float32Array.of(-1, 0, 0, 0, 0, 0), identity, 100, 100, 50, 50, 4, 3).index,
    1,
  )
})

test('Hand of God and its ATNF pulsar share an anchor and both designations resolve', () => {
  const hand = matchCosmic('hand of god')[0].object
  const pulsar = JSON.parse(gunzipSync(readFileSync('public/observatory/pulsars.gz'))).find(
    (r) => r.id === 'J1513-5908',
  )
  assert.deepEqual(
    cosmicWorldPosition(hand),
    cosmicWorldPosition(cosmicRecord({ ...pulsar, source: 'pulsars' })),
  )
  assert.equal(matchCosmic('MSH 15-52')[0].object, hand)
  assert.equal(matchCosmic('B1509-58')[0].object, hand)
})

test('SDSS VoidFinder wireframes preserve the maximal sphere radius before log projection', () => {
  const rows = JSON.parse(gunzipSync(readFileSync('public/observatory/voids.gz')))
  assert.equal(rows.length, 1159)
  assert.equal(new Set(rows.map((o) => o.id)).size, rows.length)
  assert.ok(
    rows.every(
      (o) => o.radiusLy > 0 && o.ly > o.radiusLy && o.ra >= 0 && o.ra < 360 && Math.abs(o.dec) <= 90,
    ),
  )
  const unproject = (v) => {
    const length = Math.hypot(...v)
    return Array.from(v, (x) => ((x / length) * (10 ** (length / 4.4) - 1)) / 1.4)
  }
  const obj = cosmicRecord({ ...rows[0], source: 'voids' })
  const mesh = voidOutline(obj)
  const center = unproject(cosmicWorldPosition(obj))
  assert.equal(mesh.length, 3 * 80 * 2 * 3)
  for (let i = 0; i < mesh.length; i += 3) {
    const v = unproject(mesh.subarray(i, i + 3))
    const radius = Math.hypot(...v.map((x, k) => x - center[k]))
    assert.ok(Math.abs(radius / obj.radiusLy - 1) < 0.0001)
  }
})

test('SDSS DR8 paths project around selectable midpoints with no inter-filament edges', async () => {
  const { filamentLines, fieldData } = await import('../src/universe/fields.ts')
  const rows = JSON.parse(gunzipSync(readFileSync('public/observatory/filaments.gz')))
  assert.equal(rows.length, 15421)
  const segments = filamentLines(rows)
  assert.equal(segments.length, (275599 - rows.length) * 6)
  assert.ok(segments.every(Number.isFinite))
  assert.equal(fieldData(rows, 'filaments', 'local').indices.length, 0)
  const { vertices, indices } = fieldData(rows, 'filaments', 'extragalactic')
  assert.equal(indices.length, rows.length)
  let start = 0
  for (const [i, row] of rows.entries()) {
    const n = row.spine.length / 3
    const offset = start + (Math.floor(n / 2) - 1) * 6 + 3
    assert.deepEqual(segments.slice(offset, offset + 3), vertices.slice(8 * i, 8 * i + 3))
    start += (n - 1) * 6
  }
  // Independent position check using the first galaxy in Tempel et al. Table A3.
  const [ra, dec, ly] = rows[6522].spine.slice(
    (175339 - 1 - rows.slice(0, 6522).reduce((n, r) => n + r.spine.length / 3, 0)) * 3,
  )
  const direction = (ra, dec, d) => {
    const a = (ra * Math.PI) / 180,
      b = (dec * Math.PI) / 180
    return [Math.cos(a) * Math.cos(b) * d, Math.sin(a) * Math.cos(b) * d, Math.sin(b) * d]
  }
  const galaxy = direction(251.16074, 28.222496, 308.5762)
  const point = direction(ra, dec, (ly * 0.7) / 3261560)
  const separation = Math.hypot(...point.map((v, i) => v - galaxy[i]))
  assert.ok(Math.abs(separation - 2.59754) < 0.001, String(separation))
  assert.equal(cosmicRecord({ ...rows[0], source: 'filaments' }).kind, 'Cosmic filament')
})

test('six Hubble Frontier Fields map pins resolve to finite north-up convergence rasters', () => {
  const rows = JSON.parse(gunzipSync(readFileSync('public/observatory/lensing.gz')))
  assert.equal(rows.length, 6)
  for (const row of rows) {
    const obj = cosmicRecord({ ...row, source: 'lensing' })
    assert.equal(obj.lens.id, row.id)
    assert.ok(obj.distanceLy > 1e9)
    const grid = JSON.parse(gunzipSync(readFileSync('public/observatory/lens-' + row.id + '.gz')))
    assert.equal(grid.length, 128 * 128)
    assert.ok(grid.every(Number.isFinite))
    assert.ok(Math.max(...grid) > 1)
    assert.ok(obj.lens.arcmin > 3 && obj.lens.arcmin < 5)
  }
})

test('compact scale filters keep the preview order and transfer only matching vertices', () => {
  const count = 35
  const field = {
    count,
    ra: Float32Array.from({ length: count }, (_, i) => i),
    dec: new Float32Array(count),
    mag: new Int16Array(count).fill(-32768),
    ly: Float32Array.from({ length: count }, (_, i) => [0, 2000, 100000, 100001][i % 4]),
  }
  for (const key of ['stars', 'quasars']) {
    const all = compactFieldData(field, key, 'all')
    assert.deepEqual([...all.lookup.slice(0, 6)], [0, 32, 1, 33, 2, 34])
    for (const [scale, distances] of Object.entries({
      local: [2000],
      milkyway: [2000, 100000],
      extragalactic: [100000, 100001],
    })) {
      const { lookup, vertices } = compactFieldData(field, key, scale)
      const indices = [...all.lookup.keys()].filter((i) => distances.includes(field.ly[all.lookup[i]]))
      assert.deepEqual([...lookup], indices.map((i) => all.lookup[i]))
      assert.deepEqual([...vertices], indices.flatMap((i) => [...all.vertices.slice(i * 8, i * 8 + 8)]))
      assert.equal(vertices.buffer.byteLength, indices.length * 32)
      assert.equal(lookup.buffer.byteLength, indices.length * 4)
    }
  }
  field.ly.fill(0)
  assert.equal(compactFieldData(field, 'stars', 'local').vertices.length, 0)
})
