import { body, telemetry, type Entry } from '../orbits.ts'
import { propagate } from 'satellite.js'
import { iso, day, type Datum } from './catalog.ts'
export function closest(a: Entry, b: Entry, t: number) {
  const first = body(a),
    second = body(b)
  const range = (ms: number) => {
    const x = propagate(first.rec, new Date(ms))?.position,
      y = propagate(second.rec, new Date(ms))?.position
    return x && y ? Math.hypot(x.x - y.x, x.y - y.y, x.z - y.z) : Infinity
  }
  let time = t,
    km = range(t)
  for (let i = 1; i <= 1440; i++) {
    const ms = t + i * 60000,
      r = range(ms)
    if (r < km) {
      time = ms
      km = r
    }
  }
  let l = Math.max(time - 60000, t),
    r = Math.min(time + 60000, t + day)
  for (let j = 0; j < 26; j++) {
    const d = (r - l) / 3
    if (range(l + d) < range(r - d)) r -= d
    else l += d
  }
  const at = (l + r) / 2
  return { at, km: range(at) }
}
export function scan(entries: Entry[], ids: number[], t: number) {
  const rows: Datum[] = []
  const objects = entries.filter((x) => ids.includes(x.NORAD_CAT_ID)).slice(0, 10)
  const heat = Array.from({ length: 18 }, () => Array(36).fill(0))
  const counts = new Map<string, number>()
  for (const entry of entries) {
    const x = Number(entry.MEAN_MOTION),
      e = Number(entry.ECCENTRICITY)
    const a = 42241.1 / Math.pow(x, 2 / 3),
      p = a * (1 - e) - 6378.137
    const lat = Math.min(+entry.INCLINATION, 180 - Number(entry.INCLINATION))
    const y = Math.max(0, Math.min(17, Math.floor(lat / 5)))
    const bin = Math.floor(p / 100)
    if (bin >= 0 && bin < 36) heat[y][bin]++
    if (entry.OBJECT_NAME.startsWith('STARLINK'))
      counts.set(entry.OBJECT_ID.slice(0, 8), (counts.get(entry.OBJECT_ID.slice(0, 8)) || 0) + 1)
    // GP stores half the first derivative of mean motion. Extrapolate only a short window.
    const rate = Number(entry.MEAN_MOTION_DOT) * 2,
      epoch = Date.parse(entry.EPOCH + 'Z')
    const days = (Math.pow((42241.1 * (1 - e)) / (6378.137 + 120), 1.5) - x) / rate
    if (p > 120 && p < 350 && e < 0.01 && rate > 0 && days > 0 && days < 14) {
      const sat = body(entry)
      const series = Array.from({ length: 181 }, (_, i) =>
        telemetry(sat, epoch + days * day + (i - 90) * 10000),
      ).flatMap((p) => (p && Number.isFinite(p.lon) ? [[p.lon, p.lat]] : []))
      rows.push({
        series: series.length ? series : undefined,
        name: entry.OBJECT_NAME,
        id: String(entry.NORAD_CAT_ID),
        kind: 'Decay estimate',
        info:
          '120 km crossing if the catalog mean-motion trend persists · epoch ' +
          entry.EPOCH.slice(0, 10) +
          ' · highly uncertain. Map shows available SGP4 ground track within ±15 min, not an impact forecast.',
        quality: 'Model',
        target: 'sat:' + entry.NORAD_CAT_ID,
        at: iso(epoch + days * day),
      })
    }
  }
  const pairs: Datum[] = []
  for (let i = 0; i < objects.length; i++)
    for (const b of objects.slice(i + 1)) {
      const a = objects[i],
        result = closest(a, b, t)
      if (!Number.isFinite(result.km)) continue
      pairs.push({
        name: a.OBJECT_NAME + ' × ' + b.OBJECT_NAME,
        id: a.NORAD_CAT_ID + '-' + b.NORAD_CAT_ID,
        kind: 'Approach',
        info:
          result.km.toFixed(2) +
          ' km estimated separation · elements dated ' +
          a.EPOCH.slice(0, 10) +
          ' / ' +
          b.EPOCH.slice(0, 10),
        at: iso(result.at),
        quality: 'Model',
        target: 'sat:' + a.NORAD_CAT_ID + ':' + b.NORAD_CAT_ID,
      })
    }
  return [
    {
      id: 'density',
      name: 'Orbital congestion',
      kind: 'Density',
      info: 'Perigee 0–3,600 km → · inclination folded about 90° ↑ · 100 km × 5° bins',
      series: heat,
      quality: 'Catalog',
    } as Datum,
    ...pairs.sort((a, b) => parseFloat(a.info) - parseFloat(b.info)),
    ...rows.sort((a, b) => a.at!.localeCompare(b.at!)),
    ...Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([id, n]) => ({
        name: 'Starlink ' + id,
        id,
        kind: 'Deployment',
        info: n + ' active catalog entries sharing this launch designator',
      })),
  ]
}
