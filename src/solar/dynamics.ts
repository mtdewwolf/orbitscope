// Solar orbits use AU. A local moon scene uses km in its parent's reference plane.
export type Kind = 'Spacecraft' | 'Star' | 'Planet' | 'Dwarf planet' | 'Moon' | 'Asteroid' | 'Comet'
export type ObjectInfo = { id: string; name: string; kind: Kind; number?: number; parent?: string }
export type SolarObject = ObjectInfo & {
  color: string
  elements?: number[]
  frame?: string
  dataEpoch?: number
}
export type Elements = {
  q: number
  e: number
  i: number
  w: number
  node: number
  mean: number
  period: number
  local: boolean
}
export type Point3 = { x: number; y: number; z: number }
export const day = 86400000
export const au = 149597870.7
export const rad = Math.PI / 180
const tau = 2 * Math.PI
const k = 0.01720209895
export const days = (time: number) => time / day - 10957.5
export const sun: SolarObject = { id: 'Sun', name: 'Sun', kind: 'Star', color: '#ffc66c' }
export function elements(obj: SolarObject, t: number): Elements {
  if (obj.kind === 'Spacecraft') throw Error('Spacecraft positions require a trajectory table')
  const values = obj.elements!
  if (obj.kind === 'Planet') {
    const T = t / 36525
    const extended = T < -2 || T > 0.5
    const row = extended ? values.slice(12) : values
    const [a, e, i, L, peri, node] = row.slice(0, 6).map((p, j) => p + T * row[j + 6])
    const [b = 0, c = 0, s = 0, f = 0] = extended ? row.slice(12) : []
    const correction = b * T * T + c * Math.cos(f * T * rad) + s * Math.sin(f * T * rad)
    return {
      q: a * (1 - e),
      e,
      i,
      w: peri - node,
      node,
      mean: (L - peri + correction) * rad,
      period: (36525 * 360) / row[9],
      local: false,
    }
  }
  if (obj.kind === 'Moon') {
    const [epoch, a, e, w, m, i, node, period] = values
    return {
      q: a * (1 - e),
      e,
      i,
      w,
      node,
      mean: m * rad + (tau * (t - epoch)) / period,
      period,
      local: true,
    }
  }
  if (obj.kind === 'Comet') {
    const [q, e, i, w, node, tp] = values
    const n = k * (Math.abs(1 - e) / q) ** 1.5
    // For a parabola, mean holds the right hand side of Barker's equation.
    return {
      q,
      e,
      i,
      w,
      node,
      mean: (t - tp) * (e === 1 ? k / Math.sqrt(2 * q ** 3) : n),
      period: e >= 1 ? Infinity : tau / n,
      local: false,
    }
  }
  const [epoch, a, e, i, w, node, m] = values
  const n = k / Math.abs(a) ** 1.5
  return {
    q: a * (1 - e),
    e,
    i,
    w,
    node,
    mean: m * rad + n * (t - epoch),
    period: e >= 1 ? Infinity : tau / n,
    local: false,
  }
}

// Solve Kepler's equation in each conic regime. The high-eccentricity start
// avoids Newton steps through the almost-flat derivative at perihelion.
function anomaly({ e, mean }: Elements) {
  if (e === 1) return 2 * Math.sinh(Math.asinh(1.5 * mean) / 3)
  const closed = e < 1
  const m = closed ? Math.atan2(Math.sin(mean), Math.cos(mean)) : mean
  let x = closed ? m + Math.sign(m) * 0.85 * e : Math.asinh(m / e) + Math.sign(m) * 0.8
  for (let n = 0; n < 40; n++) {
    const dx = closed
      ? (x - e * Math.sin(x) - m) / (1 - e * Math.cos(x))
      : (e * Math.sinh(x) - x - m) / (e * Math.cosh(x) - 1)
    x -= dx
    if (Math.abs(dx) < 1e-12) break
  }
  return x
}

function orbitPlane(el: Elements) {
  const w = el.w * rad,
    i = el.i * rad,
    node = el.node * rad
  const c = Math.cos(node),
    s = Math.sin(node),
    cw = Math.cos(w),
    sw = Math.sin(w),
    ci = Math.cos(i),
    si = Math.sin(i)
  return (u: number, v: number): Point3 => {
    const x = cw * u - sw * v,
      y = sw * u + cw * v
    return { x: c * x - s * ci * y, y: s * x + c * ci * y, z: si * y }
  }
}

export function state(el: Elements) {
  const { e, q, period, local } = el
  const x = anomaly(el)
  const a = e === 1 ? Infinity : q / (1 - e)
  let u: number, v: number
  if (e === 1) {
    u = q * (1 - x * x)
    v = 2 * q * x
  } else if (e > 1) {
    u = a * (Math.cosh(x) - e)
    v = -a * Math.sqrt(e * e - 1) * Math.sinh(x)
  } else {
    u = a * (Math.cos(x) - e)
    v = a * Math.sqrt(1 - e * e) * Math.sin(x)
  }
  const distance = Math.hypot(u, v)
  const mu = local ? (tau / period) ** 2 * a ** 3 : k * k
  const speed = (Math.sqrt(mu * (2 / distance - 1 / a)) * (local ? 1 : au)) / 86400
  return { point: orbitPlane(el)(u, v), distance, speed }
}

// Sample long arcs by log radius near the asymptote, avoiding a spurious
// closing segment on escape trajectories and very long period comets.
export function trajectory(el: Elements, extent: number, steps = 360) {
  const { e, q } = el,
    plane = orbitPlane(el)
  const apo = e < 1 ? (q * (1 + e)) / (1 - e) : Infinity
  const end = Math.min(apo, Math.max(extent, 1.05 * q))
  const path: Point3[] = []
  for (let j = -steps / 2; j <= steps / 2; j++) {
    const t = (2 * j) / steps
    if (e === 0 || (e < 0.85 && apo <= extent)) {
      const theta = t * Math.PI
      const r = (q * (1 + e)) / (1 + e * Math.cos(theta))
      path.push(plane(r * Math.cos(theta), r * Math.sin(theta)))
    } else {
      const r = q * (end / q) ** (Math.sin((t * Math.PI) / 2) ** 2)
      const x = (q * (1 + e) - r) / e
      path.push(plane(x, Math.sign(j) * Math.sqrt(Math.max(0, r * r - x * x))))
    }
  }
  return path
}
