import { parseCdm } from './conjunction.ts'
import { propagate } from 'satellite.js'
import { body, type Entry } from '../orbits.ts'
import { iso, type Datum } from './catalog.ts'

type Vector = { x: number; y: number; z: number }
type State = { position: Vector; velocity: Vector }
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z
const sub = (a: Vector, b: Vector) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
function minimum(a: State, b: State, lo: number, hi: number) {
  const r = sub(a.position, b.position),
    v = sub(a.velocity, b.velocity)
  const seconds = Math.max(lo, Math.min(hi, -dot(r, v) / (dot(v, v) || 1)))
  return { seconds, km: Math.hypot(r.x + seconds * v.x, r.y + seconds * v.y, r.z + seconds * v.z) }
}
// Screen each 30 s interval around its midpoint. Objects traveling up to 12 km/s
// per object and passing within 10 km must occupy adjacent 400 km cells there.
// Use the actual propagator again around every candidate, never report a linear fit.
export function screen(entries: Entry[], start: number, intervals = 30) {
  const fingerprints = new Set<string>()
  const unique = entries.filter((e) => {
    const id = [
      e.EPOCH,
      e.MEAN_MOTION,
      e.ECCENTRICITY,
      e.INCLINATION,
      e.RA_OF_ASC_NODE,
      e.ARG_OF_PERICENTER,
      e.MEAN_ANOMALY,
      e.BSTAR,
    ].join('/')
    if (fingerprints.has(id)) return false
    fingerprints.add(id)
    return true
  })
  const satellites = unique.map(body),
    found = new Map<string, Datum>(),
    excluded = new Set<number>()
  const at = (i: number, time: number) => propagate(satellites[i].rec, new Date(time))
  const cell = (km: number) => Math.floor(km / 400)
  const key = (x: number, y: number, z: number) => (x * 8192 + y) * 8192 + z
  const neighbors: number[] = []
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) neighbors.push(key(i, j, k))
  const states: State[] = []
  const prev = new Int32Array(entries.length)
  const buckets = new Map<number, number>()
  for (let step = 0; step < intervals; step++) {
    const mid = start + 30000 * step + 15000
    buckets.clear()
    for (let i = 0; i < satellites.length; i++) {
      const a = at(i, mid)
      if (!a || !Number.isFinite(a.position.x)) {
        excluded.add(i)
        continue
      }
      const { x, y, z } = a.position
      const bin = key(cell(x), cell(y), cell(z))
      states[i] = a
      for (const offset of neighbors) {
        for (let j = buckets.get(bin + offset) ?? -1; j >= 0; j = prev[j]) {
          const estimate = minimum(a, states[j], -15, 15)
          if (estimate.km > 15) continue
          let dt = estimate.seconds,
            km = Infinity,
            relativeSpeed = 0
          for (let n = 0; n < 3; n++) {
            const p = at(i, mid + 1000 * dt),
              q = at(j, mid + 1000 * dt)
            if (!p || !q) {
              km = Infinity
              break
            }
            const r = sub(p.position, q.position),
              v = sub(p.velocity, q.velocity)
            km = Math.sqrt(dot(r, r))
            relativeSpeed = Math.sqrt(dot(v, v))
            if (n < 2) dt += minimum(p, q, -15 - dt, 15 - dt).seconds
          }
          if (!(km <= 10)) continue
          const u = satellites[j],
            v = satellites[i],
            id = u.id + '-' + v.id
          const existing = found.get(id)
          if (existing && existing.separation! <= km) continue
          const band = km <= 1 ? '≤1 km' : km <= 5 ? '1–5 km' : '5–10 km'
          found.set(id, {
            id,
            name: u.name + ' × ' + v.name,
            kind: 'Close approach',
            at: iso(mid + dt * 1000),
            separation: km,
            speed: relativeSpeed,
            quality: 'Model',
            target: 'sat:' + u.id + ':' + v.id,
            info:
              km.toFixed(3) +
              ' km modeled minimum · ' +
              band +
              ' screening band · ~' +
              relativeSpeed.toFixed(1) +
              ' km/s relative · NORAD ' +
              u.id +
              ' / ' +
              v.id +
              ' · epochs ' +
              u.entry.EPOCH.slice(0, 10) +
              ' / ' +
              v.entry.EPOCH.slice(0, 10),
          })
        }
      }
      prev[i] = buckets.get(bin) ?? -1
      buckets.set(bin, i)
    }
  }
  const summary: Datum = {
    id: 'coverage',
    name: found.size.toLocaleString() + ' candidate pairs',
    kind: 'Coverage',
    quality: 'Model',
    at: iso(start),
    info:
      entries.length.toLocaleString() +
      ' objects · ' +
      (entries.length - unique.length) +
      ' identical orbits grouped · ' +
      excluded.size +
      ' with propagation gaps · ' +
      intervals / 2 +
      ' min · up to 100 closest pairs shown. Older elements can produce large errors.',
  }
  return [summary, ...[...found.values()].sort((a, b) => a.separation! - b.separation!).slice(0, 100)]
}

export function importEncounters(text: string): Datum[] {
  if (/^\s*CCSDS_CDM_VERS\s*=/m.test(text)) return [parseCdm(text)]
  const records = JSON.parse(text)
  return (Array.isArray(records) ? records : [records]).map((x, i) => {
    const ids = [Number(x.SAT_1_ID), Number(x.SAT_2_ID)]
    const at = String(x.TCA || '')
    const date = Date.parse(/Z$|[+-]\d\d:\d\d$/.test(at) ? at : at + 'Z')
    const probability = Number(x.PC)
    if (
      !ids.every((n) => Number.isSafeInteger(n) && n > 0) ||
      ids[0] === ids[1] ||
      !Number.isFinite(date) ||
      !at.includes('T') ||
      (typeof x.PC !== 'number' && typeof x.PC !== 'string') ||
      String(x.PC).trim() === '' ||
      !(probability >= 0 && probability <= 1)
    )
      throw Error('Invalid encounter at row ' + (i + 1))
    return {
      id: 'import-' + ids.join('-') + '-' + date + '-' + i,
      name: 'NORAD ' + ids.join(' × '),
      kind: 'Imported probability',
      quality: 'Reported',
      target: 'sat:' + ids.join(':'),
      at: iso(date),
      info:
        'User file · reported collision probability ' +
        (probability * 100).toPrecision(4) +
        '% · ' +
        (x.PC_METHOD || 'method unspecified'),
    }
  })
}
