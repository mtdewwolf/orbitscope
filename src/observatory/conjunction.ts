import { iso, type Datum } from './catalog.ts'

// Coordinates in the encounter plane's principal axes, in meters.
export type Encounter = {
  x: number
  y: number
  sigmaX: number
  sigmaY: number
  speed: number
  radius?: number
  reported?: number
}
type Vector = number[]
export type StateAtTca = { position: Vector; velocity: Vector; covariance: number[][] }
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const diff = (a: Vector, b: Vector) => a.map((v, i) => v - b[i])
const cross = (a: Vector, b: Vector) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
function unit(a: Vector) {
  const n = Math.hypot(...a)
  if (!(n > 0 && Number.isFinite(n))) throw Error('Undefined encounter geometry')
  return a.map((x) => x / n)
}

function validate(c: number[][]) {
  if (
    c.length !== 3 ||
    c.some((row, i) => row.length !== 3 || row.some((x, j) => !Number.isFinite(x) || x !== c[j]?.[i]))
  )
    throw Error('Expected a symmetric 3×3 covariance')
  const [[a, b, d], [, e, f], [, , g]] = c
  if (!(
    a > 0 &&
    a * e > b * b &&
    a * (e * g - f * f) - b * (b * g - f * d) + d * (b * f - e * d) > 0
  ))
    throw Error('Position covariance must be positive definite')
}

