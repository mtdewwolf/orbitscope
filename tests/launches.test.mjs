import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { complete, countdown, feedUrl, parseFeed, schedule, youtubeId } from '../src/launches/data.ts'
import { isStarlink, isSpaceX } from '../src/orbits.ts'
const row = {
  id: 'test',
  name: 'Falcon 9 | Starlink test',
  net: '2026-12-13T00:00:00Z',
  net_precision: { abbrev: 'MIN' },
  status: { id: 1, abbrev: 'Go', name: 'Go for Launch' },
  timeline: ['PT2M3S', 'P0D', '-PT1M', 'unknown'].map((relative_time) => ({
    type: { abbrev: 'Event' },
    relative_time,
  })),
  pad: { latitude: 0, longitude: -12 },
  launch_service_provider: { name: 'SpaceX' },
  vid_urls: [{ url: 'https://youtu.be/abcdefgh123', publisher: 'Channel' }, { url: 'javascript:bad()' }],
}
const now = Date.parse(row.net)
const mission = parseFeed({ results: [row] }, now).missions[0]
test('schedule uses UTC and handles launch plan durations and webcast URLs', () => {
  assert.match(feedUrl(now), /net__gte=2026-12-10/)
  assert.equal(schedule(mission), 'Dec 13 · 00:00 UTC')
  assert.equal(mission.name, 'Starlink test')
  assert.deepEqual(
    mission.events.map((e) => e.seconds),
    [-60, 0, 123],
  )
  assert.deepEqual(mission.point, { lat: 0, lon: -12 })
  assert.equal(mission.videos.length, 1)
  assert.equal(youtubeId(mission.videos[0].url), 'abcdefgh123')
  assert.equal(youtubeId('https://youtube.com.example.com/watch?v=abcdefgh123'), null)
  assert.throws(() => parseFeed({ results: [] }, now))
})
test('launch countdown respects unconfirmed times, holds and published status across T-0', () => {
  assert.equal(countdown(mission, now - 3600001), 'T−01:00:01')
  assert.equal(countdown(mission, now + 120000), 'Awaiting update')
  assert.equal(countdown({ ...mission, statusId: 6 }, now + 120000), 'T+00:02:00')
  assert.equal(countdown({ ...mission, statusId: 5, statusName: 'On Hold' }, now - 10000), 'On Hold')
  assert.equal(countdown({ ...mission, precision: 'DAY' }, now - 60000), 'Time pending')
  assert.equal(countdown({ ...mission, statusId: 2 }, now - 60000), 'Time pending')
  assert.equal(complete({ ...mission, statusId: 9 }), true)
  assert.equal(complete({ ...mission, statusId: 6 }), false)
})
test('satellite groups identify Starlink and SpaceX without including unrelated payloads', () => {
  const catalog = JSON.parse(gunzipSync(readFileSync('public/catalog.gz')))
  assert.ok(catalog.filter(isStarlink).length > 11000)
  for (const id of [44714, 52278, 60436])
    assert.ok(isStarlink(catalog.find((o) => o.NORAD_CAT_ID === id)))
  assert.ok(isSpaceX({ OBJECT_NAME: 'CREW DRAGON 13' }))
  assert.ok(isSpaceX({ OBJECT_NAME: 'FALCON 9 R/B', OBJECT_TYPE: 'R/B' }))
  for (const name of ['FALCON EYE 2', 'FALCONSAT-6', 'ISS (ZARYA)', 'HUBBLE'])
    assert.equal(isSpaceX({ OBJECT_NAME: name }), false)
})
