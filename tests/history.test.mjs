import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { body, isStarlink } from '../src/orbits.ts'
import { catalog } from '../src/solar/catalog.ts'
import { launchHistory, minorHistory, profile, solarHistory } from '../src/history/records.ts'

const read = (path) =>
  gunzipSync(readFileSync(new URL('../public/' + path + '.gz', import.meta.url))).toString()
const data = (path) => JSON.parse(read(path))
const planets = catalog(data('solar/objects'))
const discoveries = data('history/solar')
const launches = data('history/earth')
const entries = [...data('catalog'), ...data('debris')]
const find = (id) => body(entries.find((e) => e.NORAD_CAT_ID === id))

test('launch archive matches the international ID and launch date of each catalog entry', () => {
  for (const entry of entries) {
    const [designator, date, site] = launches[entry.NORAD_CAT_ID]
    assert.equal(designator, entry.OBJECT_ID)
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/)
    if (entry.LAUNCH_DATE) assert.equal(date, entry.LAUNCH_DATE)
    assert.ok(site)
  }
  const iss = find(25544)
  assert.match(launchHistory(iss, launches).events[0].join(' '), /Nov 20, 1998.*Zarya.*Baikonur/)
  assert.match(profile(iss).fact, /sunrises/)
  const mismatch = launchHistory(iss, { 25544: ['unrelated', '1960-01-01', 'AFETR'] })
  assert.deepEqual(mismatch.events, [['1998', 'Zarya, the first ISS module, launched.']])
  assert.match(profile(body(entries.find(isStarlink))).fact, /laser/)
  assert.match(profile(find(20580)).fact, /Hubble/)
})

test('fragment timelines distinguish the parent launch and the breakup', () => {
  const fragment = find(29750)
  assert.match(launchHistory(fragment, launches).events[0].join(' '), /1999 Parent launch/)
  assert.match(profile(fragment).events[0].join(' '), /2007.*Fengyun/)
  assert.match(profile(find(33773)).events[0].join(' '), /2009.*collided/)
  const rocket = body(entries.find((e) => e.OBJECT_TYPE === 'R/B'))
  assert.match(launchHistory(rocket, launches).events[0][1], /Rocket launch/)
})

test('each core object has an attributed fact and each moon and comet has a dated record', () => {
  for (const o of planets.all) {
    const story = profile(o)
    assert.ok(story.fact && story.sources.length, o.name)
    assert.doesNotMatch(story.fact + story.comparison, /undefined|NaN|Infinity/)
    for (const [, url] of story.sources) assert.equal(new URL(url).protocol, 'https:')
    if (o.kind !== 'Asteroid' && o.kind !== 'Dwarf planet') {
      const events = [...story.events, ...solarHistory(o, discoveries).events]
      assert.ok(events.length, o.name)
      for (const [label] of events) assert.doesNotMatch(label, /Invalid|NaN|\?/)
    }
  }
  assert.deepEqual(solarHistory(planets.map.get('m501'), discoveries).events[0], [
    '1610',
    'Discovery credited to Galileo.',
  ])
  const europa = planets.moons.find((o) => o.name === 'Europa')
  assert.match(profile(europa).fact, /ocean/)
  assert.doesNotMatch(
    profile({ ...planets.map.get('a4'), id: 'a52', name: 'Europa', number: 52 }).fact,
    /ocean/,
  )
})

test('comet history uses dated observations, including ancient dates and interstellar aliases', () => {
  const comet = (name) => planets.comets.find((o) => o.name.startsWith(name))
  const events = (name) => solarHistory(comet(name), discoveries).events
  assert.deepEqual(
    events('1P/Halley').map((e) => e[0]),
    ['Aug 21, 1835', 'Jan 11, 1994'],
  )
  assert.equal(events('C/-146 P1')[0][0], '147 BC')
  assert.equal(events('34D/Gale')[0][0], '1927')
  assert.ok(events('3I/ATLAS').length)
  assert.match(profile(comet('2I/Borisov')).fact, /first confirmed/)
  assert.match(profile(comet('D/1993 F2-A')).fact, /Jupiter/)
  assert.ok(events('C/2014 UN271').every(([label]) => !label.includes('2031')))
})

test('minor planet records stay aligned with the search index across every block', () => {
  assert.equal(discoveries.chunk, planets.chunk)
  // Walk the text alongside the blocks without retaining 1.6 million name strings.
  const names = read('solar/names')
  let offset = 0
  let matched = 0
  for (let start = 0; start < planets.minorCount; start += planets.chunk) {
    const lines = read('history/' + start / planets.chunk).split('\n')
    assert.equal(lines.length, Math.min(planets.chunk, planets.minorCount - start))
    for (const [i, line] of lines.entries()) {
      const index = start + i
      const end = names.indexOf('\n', offset)
      assert.equal(end === -1, index === planets.minorCount - 1, 'name count mismatch')
      const name = names.slice(offset, end === -1 ? names.length : end)
      offset = end + 1
      if (!line) continue
      matched++
      if (index < planets.numbered) assert.ok(line.startsWith('|'))
      else assert.ok(line.startsWith(name + '|'), name)
    }
  }
  assert.ok(matched > 0.999 * planets.minorCount)
  const ceres = planets.map.get('a1')
  const first = read('history/0').split('\n')[0]
  assert.equal(minorHistory(ceres, first).events[0][0], '1801')
  assert.match(minorHistory(ceres, first).events[1][1], /observations/)
  assert.deepEqual(minorHistory({ name: '2025 OT898' }, first).events, [])
  assert.deepEqual(minorHistory({ name: '2025 OT898' }, '2025 OT897|2020|20250201|9').events, [])
})
