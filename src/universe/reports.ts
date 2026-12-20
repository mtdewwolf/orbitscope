import { useEffect, useState } from 'react'
import type { Batch } from '../observatory/feeds'
import type { Datum } from '../observatory/catalog'
const empty: Batch = { rows: [], fallback: [], updated: 0 }
export function useReports(key: string, on: boolean) {
  const [reports, set] = useState(empty)
  useEffect(() => {
    if (!on) return
    let active = true
    async function load() {
      const { requestBatch } = await import('../observatory/feeds')
      const batch = await requestBatch(key)
      if (active) set(batch)
    }
    load()
    const id = setInterval(() => {
      if (!document.hidden) load()
    }, 300000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [key, on])
  return on ? reports : empty
}
const rad = Math.PI / 180
// Directions are in Earth-fixed Cartesian coordinates. The drawn length is schematic.
export function beam(r: Datum) {
  const a = r.az! * rad,
    e = r.el! * rad,
    lon = r.lon! * rad,
    lat = r.lat! * rad
  const east = Math.sin(a) * Math.cos(e),
    north = Math.cos(a) * Math.cos(e),
    up = Math.sin(e)
  const xy = up * Math.cos(lat) - north * Math.sin(lat)
  return [
    xy * Math.cos(lon) - east * Math.sin(lon),
    xy * Math.sin(lon) + east * Math.cos(lon),
    up * Math.sin(lat) + north * Math.cos(lat),
  ]
}
export function belts() {
  return [
    [1.85, 0.5],
    [4.8, 1.55],
  ].map(([radius, thickness]) => {
    const pts = new Float32Array(3 * 4300)
    for (let j = 0; j < 4300; j++) {
      const a = j * 2.399963,
        b = j * 0.761,
        r = thickness * Math.sqrt(((j * 997) % 4301) / 4301)
      const u = radius + r * Math.cos(b),
        x = u * Math.cos(a),
        y = u * Math.sin(a),
        z = r * Math.sin(b) * 0.68
      pts.set([x * 6378137, (y * 0.985 - z * 0.174) * 6378137, (z * 0.985 + y * 0.174) * 6378137], j * 3)
    }
    return pts
  })
}
export function solarFront(r: Datum, time: number, earthAngle: number) {
  const age = (time - Date.parse(r.at!)) / 1000
  if (age < 0 || age > 86400 * 5 || !r.speed || r.az == null || r.el == null || !r.width) return
  const distance = (age * r.speed) / 149597870.7
  if (distance > 2) return
  const lat = r.el * rad,
    lon = earthAngle + r.az * rad
  const center = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
  const result = []
  for (let j = 0; j <= 48; j++) {
    const t = (j / 24) * Math.PI,
      b = r.width * rad
    const a = Math.sin(t) * Math.sin(b),
      c = Math.cos(t) * Math.sin(b)
    result.push({
      x: distance * (center[0] * Math.cos(b) - a * Math.sin(lon) - c * Math.cos(lon) * Math.sin(lat)),
      y: distance * (center[1] * Math.cos(b) + a * Math.cos(lon) - c * Math.sin(lon) * Math.sin(lat)),
      z: distance * (center[2] * Math.cos(b) + c * Math.cos(lat)),
    })
  }
  return result
}
