import { readCompressed } from './compressed.ts'
import {
  json2satrec,
  propagate,
  gstime,
  eciToGeodetic,
  type OMMJsonObject,
  type SatRec,
} from 'satellite.js'

export type Entry = OMMJsonObject & {
  NORAD_CAT_ID: number
  OBJECT_TYPE?: 'DEB' | 'R/B'
  LAUNCH_DATE?: string
}
export type Body = { entry: Entry; rec: SatRec; name: string; id: number; period: number }
export type Track = { id: number; color: string; hidden: boolean }
export const palette = [
  '#41e2ff',
  '#b18aff',
  '#ffb354',
  '#4de6aa',
  '#ff729c',
  '#7b9bff',
  '#eee370',
  '#f19aff',
]
export const defaults = [25544, 20580, 48274, 43013, 44723].map((id, i) => ({
  id,
  color: palette[i],
  hidden: false,
}))
export const debrisDefaults: Track[] = [29750, 33773, 28499].map((id, i) => ({
  id,
  color: palette[[2, 3, 4][i]],
  hidden: false,
}))
export function isStarlink(entry: Entry) {
  return !entry.OBJECT_TYPE && /^STARLINK[- ]/i.test(entry.OBJECT_NAME)
}
export function isSpaceX(entry: Entry) {
  return (
    isStarlink(entry) ||
    /^(?:(?:CREW |CARGO )?DRAGON|FALCON (?:9|HEAVY)|STARSHIP)(?:[ -]|$)/i.test(entry.OBJECT_NAME)
  )
}
export function kind(entry: Entry) {
  return entry.OBJECT_TYPE === 'R/B'
    ? 'Rocket body'
    : entry.OBJECT_TYPE === 'DEB'
      ? 'Fragment'
      : 'Satellite'
}

const aliases: Record<number, string> = {
  20580: 'Hubble',
  48274: 'Tiangong',
  43013: 'NOAA 20',
  54234: 'NOAA 21',
}
export function title(entry: Entry) {
  return aliases[entry.NORAD_CAT_ID] || entry.OBJECT_NAME
}
export function body(entry: Entry): Body {
  return {
    entry,
    id: entry.NORAD_CAT_ID,
    rec: json2satrec(entry),
    name: title(entry),
    period: 86400000 / +entry.MEAN_MOTION,
  }
}
export async function loadCatalog(path: '/catalog.gz' | '/debris.gz') {
  let state = 'snapshot'
  const objects: Entry[] = JSON.parse(
    await readCompressed(path, (headers) => {
      state = headers.get('X-Catalog-Refresh') || 'snapshot'
    }),
  )
  if (!objects.length) throw Error('Empty orbital catalog')
  const epoch = objects.map(o => o.EPOCH).sort()[objects.length >> 1]
  return { data: new Map(objects.map((o) => [o.NORAD_CAT_ID, o])), state, epoch }
}
export const deg = Math.PI / 180
export function telemetry(object: Body, t: number) {
  const date = new Date(t)
  const state = propagate(object.rec, date)
  if (!state) return null
  const { latitude, longitude, height } = eciToGeodetic(state.position, gstime(date))
  const { x, y, z } = state.velocity
  return { lat: latitude / deg, lon: longitude / deg, altitude: height, speed: Math.hypot(x, y, z) }
}

export type Point = { x: number; y: number; z: number }
export function position(object: Body, t: number, realScale: boolean): Point | null {
  const p = propagate(object.rec, new Date(t))?.position
  if (!p) return null
  return displayPosition(p, realScale)
}
export function displayPosition(p: Point, realScale: boolean) {
  const distance = Math.hypot(p.x, p.y, p.z)
  // Keep low orbits visually distinct. Both modes preserve the geocentric direction.
  const radius = realScale ? distance / 6371 : 1 + 0.25 * Math.log1p(Math.max(0, distance - 6371) / 130)
  const k = radius / distance
  return { x: p.x * k, y: p.y * k, z: p.z * k }
}
export function orbit(object: Body, t: number, realScale: boolean) {
  const path: Point[] = []
  for (let i = -180; i <= 180; i++) {
    const p = position(object, t + (object.period * i) / 360, realScale)
    if (p) path.push(p)
  }
  return path
}
export const clock = (t: number) => new Date(t).toISOString().slice(11, 19)
export const calendar = (t: number) =>
  new Date(t).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
