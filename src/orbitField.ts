import { displayPosition, type Entry, type Point } from './orbits.ts'
import { isOccludedByEarth, projectEcef, WGS84_RADIUS } from './cesiumMath.ts'

export type Field = {
  entries: Entry[]
  groups: Uint8Array
  layers: readonly { color: string; enabled: boolean; size: number; opacity: number }[]
}
export type PackedLayer = {
  color: string
  size: number
  opacity: number
  positions: Float32Array
  count: number
}
type Sample = { time: number; points: Float32Array }
const interval = 180000

// Hermite interpolation between SGP4 samples. Velocities are in km/s.
export function interpolate(a: Sample, b: Sample, time: number) {
  const seconds = (b.time - a.time) / 1000
  const t = (time - a.time) / (b.time - a.time)
  const w = t * t * (3 - 2 * t),
    u = seconds * t * (1 - t) * (1 - t),
    v = -seconds * t * t * (1 - t)
  const coord = (j: number) =>
    a.points[j] * (1 - w) + b.points[j] * w + a.points[j + 3] * u + b.points[j + 3] * v
  return (i: number) => {
    const j = 6 * i
    if (
      (!a.points[j] && !a.points[j + 1] && !a.points[j + 2]) ||
      (!b.points[j] && !b.points[j + 1] && !b.points[j + 2])
    )
      return null
    return { x: coord(j), y: coord(j + 1), z: coord(j + 2) }
  }
}

export function orbitField(entries: Entry[], redraw: () => void) {
  const worker = new Worker(new URL('./orbitField.worker.ts', import.meta.url), { type: 'module' })
  worker.postMessage(entries)
  const samples = new Map<number, Sample>()
  let pending = false
  worker.onmessage = ({ data }: MessageEvent<Sample>) => {
    samples.set(data.time, data)
    pending = false
    redraw()
  }
  const xy = new Float32Array(entries.length * 2).fill(NaN)
  // Reusable per-layer ECEF staging buffers (meters) for zero-GC GPU uploads
  const buffers: Float32Array[] = []

  function ensureSamples(time: number): [Sample, Sample] | null {
    const base = Math.floor(time / interval) * interval
    for (const stamp of samples.keys())
      if (stamp < base - interval || stamp > base + 2 * interval) samples.delete(stamp)
    if (!pending) {
      const next = [base, base + interval, base + 2 * interval].find((stamp) => !samples.has(stamp))
      if (next !== undefined) {
        pending = true
        worker.postMessage(next)
      }
    }
    const a = samples.get(base),
      b = samples.get(base + interval)
    return a && b ? [a, b] : null
  }

  return {
    close() {
      worker.terminate()
    },
    hit(x: number, y: number, radius: number) {
      let best = radius * radius,
        match: Entry | undefined
      for (let i = 0; i < entries.length; i++) {
        const dx = xy[2 * i] - x,
          dy = xy[2 * i + 1] - y
        const distance = dx * dx + dy * dy
        if (distance < best) {
          best = distance
          match = entries[i]
        }
      }
      return match ? { entry: match, distance: best } : undefined
    },
    /**
     * Pack enabled layers into WGS84 ECEF Float32Arrays (meters) for WebGL GPU rendering
     * and update screen hit coordinates using the CesiumRS viewProjection matrix.
     */
    packEcef(
      field: Field,
      time: number,
      gmst: number,
      realScale: boolean,
      vp: Float32Array,
      eye: readonly [number, number, number],
      width: number,
      height: number,
      tracked: Set<number>,
      compact: boolean,
    ): PackedLayer[] {
      xy.fill(NaN)
      if (!field.layers.some((l) => l.enabled)) return []
      const pair = ensureSamples(time)
      if (!pair) return []
      const position = interpolate(pair[0], pair[1], time)
      const cosG = Math.cos(gmst)
      const sinG = Math.sin(gmst)
      const packed: PackedLayer[] = []

      for (const [group, layer] of field.layers.entries()) {
        if (!layer.enabled) continue
        let buf = buffers[group]
        if (!buf || buf.length < entries.length * 3) {
          buf = new Float32Array(entries.length * 3)
          buffers[group] = buf
        }
        let count = 0
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i]
          if (field.groups[i] !== group || tracked.has(entry.NORAD_CAT_ID)) continue
          const pt = position(i)
          if (!pt) continue
          const d = displayPosition(pt, realScale)
          const ex = (cosG * d.x + sinG * d.y) * WGS84_RADIUS
          const ey = (-sinG * d.x + cosG * d.y) * WGS84_RADIUS
          const ez = d.z * WGS84_RADIUS
          const off = count * 3
          buf[off] = ex
          buf[off + 1] = ey
          buf[off + 2] = ez
          count++

          if (!isOccludedByEarth(eye, [ex, ey, ez])) {
            const sp = projectEcef(vp, ex, ey, ez, width, height)
            if (sp && sp.x >= 0 && sp.x <= width && sp.y >= 0 && sp.y <= height) {
              xy[2 * i] = sp.x
              xy[2 * i + 1] = sp.y
            }
          }
        }
        packed.push({
          color: layer.color,
          size: layer.size * (compact ? 1.15 : 1.4),
          opacity: layer.opacity,
          positions: buf,
          count,
        })
      }
      return packed
    },
    draw(
      ctx: CanvasRenderingContext2D,
      field: Field,
      time: number,
      realScale: boolean,
      project: (p: Point) => Point,
      cx: number,
      cy: number,
      r: number,
      tracked: Set<number>,
      compact: boolean,
    ) {
      xy.fill(NaN)
      if (!field.layers.some((l) => l.enabled)) return
      const pair = ensureSamples(time)
      if (!pair) return
      const position = interpolate(pair[0], pair[1], time)
      ctx.save()
      for (const [group, layer] of field.layers.entries()) {
        if (!layer.enabled) continue
        ctx.fillStyle = layer.color
        ctx.globalAlpha = layer.opacity
        const size = layer.size * (compact ? 0.75 : 1)
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i]
          if (field.groups[i] !== group || tracked.has(entry.NORAD_CAT_ID)) continue
          const point = position(i)
          if (!point) continue
          const p = project(displayPosition(point, realScale))
          if (p.z < 0 && p.x * p.x + p.y * p.y < 1) continue
          const x = p.x * r,
            y = p.y * r
          xy[2 * i] = x + cx
          xy[2 * i + 1] = y + cy
          ctx.fillRect(x - size / 2, y - size / 2, size, size)
        }
      }
      ctx.restore()
    },
  }
}
