import { body, telemetry, type Entry } from '../orbits.ts'
import { day, iso, type Datum } from './catalog.ts'

export type Reentry = {
  norad: number
  windowMinutes?: number
  issued?: string
  location?: { lat: number; lon: number }
}

function numberField(value: unknown) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return NaN
  return Number(value)
}
function utc(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d(\.\d+)?)?Z?$/.test(value))
    return NaN
  const t = Date.parse(value.replace(' ', 'T').replace(/Z?$/, 'Z'))
  return Number.isFinite(t) && iso(t).slice(0, 10) === value.slice(0, 10) ? t : NaN
}

// Space-Track TIP exports can contain multiple revisions of the same prediction.
export function importReentries(text: string): Datum[] {
  const data = JSON.parse(text)
  const latest = new Map<number, Datum>()
  for (const [index, x] of (Array.isArray(data) ? data : [data]).entries()) {
    const norad = numberField(x?.NORAD_CAT_ID),
      at = utc(x?.DECAY_EPOCH),
      issued = utc(x?.MSG_EPOCH)
    const windowMinutes = numberField(x?.WINDOW)
    if (!(
      Number.isSafeInteger(norad) &&
      norad > 0 &&
      Number.isFinite(at) &&
      Number.isFinite(issued) &&
      windowMinutes >= 0 &&
      windowMinutes <= 1440 * 30
    ))
      throw Error('Check NORAD_CAT_ID, DECAY_EPOCH, MSG_EPOCH and WINDOW at row ' + (index + 1))
    const lat = numberField(x.LAT),
      lon = numberField(x.LON)
    const location =
      Math.abs(lat) <= 90 && lon >= -180 && lon <= 360
        ? { lat, lon: lon > 180 ? lon - 360 : lon }
        : undefined
    const old = latest.get(norad)
    if (old && Date.parse(old.reentry!.issued!) >= issued) continue
    latest.set(norad, {
      name: 'NORAD ' + norad + ' · ±' + windowMinutes + ' min',
      id: 'tip-' + norad + '-' + issued,
      at: iso(at),
      kind: 'Reentry report',
      quality: 'Reported',
      info:
        'Imported TIP prediction issued ' +
        iso(issued).slice(0, 19).replace('T', ' ') +
        ' UTC. Showing the latest revision in the file.',
      reentry: { norad, windowMinutes, issued: iso(issued), location },
      url: 'https://www.space-track.org/documents/TIP%20message%20example.pdf',
    })
  }
  if (!latest.size) throw Error('No reentry reports found')
  return [...latest.values()].sort((a, b) => a.at!.localeCompare(b.at!))
}

export function nearEpoch(entry: Entry | undefined, at: number) {
  return entry && Math.abs(utc(entry.EPOCH) - at) <= 14 * day
}

export function groundTrack(entry: Entry | undefined, center: number, minutes: number) {
  if (!entry || !nearEpoch(entry, center) || !(minutes >= 0 && minutes <= 30 * 1440)) return []
  const object = body(entry)
  const half = Math.min(2160, Math.ceil(minutes * 6))
  return Array.from({ length: half * 2 + 1 }, (_, index) => {
    const at = Math.round(center + ((index - half) * 60000 * minutes) / (half || 1))
    const p = nearEpoch(entry, at) ? telemetry(object, at) : null
    const valid = p && [p.lat, p.lon, p.altitude].every(Number.isFinite) && p.altitude >= 0
    return { at, point: valid ? p : null }
  })
}
