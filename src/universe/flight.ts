import type { Launch } from '../launches/data.ts'
export type TrackPoint = { seconds: number; lat: number; lon: number; km: number; stage: string }
export type Flight = {
  received?: number
  id: string
  points: TrackPoint[]
  booster: TrackPoint[]
  model: boolean
}
export function telemetryTrack(raw: unknown, id: string): Flight {
  if (!Array.isArray(raw) || raw.length > 50000 || raw.length < 2)
    throw Error('Expected a JSON array of 2–50,000 samples')
  const points: TrackPoint[] = [],
    booster: TrackPoint[] = []
  for (const row of raw) {
    if (
      !row ||
      (row.booster != null && typeof row.booster !== 'boolean') ||
      ![row.seconds, row.lat, row.lon, row.km].every(Number.isFinite) ||
      Math.abs(row.lat) > 90 ||
      Math.abs(row.lon) > 180 ||
      row.km < 0
    )
      throw Error('Check seconds, lat, lon and km in each sample')
    const target = row.booster ? booster : points
    if (target.length && row.seconds <= target.at(-1)!.seconds)
      throw Error('Samples must be in time order')
    target.push({
      seconds: row.seconds,
      lat: row.lat,
      lon: row.lon,
      km: row.km,
      stage: String(row.stage || 'Flight'),
    })
  }
  if (points.length < 2) throw Error('At least two vehicle samples are needed')
  return { id, points, booster, model: false }
}
// Illustrative flight profile only. Neither vehicle guidance nor an observed trajectory.
export function flightModel(o: Launch): Flight | undefined {
  if (!o.point || !Number.isFinite(o.net)) return
  const stage =
    o.events.find((e) => /stage sep|meco/i.test(e.title) && e.seconds > 30 && e.seconds < 300)
      ?.seconds ?? 155
  const max =
    o.events.find((e) => /seco/i.test(e.title) && e.seconds > stage && e.seconds < 900)?.seconds ??
    530
  const path = (secs: number, km: number, d: number, label: string) => ({
    seconds: secs,
    km,
    lat: o.point!.lat,
    lon: ((o.point!.lon + d + 540) % 360) - 180,
    stage: label,
  })
  const points = Array.from({ length: 51 }, (_, i) => {
    const f = i / 50
    return path(stage * f, 74 * f * f, 1.1 * f * f, 'First stage')
  })
  const booster: TrackPoint[] = []
  for (let j = 0; j <= 90; j++) {
    const f = j / 90
    if (j)
      points.push(
        path(stage + (max - stage) * f, 74 + 135 * f * (2 - f), 1.1 + 16 * f ** 1.5, 'Second stage'),
      )
    if (/Falcon 9/i.test(o.rocket))
      booster.push(
        path(
          stage + 335 * f,
          (74 + 390 * f) * (1 - f) ** 2,
          1.1 + 4 * f * (2 - f),
          'Booster descent',
        ),
      )
  }
  return { id: o.id, points, booster, model: true }
}
export function sample(path: TrackPoint[], seconds: number) {
  if (!path.length || seconds < path[0].seconds || seconds > path.at(-1)!.seconds) return
  let l = 0,
    h = path.length - 1
  while (l + 1 < h) {
    const mid = (h + l) >> 1
    if (path[mid].seconds <= seconds) l = mid
    else h = mid
  }
  const a = path[l],
    b = path[h],
    f = (seconds - a.seconds) / (b.seconds - a.seconds || 1)
  const d = ((b.lon - a.lon + 540) % 360) - 180
  return {
    seconds,
    stage: f === 1 ? b.stage : a.stage,
    lat: a.lat + f * (b.lat - a.lat),
    lon: ((a.lon + f * d + 540) % 360) - 180,
    km: a.km + f * (b.km - a.km),
  }
}

// Runtime overrides apply only to the selected launch. Do not send credentials to a feed.
export function telemetryUrl(input: string, id: string) {
  const url = new URL(input.trim().replaceAll('{id}', encodeURIComponent(id)))
  if (url.protocol !== 'https:' || url.username || url.password || url.hash)
    throw Error('Use a public HTTPS feed without credentials or fragments')
  return url.href
}
export function remoteTrack(raw: unknown, id: string, previous?: Flight) {
  const next = telemetryTrack(raw, id)
  if (
    previous &&
    (next.points.at(-1)!.seconds < previous.points.at(-1)!.seconds ||
      (previous.booster.length &&
        (next.booster.at(-1)?.seconds ?? -Infinity) < previous.booster.at(-1)!.seconds))
  )
    throw Error('Older telemetry ignored')
  return { ...next, received: Date.now() }
}
