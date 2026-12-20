import { surfacePoint } from './surface.ts'
import type { Vec3 } from '../solar/webgl.ts'

export type Orbiter = {
  key: string
  world: string
  name: string
  points: [number, number, number, number][]
}
export function orbitSample(track: Orbiter, time: number) {
  const rows = track.points
  const index = (time - rows[0][0]) / (rows[1][0] - rows[0][0])
  if (index < 0 || index > rows.length - 1) return
  const i = Math.min(rows.length - 2, Math.floor(index)),
    a = rows[i],
    b = rows[i + 1],
    f = index - i
  // Interpolate unit vectors rather than longitudes through polar passes.
  const p = surfacePoint([0, 0, 0], 1, a[2], a[1]),
    q = surfacePoint([0, 0, 0], 1, b[2], b[1])
  const [x, y, z] = p.map((v, j) => v + f * (q[j] - v))
  return {
    lon: (Math.atan2(z, -x) * 180) / Math.PI,
    lat: (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI,
    range: a[3] + f * (b[3] - a[3]),
    index,
  }
}
export function orbitGeometry(track: Orbiter, time: number, center: Vec3, radius: number) {
  const sample = orbitSample(track, time)
  if (!sample) return
  const ref = track.world === 'Moon' ? 1737.4 : 3389.5
  function point(lon: number, lat: number, d: number) {
    const factor = track.key === 'Orion' ? 1 + 0.16 * Math.log(Math.max(1, d / ref)) : d / ref
    return surfacePoint(center, radius * factor, lat, lon)
  }
  const end = Math.floor(sample.index)
  const marker = point(sample.lon, sample.lat, sample.range)
  const line = track.points
    .slice(Math.max(0, end - (track.key === 'Orion' ? 144 : 60)), end + 1)
    .flatMap(([, lon, lat, range]) => point(lon, lat, range))
  return { path: new Float32Array([...line, ...marker]), marker: new Float32Array(marker) }
}
