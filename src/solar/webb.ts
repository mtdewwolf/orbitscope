import { day, type SolarObject, type Point3 } from './dynamics.ts'

export const webb: SolarObject = {
  id: 'JWST',
  name: 'JWST · James Webb Space Telescope',
  kind: 'Spacecraft',
  color: '#ffd174',
}
export const matchesWebb = (query: string) =>
  ['50463', '2021-130a', 'l2'].includes(query.toLowerCase()) ||
  (query.length >= 2 &&
    ['jwst', 'james webb space telescope', 'james webb telescope'].some((alias) =>
      alias.includes(query.toLowerCase()),
    ))
export const haloDays = 168
export const l2: Point3 = { x: 1500000, y: 0, z: 0 }
export type WebbRow = [hour: number, x: number, y: number, z: number, sunKm: number]
export type WebbTrack = { start: string; prediction: string; rows: WebbRow[] }
const hourMs = day / 24
export function webbState(track: WebbTrack, time: number) {
  const { rows } = track
  const hour = (time - Date.parse(track.start)) / hourMs
  if (hour < 0 || hour > rows.at(-1)![0]) return null
  let lo = 0,
    hi = rows.length - 1
  while (hi > lo + 1) {
    const mid = (hi + lo) >> 1
    if (rows[mid][0] <= hour) lo = mid
    else hi = mid
  }
  const a = rows[lo],
    b = rows[hi]
  const fraction = (hour - a[0]) / (b[0] - a[0])
  const at = (i: number) => a[i] + (b[i] - a[i]) * fraction
  const point = { x: at(1), y: at(2), z: at(3) }
  const range = Math.hypot(point.x, point.y, point.z)
  return {
    point,
    range,
    sunKm: at(4),
    delay: range / 299792.458,
    predicted: time >= Date.parse(track.prediction),
    hour,
    lo,
  }
}
export type WebbState = NonNullable<ReturnType<typeof webbState>>

// Draw the preceding halo period in the rotating frame, including the
// transfer when scrubbing near launch. The last vertex follows the marker.
export function webbTrail(track: WebbTrack, current: WebbState) {
  const result: Point3[] = [current.point]
  for (let i = current.lo; i >= 0; i--) {
    const [hour, x, y, z] = track.rows[i]
    if (hour < current.hour - haloDays * 24) break
    result.push({ x, y, z })
  }
  return result
}
