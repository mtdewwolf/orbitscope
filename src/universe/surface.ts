import type { Datum } from '../observatory/catalog'
import type { Vec3 } from '../solar/webgl.ts'
import { projectSolarPoint } from '../solar/webgl.ts'
const rad = Math.PI / 180
export type Site = { name: string; lat: number; lon: number; info: string; path?: number[][] }
export function siteFor(r: Datum): Site | undefined {
  if (r.kind === 'Mars traverse' && r.series?.length) {
    const [sol, lon, lat] = r.series.at(-1)!
    return { name: r.name, lon, lat, info: 'Sol ' + sol + ' · NASA / JPL', path: r.series }
  }
  if (r.lat != null && r.lon != null) return { name: r.name, lon: r.lon, lat: r.lat, info: r.info }
}
export function surfaceAngles(site: Site) {
  return { az: site.lon * rad - Math.PI / 2, tilt: site.lat * rad }
}
export function surfacePoint(center: Vec3, r: number, lat: number, lon: number): Vec3 {
  const a = (180 - lon) * rad,
    b = lat * rad
  return [
    center[0] + r * Math.cos(b) * Math.cos(a),
    center[1] + r * Math.sin(b),
    center[2] + r * Math.cos(b) * Math.sin(a),
  ]
}
export function drawSites(
  ctx: CanvasRenderingContext2D,
  vp: Float32Array,
  eye: Vec3,
  center: Vec3,
  r: number,
  w: number,
  h: number,
  rows: Site[],
  chosen?: Site,
) {
  const hits: { x: number; y: number; site: Site }[] = []
  function project(lat: number, lon: number) {
    const p = surfacePoint(center, r, lat, lon)
    if (p.reduce((s, x, i) => s + (x - center[i]) * (eye[i] - x), 0) <= 0) return
    const q = projectSolarPoint(vp, p, w, h)
    if (q && q.x >= 0 && q.x < w && q.y >= 0 && q.y < h) return q
  }
  ctx.save()
  ctx.font = '600 12px Inter Variable, sans-serif'
  const labels: { x: number; y: number }[] = []
  for (const site of rows) {
    const q = project(site.lat, site.lon)
    if (!q) continue
    const color = site === chosen ? '#fff' : site.path ? '#ff9959' : '#73eaff'
    if (site.path) {
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ff985c'
      ctx.beginPath()
      let prev = false
      for (const [, lon, lat] of site.path) {
        const point = project(lat, lon)
        if (point) {
          if (prev) ctx.lineTo(point.x, point.y)
          else ctx.moveTo(point.x, point.y)
        }
        prev = !!point
      }
      ctx.stroke()
    }
    const { x, y } = q
    hits.push({ x, y, site })
    ctx.fillStyle = color
    ctx.strokeStyle = '#091221'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(x, y, site === chosen ? 6 : site.path ? 4 : 2.8, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
    if (labels.some((p) => Math.abs(x - p.x) < 125 && Math.abs(y - p.y) < 24)) continue
    labels.push({ x, y })
    ctx.lineWidth = 3
    ctx.strokeText(site.name, x + 7, y - 4)
    ctx.fillText(site.name, x + 7, y - 4)
  }
  ctx.restore()
  return hits
}