// Inputs must be simultaneous inertial states at closest approach, in m and m/s.
// Independent position covariances in m² can be inertial or in each object's own RTN basis.
export function encounterPlane(a: StateAtTca, b: StateAtTca, frame: 'inertial' | 'RTN'): Encounter {
  const r = diff(a.position, b.position),
    v = diff(a.velocity, b.velocity)
  const normal = unit(v)
  const first = unit(cross(normal, Math.abs(normal[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]))
  const second = cross(normal, first)
  let xx = 0,
    xy = 0,
    yy = 0
  for (const { position, velocity, covariance: c } of [a, b]) {
    validate(c)
    let u = first,
      w = second
    if (frame === 'RTN') {
      const radial = unit(position),
        pole = unit(cross(position, velocity))
      const basis = [radial, cross(pole, radial), pole]
      u = basis.map((axis) => dot(axis, first))
      w = basis.map((axis) => dot(axis, second))
    }
    const cu = c.map((row) => dot(row, u)),
      cw = c.map((row) => dot(row, w))
    xx += dot(u, cu)
    xy += dot(w, cu)
    yy += dot(w, cw)
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  const s = Math.sin(angle),
    c = Math.cos(angle)
  const major = (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2
  const minor = (xx * yy - xy * xy) / major
  if (!(minor > 0 && Number.isFinite(major))) throw Error('Degenerate projected covariance')
  const u = dot(first, r),
    w = dot(second, r)
  return {
    x: -s * u + c * w,
    y: c * u + s * w,
    sigmaX: Math.sqrt(minor),
    sigmaY: Math.sqrt(major),
    speed: Math.hypot(...v),
  }
}

// Positive half of a 12-node Gauss-Legendre rule.
const rule = [
  [0.125233408511469, 0.249147045813403],
  [0.36783149899818, 0.233492536538355],
  [0.587317954286617, 0.203167426723066],
  [0.769902674194305, 0.160078328543346],
  [0.904117256370475, 0.106939325995318],
  [0.981560634246719, 0.047175336386512],
]
function integrate(f: (x: number) => number, lo: number, hi: number) {
  const half = (hi - lo) / 2,
    mid = (hi + lo) / 2
  let sum = 0
  for (const [x, w] of rule) sum += w * (f(mid - half * x) + f(mid + half * x))
  return half * sum
}
const density = (x: number) => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)
function normalMass(a: number, b: number) {
  let sum = 0
  const hi = Math.min(b, 12)
  for (let lo = Math.max(-12, a); lo < hi; lo += 1)
    sum += integrate(density, lo, Math.min(hi, lo + 1))
  return sum
}

// Integrate a bivariate Gaussian over the combined hard-body disk. A sine
// substitution removes the square-root endpoint singularities of the chords.
export function collisionProbability({ x, y, sigmaX, sigmaY }: Encounter, radius: number) {
  if (
    ![x, y, sigmaX, sigmaY, radius].every(Number.isFinite) ||
    radius <= 0 ||
    sigmaX <= 0 ||
    sigmaY <= 0
  )
    throw Error('Invalid radius or uncertainty')
  const theta = (d: number) => Math.asin(Math.min(1, Math.max(-1, d / radius)))
  const cuts = new Set<number>()
  for (let n = -12; n <= 12; n++) {
    cuts.add(theta(x + n * sigmaX))
    const h = Math.abs(y + n * sigmaY)
    if (h < radius) {
      const edge = theta(Math.sqrt((radius - h) * (radius + h)))
      cuts.add(-edge)
      cuts.add(edge)
    }
  }
  const angles = [...cuts].sort((a, b) => a - b)
  function chord(t: number) {
    const z = (radius * Math.sin(t) - x) / sigmaX
    const h = radius * Math.cos(t)
    return ((density(z) * h) / sigmaX) * normalMass((-h - y) / sigmaY, (h - y) / sigmaY)
  }
  let sum = 0
  for (let i = 1; i < angles.length; i++) sum += integrate(chord, angles[i - 1], angles[i])
  if (!Number.isFinite(sum) || sum > 1.000001) throw Error('Numerical limits exceeded')
  return Math.min(1, sum)
}

type Fields = Map<string, string>
function numeric(fields: Fields, key: string, units = '') {
  const value = fields.get(key) ?? ''
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(?:\[([^\]]+)\])?$/.exec(value)
  if (!m || !Number.isFinite(+m[1]) || (m[2] && m[2].replace('^', '**') !== units))
    throw Error('Check ' + key + (units ? ' in ' + units : ''))
  return +m[1]
}
function state(fields: Fields): StateAtTca {
  const [rr, tr, tt, nr, nt, nn] = ['CR_R', 'CT_R', 'CT_T', 'CN_R', 'CN_T', 'CN_N'].map((k) =>
    numeric(fields, k, 'm**2'),
  )
  return {
    position: ['X', 'Y', 'Z'].map((k) => 1000 * numeric(fields, k, 'km')),
    velocity: ['X_DOT', 'Y_DOT', 'Z_DOT'].map((k) => 1000 * numeric(fields, k, 'km/s')),
    covariance: [
      [rr, tr, nr],
      [tr, tt, nt],
      [nr, nt, nn],
    ],
  }
}
export function parseCdm(text: string): Datum {
  const header: Fields = new Map(),
    objects: Fields[] = []
  let fields = header
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+|COMMENT HBR)\s*=\s*(.+?)\s*$/.exec(line)
    if (!match) continue
    const [, key, value] = match
    if (key === 'OBJECT') {
      fields = new Map()
      objects.push(fields)
    }
    if (fields.has(key)) throw Error('Repeated CDM field ' + key)
    fields.set(key, value)
  }
  if (!header.has('CCSDS_CDM_VERS') || objects.length !== 2)
    throw Error('Expected one CCSDS KVN CDM with two objects')
  const [a, b] = objects
  const frame = a.get('REF_FRAME') || ''
  if (a.get('OBJECT') !== 'OBJECT1' || b.get('OBJECT') !== 'OBJECT2')
    throw Error('Expected OBJECT1 followed by OBJECT2')
  if (frame !== b.get('REF_FRAME') || !['EME2000', 'GCRF'].includes(frame))
    throw Error('Both objects must use the same EME2000 or GCRF frame')
  const tca = header.get('TCA') || ''
  const ms = Date.parse(tca.endsWith('Z') ? tca : tca + 'Z')
  if (
    !Number.isFinite(ms) ||
    !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(\.\d+)?Z?$/.test(tca) ||
    iso(ms).slice(0, 10) !== tca.slice(0, 10)
  )
    throw Error('Invalid UTC TCA')
  if (objects.some((o) => o.has('ORBIT_CENTER') && o.get('ORBIT_CENTER') !== 'EARTH'))
    throw Error('Only Earth-centered CDMs are supported')
  const ids = objects.map((o) => numeric(o, 'OBJECT_DESIGNATOR'))
  if (ids[0] === ids[1] || !ids.every((id) => Number.isSafeInteger(id) && id > 0))
    throw Error('Check object designators')
  const e = encounterPlane(state(a), state(b), 'RTN')
  if (header.has('COMMENT HBR')) {
    e.radius = numeric(header, 'COMMENT HBR', 'm')
    if (e.radius <= 0) throw Error('Check HBR')
  }
  if (header.has('COLLISION_PROBABILITY')) {
    e.reported = numeric(header, 'COLLISION_PROBABILITY')
    if (e.reported < 0 || e.reported > 1) throw Error('Invalid reported probability')
  }
  return {
    name: objects.map((o, i) => o.get('OBJECT_NAME') || String(ids[i])).join(' × '),
    id: 'cdm-' + ids.join('-') + '-' + ms,
    at: iso(ms),
    kind: 'Covariance analysis',
    quality: 'Model',
    info:
      'Imported CDM · ' +
      frame +
      ' · projected miss ' +
      Math.hypot(e.x, e.y).toFixed(2) +
      ' m · relative speed ' +
      e.speed.toFixed(2) +
      ' m/s',
    encounter: e,
    target: objects.every((o) => o.get('CATALOG_NAME') === 'SATCAT')
      ? 'sat:' + ids.join(':')
      : undefined,
  }
}
