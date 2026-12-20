import { archives, type Datum } from '../observatory/catalog.ts'
import {
  cosmicWorldPosition,
  type CosmicObject,
  type Exoplanet,
  type CosmicScale,
} from '../cosmos/catalog.ts'
export const fieldColors = {
  stars: '#a7ccff',
  worlds: '#3debb9',
  pulsars: '#f28bff',
  ngc: '#f3bd77',
  frbs: '#ff818e',
  notices: '#ff6ed1',
}
export type FieldKey = keyof typeof fieldColors
export const fieldKeys = Object.keys(fieldColors) as FieldKey[]
export function mappable(r: Datum) {
  return r.ra != null && r.dec != null && Number.isFinite(r.ra) && Math.abs(r.dec) <= 90
}
export function recordKey(row: Datum) {
  return fieldKeys.find((k) => k === row.source)
}
export function cosmicRecord(row: Datum, system?: Datum[]): CosmicObject {
  const key = recordKey(row)!
  const planets =
    key === 'worlds'
      ? (system || [row])
          .flatMap((p): Exoplanet[] => {
            if (!p.orbit || !p.period || !p.km || !p.year) return []
            return [
              {
                id: p.id,
                name: p.name,
                type: 'Catalog planet',
                radiusEarth: +(p.km / 12742).toFixed(3),
                semiMajorAu: p.orbit,
                periodDays: p.period,
                eccentricity: 0,
                inclinationDeg: 0,
                eqTempK: p.eqTemp,
                massEarth: p.mass,
                discovered: p.year,
                color: fieldColors.worlds,
                habitableZone: p.kind === 'Temperate flux',
                fact: p.info + ' · Circular orbit with illustrative orientation and phase.',
              },
            ]
          })
          .sort((a, b) => a.semiMajorAu - b.semiMajorAu)
      : []
  return {
    id: key + '/' + row.id,
    name: row.name,
    designation: row.host || row.id,
    kind:
      key === 'ngc' && /Galaxy/.test(row.kind)
        ? 'Galaxy'
        : key === 'ngc' && /nebula|nursery|remnant/i.test(row.kind)
          ? 'Nebula'
          : 'Star system',
    subtype: row.kind,
    raDeg: row.ra!,
    decDeg: row.dec!,
    distanceLy: row.ly || 0,
    directionOnly: !row.ly,
    archive: key,
    planets: planets.length ? planets : undefined,
    summary: [
      key === 'notices' &&
        'Candidate position extracted from a circular. Follow-ups may refer to other sources.',
      key === 'ngc' && row.ly && 'Approximate Hubble-law distance · z ' + row.redshift,
      row.host && 'Host ' + row.host,
      row.info,
      row.mag != null && 'Magnitude ' + row.mag,
    ]
      .filter(Boolean)
      .join(' · '),
    fact:
      key === 'ngc' && row.ly
        ? 'Approximate distance from redshift assuming H₀ = 70 km/s/Mpc. Galaxy motions can affect this estimate.'
        : row.ly
          ? 'Light travel time is approximately ' +
            row.ly.toLocaleString() +
            ' years. Distances are compressed on this map.'
          : 'Sky direction only. This record has no distance in the archive. It appears on the outer sky sphere.',
    color: fieldColors[key],
    sourceUrl: row.url || archives[key][2],
  }
}
export function fieldData(rows: Datum[], key: FieldKey, scale: CosmicScale) {
  const hex = parseInt(fieldColors[key].slice(1), 16)
  const packed = new Float32Array(rows.length * 8)
  const indices: number[] = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (!mappable(r)) continue
    if (
      scale !== 'all' &&
      (!r.ly || (scale === 'local' ? r.ly > 2000 : scale === 'milkyway' ? r.ly > 100000 : r.ly < 100000))
    )
      continue
    const pos = cosmicWorldPosition({
      raDeg: r.ra!,
      decDeg: r.dec!,
      distanceLy: r.ly || 0,
      directionOnly: !r.ly,
    })
    const m = r.mag ?? 9
    const alpha = key === 'stars' ? Math.max(0.135, 0.62 - m * 0.052) : key === 'ngc' ? 0.52 : 0.85
    const size = key === 'stars' ? Math.max(32, 195 - 18 * m) : key === 'ngc' ? 215 : 255
    packed.set(
      [...pos, (hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, alpha, size],
      indices.length * 8,
    )
    indices.push(i)
  }
  return { vertices: packed.slice(0, indices.length * 8), indices }
}
// Picking runs only on a tap, in screen space, independent of the DOM marker count.
export function pickPoint(
  data: Float32Array,
  v: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
) {
  let index = -1,
    distance = radius ** 2
  for (let i = 0; i < data.length; i += 8) {
    const a = data[i],
      b = data[i + 1],
      c = data[i + 2]
    const w = v[3] * a + v[7] * b + v[11] * c + v[15]
    if (w < 0.25) continue
    const dx = (((v[0] * a + v[4] * b + v[8] * c + v[12]) / w + 1) * width) / 2 - x
    if (dx * dx > distance) continue
    const dy = ((1 - (v[1] * a + v[5] * b + v[9] * c + v[13]) / w) * height) / 2 - y
    if (dx * dx + dy * dy < distance) {
      index = i / 8
      distance = dx * dx + dy * dy
    }
  }
  return { index, radius: Math.sqrt(distance) }
}
