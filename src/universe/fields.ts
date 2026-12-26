import { archives, type Datum } from '../observatory/catalog.ts'
import type { CompactCatalog } from './compact.ts'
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
  quasars: '#ffb86b',
  clusters: '#ff8e72',
  voids: '#8ff3de',
  filaments: '#b5abff',
  lensing: '#ff91cb',
  seti: '#7dffd4',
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
    spine: row.spine,
    lens: row.lens,
    kind:
      key === 'filaments'
        ? 'Cosmic filament'
        : key === 'voids'
          ? 'Cosmic void'
          : key === 'quasars'
            ? 'Active nucleus'
            : key === 'lensing' || key === 'clusters' || (key === 'ngc' && /Galaxy/.test(row.kind))
              ? 'Galaxy'
              : key === 'ngc' && /nebula|nursery|remnant/i.test(row.kind)
                ? 'Nebula'
                : 'Star system',
    subtype: row.kind,
    radiusLy: row.radiusLy,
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
      (key === 'quasars' || key === 'clusters') &&
        row.redshift != null &&
        'Redshift z ' + row.redshift,
      key === 'seti' &&
        'Listed in the Breakthrough Listen Exotica Catalog; appearance here does not mean a signal was detected.',
      row.host && 'Host ' + row.host,
      row.info,
      row.mag != null && 'Magnitude ' + row.mag,
    ]
      .filter(Boolean)
      .join(' · '),
    fact:
      key === 'lensing'
        ? 'A foreground galaxy cluster bends the light of distant galaxies. Multiple images of the same galaxy help trace where mass is concentrated.'
        : key === 'filaments'
          ? 'The bright path follows the survey spine. Its marker is a middle sample. The Bisous model infers these structures from galaxies. The map compresses distances and assumes h = 0.7.'
          : key === 'voids'
            ? 'The outline shows the largest sphere found inside this underdense region. The full void has an irregular shape. Distances use h = 0.7 and logarithmic spacing.'
            : row.ly && (key === 'quasars' || key === 'clusters')
              ? 'Approximate comoving distance from redshift in a flat ΛCDM model (H₀ = 70 km/s/Mpc, Ωm = 0.3). Distances are compressed on this map.'
              : key === 'ngc' && row.ly
                ? 'Approximate distance from redshift assuming H₀ = 70 km/s/Mpc. Galaxy motions can affect this estimate.'
                : row.ly
                  ? 'Light travel time is approximately ' +
                    row.ly.toLocaleString() +
                    ' years. Distances are compressed on this map.'
                  : 'Sky direction only. This record has no distance in the archive. It appears on the outer sky sphere.',
    color: fieldColors[key],
    sourceUrl: row.url || archives[key]?.[2] || 'https://heasarc.gsfc.nasa.gov/',
  }
}
function inScale(ly: number | undefined, scale: CosmicScale) {
  if (scale === 'all') return true
  if (!ly) return false
  if (scale === 'local') return ly <= 2000
  return scale === 'milkyway' ? ly <= 100000 : ly >= 100000
}

export function compactFieldData(
  catalog: CompactCatalog,
  key: 'stars' | 'quasars',
  scale: CosmicScale,
) {
  const hex = parseInt(fieldColors[key].slice(1), 16)
  const red = (hex >> 16) / 255
  const green = ((hex >> 8) & 255) / 255
  const blue = (hex & 255) / 255
  // Workers transfer whole buffers. Count first to avoid keeping a full-size scratch copy.
  let size = catalog.count
  if (scale !== 'all') {
    size = 0
    for (let i = 0; i < catalog.count; i++) if (inScale(catalog.ly[i], scale)) size++
  }
  const vertices = new Float32Array(size * 8)
  const lookup = new Uint32Array(size)
  if (!size) return { vertices, lookup }
  let count = 0
  // Distribute the moving-camera preview over the whole sky despite the source sort order.
  for (let phase = 0; phase < 32; phase++)
    for (let i = phase; i < catalog.count; i += 32) {
      const ly = catalog.ly[i]
      if (!inScale(ly, scale)) continue
      const pos = cosmicWorldPosition({
        raDeg: catalog.ra[i],
        decDeg: catalog.dec[i],
        distanceLy: ly || 0,
        directionOnly: !ly,
      })
      const m = catalog.mag[i] === -32768 ? 9 : catalog.mag[i] / 100
      const offset = count * 8
      vertices[offset] = pos[0]
      vertices[offset + 1] = pos[1]
      vertices[offset + 2] = pos[2]
      vertices[offset + 3] = red
      vertices[offset + 4] = green
      vertices[offset + 5] = blue
      vertices[offset + 6] = key === 'stars' ? Math.max(0.135, 0.62 - m * 0.052) : 0.78
      vertices[offset + 7] = key === 'stars' ? Math.max(32, 195 - 18 * m) : 235
      lookup[count++] = i
    }
  return { vertices, lookup }
}
export function fieldData(rows: Datum[], key: FieldKey, scale: CosmicScale) {
  const hex = parseInt(fieldColors[key].slice(1), 16)
  const packed = new Float32Array(rows.length * 8)
  const indices: number[] = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (!mappable(r) || !inScale(r.ly, scale)) continue
    const pos = cosmicWorldPosition({
      raDeg: r.ra!,
      decDeg: r.dec!,
      distanceLy: r.ly || 0,
      directionOnly: !r.ly,
    })
    const m = r.mag ?? 9
    const alpha =
      key === 'stars'
        ? Math.max(0.135, 0.62 - m * 0.052)
        : key === 'ngc'
          ? 0.52
          : key === 'clusters'
            ? 0.78
            : 0.85
    const size =
      key === 'filaments'
        ? 100
        : key === 'stars'
          ? Math.max(32, 195 - 18 * m)
          : key === 'ngc'
            ? 215
            : key === 'clusters'
              ? 290
              : key === 'quasars'
                ? 235
                : 255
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
  stride = 8,
) {
  let index = -1,
    distance = radius ** 2
  for (let i = 0; i < data.length; i += stride) {
    const a = data[i],
      b = data[i + 1],
      c = data[i + 2]
    const w = v[3] * a + v[7] * b + v[11] * c + v[15]
    if (w < 0.25) continue
    const dx = (((v[0] * a + v[4] * b + v[8] * c + v[12]) / w + 1) * width) / 2 - x
    if (dx * dx > distance) continue
    const dy = ((1 - (v[1] * a + v[5] * b + v[9] * c + v[13]) / w) * height) / 2 - y
    if (dx * dx + dy * dy < distance) {
      index = i / stride
      distance = dx * dx + dy * dy
    }
  }
  return { index, radius: Math.sqrt(distance) }
}

// GL_LINES duplicates intermediate vertices so separate filaments never connect.
export function filamentLines(rows: { spine?: number[] }[]) {
  const size = rows.reduce((n, r) => n + Math.max(0, (r.spine?.length ?? 0) - 3) * 2, 0)
  const lines = new Float32Array(size)
  let offset = 0
  for (const { spine } of rows) {
    if (!spine || spine.length < 6) continue
    for (let i = 0; i < spine.length; i += 3) {
      const xyz = cosmicWorldPosition({
        raDeg: spine[i],
        decDeg: spine[i + 1],
        distanceLy: spine[i + 2],
      })
      if (i > 0) {
        lines.set(xyz, offset)
        offset += 3
      }
      if (i + 3 < spine.length) {
        lines.set(xyz, offset)
        offset += 3
      }
    }
  }
  return lines
}
