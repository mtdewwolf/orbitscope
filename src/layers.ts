import type { Entry, Point } from './orbits.ts'
import { isStarlink } from './orbits.ts'
import type { Point3, SolarObject } from './solar/dynamics.ts'
import { isDeepSpaceId } from './solar/deepspace.ts'

export type Frame = 'solar' | 'earth' | 'cosmos'

export type DataLayerId =
  | 'starlink'
  | 'satellites'
  | 'fragments'
  | 'rockets'
  | 'launches'
  | 'planets'
  | 'dwarfs'
  | 'moons'
  | 'asteroids'
  | 'comets'
  | 'jwst'
  | 'deepspace'
  | 'systems'
  | 'nebulae'
  | 'blackholes'
  | 'galaxies'
  | 'stars'
  | 'worlds'
  | 'ngc'
  | 'pulsars'
  | 'quasars'
  | 'clusters'
  | 'voids'
  | 'filaments'
  | 'lensing'
  | 'seti'
  | 'frbs'
  | 'notices'
  | 'landings'
  | 'orbiters'
  | 'rovers'
  | 'solarStorms'
  | 'belts'
  | 'groundLinks'
  | 'showers'

export type DataLayers = Record<DataLayerId, boolean>

export type DisplayLayers = {
  paths: boolean
  labels: boolean
  clouds: boolean
  lights: boolean
  graticule: boolean
  aurora: boolean
  hdTiles: boolean
  realScale: boolean
  lightTime: boolean
}

export type LayerMeta = {
  id: DataLayerId
  label: string
  group: 'earth' | 'solar' | 'cosmos'
  color: string
  summary: string
}

export const layerCatalog: readonly LayerMeta[] = [
  {
    id: 'starlink',
    label: 'Starlink',
    group: 'earth',
    color: '#53e5ff',
    summary: 'SpaceX constellation',
  },
  {
    id: 'satellites',
    label: 'Other satellites',
    group: 'earth',
    color: '#bd98ff',
    summary: 'ISS, Hubble, GPS & active',
  },
  {
    id: 'fragments',
    label: 'Debris fragments',
    group: 'earth',
    color: '#ffb65e',
    summary: 'Cataloged breakup debris',
  },
  {
    id: 'rockets',
    label: 'Rocket bodies',
    group: 'earth',
    color: '#ff7597',
    summary: 'Spent orbital stages',
  },
  {
    id: 'launches',
    label: 'Launch sites',
    group: 'earth',
    color: '#55e7b0',
    summary: 'Live pads & countdowns',
  },
  {
    id: 'planets',
    label: 'Planets',
    group: 'solar',
    color: '#54c7ff',
    summary: 'Mercury through Neptune',
  },
  {
    id: 'dwarfs',
    label: 'Dwarf planets',
    group: 'solar',
    color: '#bc9bff',
    summary: 'Pluto, Ceres, Eris, Haumea, Makemake',
  },
  {
    id: 'moons',
    label: 'Moons',
    group: 'solar',
    color: '#bfd7fc',
    summary: 'Earth’s Moon & planetary moons',
  },
  {
    id: 'asteroids',
    label: 'Asteroids & belt',
    group: 'solar',
    color: '#ffae77',
    summary: 'Main belt & minor planets',
  },
  {
    id: 'comets',
    label: 'Comets',
    group: 'solar',
    color: '#66f4d4',
    summary: 'Periodic & interstellar comets',
  },
  {
    id: 'jwst',
    label: 'JWST (L2)',
    group: 'solar',
    color: '#ffd174',
    summary: 'James Webb Space Telescope',
  },
  {
    id: 'deepspace',
    label: 'Deep space',
    group: 'solar',
    color: '#f9c74f',
    summary: 'Voyager 1/2, Parker, New Horizons, Europa Clipper, Psyche, Lucy',
  },
  {
    id: 'systems',
    label: 'Star systems',
    group: 'cosmos',
    color: '#ffe082',
    summary: 'Nearby stars & 28 confirmed exoplanets',
  },
  {
    id: 'nebulae',
    label: 'Nebulae',
    group: 'cosmos',
    color: '#ff70a6',
    summary: 'Orion, Crab, Pillars of Creation, Carina, Helix & more',
  },
  {
    id: 'blackholes',
    label: 'Black holes',
    group: 'cosmos',
    color: '#ff922b',
    summary: 'Sagittarius A*, M87*, Cygnus X-1, Gaia BH1, TON 618',
  },
  {
    id: 'galaxies',
    label: 'Galaxies',
    group: 'cosmos',
    color: '#c7b8ff',
    summary: 'Milky Way, Andromeda, Whirlpool, Sombrero, Cartwheel, GN-z11',
  },
  { id: 'stars', label: 'Stellar catalog', group: 'cosmos', color: '#a7ccff', summary: '2.56M AT-HYG stars with Gaia distances' },
  {
    id: 'worlds',
    label: 'Exoplanet hosts',
    group: 'cosmos',
    color: '#3debb9',
    summary: 'NASA Exoplanet Archive',
  },
  {
    id: 'ngc',
    label: 'NGC & IC',
    group: 'cosmos',
    color: '#f3bd77',
    summary: 'Clusters, galaxies & supernova remnants',
  },
  {
    id: 'pulsars',
    label: 'Pulsars',
    group: 'cosmos',
    color: '#f28bff',
    summary: '4,503 ATNF pulsars, magnetars & binary pulsars',
  },
  {
    id: 'quasars',
    label: 'Quasars & AGN',
    group: 'cosmos',
    color: '#ffb86b',
    summary: '1.02M quasars, blazars & AGN from Milliquas v8',
  },
  {
    id: 'lensing',
    label: 'Lensing mass maps',
    group: 'cosmos',
    color: '#ff91cb',
    summary: '6 Frontier Fields clusters · select to explore dark and ordinary matter',
  },
  {
    id: 'filaments',
    label: 'Cosmic filaments',
    group: 'cosmos',
    color: '#b5abff',
    summary: '15,421 SDSS DR8 filament spines · select a midpoint to highlight its path',
  },
  {
    id: 'voids',
    label: 'Cosmic voids',
    group: 'cosmos',
    color: '#8ff3de',
    summary: '1,159 SDSS DR7 void centers · select one for its maximal sphere',
  },
  {
    id: 'clusters',
    label: 'Galaxy clusters',
    group: 'cosmos',
    color: '#ff8e72',
    summary: 'MCXC X-ray clusters & Abell clusters with measured redshifts',
  },
  {
    id: 'seti',
    label: 'SETI targets',
    group: 'cosmos',
    color: '#7dffd4',
    summary: 'Breakthrough Listen Exotica Catalog targets',
  },
  {
    id: 'notices',
    label: 'Transient reports',
    group: 'cosmos',
    color: '#ff6ed1',
    summary: 'GCN candidate sky locations',
  },
  { id: 'frbs', label: 'Radio bursts', group: 'cosmos', color: '#ff818e', summary: 'CHIME detections' },
  {
    id: 'landings',
    label: 'Landing sites',
    group: 'solar',
    color: '#dcc790',
    summary: 'Lunar and Martian missions',
  },
  {
    id: 'orbiters',
    label: 'Moon & Mars spacecraft',
    group: 'solar',
    color: '#ffb52f',
    summary: 'LRO, MRO and Artemis I replay',
  },
  {
    id: 'rovers',
    label: 'Rover routes',
    group: 'solar',
    color: '#ff9763',
    summary: 'Perseverance & Curiosity',
  },
  {
    id: 'solarStorms',
    label: 'Solar eruptions',
    group: 'solar',
    color: '#ff985c',
    summary: 'Flares & modeled CME fronts',
  },
  {
    id: 'belts',
    label: 'Radiation belts',
    group: 'earth',
    color: '#aa91ff',
    summary: 'Schematic Van Allen belts',
  },
  {
    id: 'groundLinks',
    label: 'Radio links',
    group: 'earth',
    color: '#6ce9ae',
    summary: 'DSN antennas & tracked signals',
  },
  {
    id: 'showers',
    label: 'Fireballs',
    group: 'earth',
    color: '#ffb36d',
    summary: 'Reported atmospheric events',
  },
] as const

export const earthLayerIds: readonly DataLayerId[] = layerCatalog
  .filter((l) => l.group === 'earth')
  .map((l) => l.id)

export const solarLayerIds: readonly DataLayerId[] = layerCatalog
  .filter((l) => l.group === 'solar')
  .map((l) => l.id)

export const cosmosLayerIds: readonly DataLayerId[] = layerCatalog
  .filter((l) => l.group === 'cosmos')
  .map((l) => l.id)

export const allDataLayers: DataLayers = {
  starlink: true,
  satellites: true,
  fragments: true,
  rockets: true,
  launches: true,
  planets: true,
  dwarfs: true,
  moons: true,
  asteroids: true,
  comets: true,
  jwst: true,
  deepspace: true,
  systems: true,
  nebulae: true,
  blackholes: true,
  galaxies: true,
  stars: true,
  worlds: true,
  ngc: true,
  pulsars: true,
  quasars: true,
  clusters: true,
  voids: true,
  filaments: true,
  lensing: true,
  seti: true,
  frbs: true,
  notices: true,
  landings: true,
  orbiters: true,
  rovers: true,
  solarStorms: true,
  belts: true,
  groundLinks: true,
  showers: true,
}

export const noDataLayers: DataLayers = {
  starlink: false,
  satellites: false,
  fragments: false,
  rockets: false,
  launches: false,
  planets: false,
  dwarfs: false,
  moons: false,
  asteroids: false,
  comets: false,
  jwst: false,
  deepspace: false,
  systems: false,
  nebulae: false,
  blackholes: false,
  galaxies: false,
  stars: false,
  worlds: false,
  ngc: false,
  pulsars: false,
  quasars: false,
  clusters: false,
  voids: false,
  filaments: false,
  lensing: false,
  seti: false,
  frbs: false,
  notices: false,
  landings: false,
  orbiters: false,
  rovers: false,
  solarStorms: false,
  belts: false,
  groundLinks: false,
  showers: false,
}

export const solarOnlyLayers: DataLayers = {
  ...noDataLayers,
  planets: true,
  dwarfs: true,
  moons: true,
  asteroids: true,
  comets: true,
  jwst: true,
  deepspace: true,
  landings: true,
  orbiters: true,
  rovers: true,
  solarStorms: true,
}

export const cosmosOnlyLayers: DataLayers = {
  ...noDataLayers,
  systems: true,
  nebulae: true,
  blackholes: true,
  galaxies: true,
  stars: true,
  worlds: true,
  ngc: true,
  pulsars: true,
  quasars: true,
  clusters: true,
  voids: true,
  filaments: true,
  lensing: true,
  seti: true,
  frbs: true,
  notices: true,
}

export const earthOnlyLayers: DataLayers = {
  ...noDataLayers,
  starlink: true,
  satellites: true,
  fragments: true,
  rockets: true,
  launches: true,
  moons: true,
  jwst: true,
  belts: true,
  groundLinks: true,
  showers: true,
}

export const defaultDisplayLayers: DisplayLayers = {
  paths: true,
  labels: true,
  clouds: true,
  lights: true,
  graticule: false,
  aurora: false,
  hdTiles: true,
  realScale: false,
  lightTime: false,
}

export function activeLayerCount(layers: DataLayers) {
  let count = 0
  for (const meta of layerCatalog) if (layers[meta.id]) count++
  return count
}

export function allLayersEnabled(layers: DataLayers) {
  return activeLayerCount(layers) === layerCatalog.length
}

export function hasEarthOrbitalLayer(layers: DataLayers) {
  return layers.starlink || layers.satellites || layers.fragments || layers.rockets
}

export function hasAnyEarthLayer(layers: DataLayers) {
  return earthLayerIds.some((id) => layers[id])
}

export function hasAnySolarLayer(layers: DataLayers) {
  return solarLayerIds.some((id) => layers[id])
}

export function hasAnyCosmicLayer(layers: DataLayers) {
  return cosmosLayerIds.some((id) => layers[id])
}

export function layerForEarthEntry(entry: Entry): 'starlink' | 'satellites' | 'fragments' | 'rockets' {
  if (entry.OBJECT_TYPE === 'R/B') return 'rockets'
  if (entry.OBJECT_TYPE === 'DEB') return 'fragments'
  return isStarlink(entry) ? 'starlink' : 'satellites'
}

export function layerForSolarObject(obj: SolarObject): DataLayerId | null {
  switch (obj.kind) {
    case 'Star':
      return null
    case 'Planet':
      return 'planets'
    case 'Dwarf planet':
      return 'dwarfs'
    case 'Moon':
      return 'moons'
    case 'Asteroid':
      return 'asteroids'
    case 'Comet':
      return 'comets'
    case 'Spacecraft':
      return isDeepSpaceId(obj.id) ? 'deepspace' : 'jwst'
  }
}

export type HashPreset = {
  frame: Frame
  patch?: Partial<DataLayers>
  replace?: DataLayers
  openLaunches?: boolean
  openPasses?: boolean
  openNea?: boolean
  focusWebb?: boolean
  presetKey?:
    | 'all'
    | 'solar'
    | 'earth'
    | 'starlink'
    | 'debris'
    | 'launches'
    | 'passes'
    | 'jwst'
    | 'deepspace'
    | 'nea'
    | 'cosmos'
    | 'galaxies'
    | 'nebulae'
    | 'blackholes'
    | 'exoplanets'
}

export function parseHashPreset(hash: string): HashPreset {
  switch (hash.toLowerCase()) {
    case '#all':
      return { frame: 'earth', replace: { ...allDataLayers }, presetKey: 'all' }
    case '#earth':
      return {
        frame: 'earth',
        patch: { starlink: true, satellites: true },
        presetKey: 'earth',
      }
    case '#starlink':
      return {
        frame: 'earth',
        patch: { starlink: true },
        presetKey: 'starlink',
      }
    case '#debris':
      return {
        frame: 'earth',
        patch: { fragments: true, rockets: true },
        presetKey: 'debris',
      }
    case '#launches':
      return {
        frame: 'earth',
        patch: { launches: true },
        openLaunches: true,
        presetKey: 'launches',
      }
    case '#passes':
      return {
        frame: 'earth',
        patch: { satellites: true, starlink: true },
        openPasses: true,
        presetKey: 'passes',
      }
    case '#jwst':
      return {
        frame: 'solar',
        patch: { jwst: true },
        focusWebb: true,
        presetKey: 'jwst',
      }
    case '#deepspace':
      return {
        frame: 'solar',
        patch: { planets: true, deepspace: true },
        presetKey: 'deepspace',
      }
    case '#nea':
      return {
        frame: 'solar',
        patch: { planets: true, asteroids: true },
        openNea: true,
        presetKey: 'nea',
      }
    case '#cosmos':
      return {
        frame: 'cosmos',
        patch: { systems: true, nebulae: true, blackholes: true, galaxies: true },
        presetKey: 'cosmos',
      }
    case '#galaxies':
      return {
        frame: 'cosmos',
        patch: { galaxies: true },
        presetKey: 'galaxies',
      }
    case '#nebulae':
      return {
        frame: 'cosmos',
        patch: { nebulae: true },
        presetKey: 'nebulae',
      }
    case '#blackholes':
      return {
        frame: 'cosmos',
        patch: { blackholes: true },
        presetKey: 'blackholes',
      }
    case '#exoplanets':
      return {
        frame: 'cosmos',
        patch: { systems: true },
        presetKey: 'exoplanets',
      }
    case '#solar':
      return {
        frame: 'solar',
        patch: { planets: true },
        presetKey: 'solar',
      }
    default:
      return { frame: 'solar' }
  }
}

export function sanitizeDataLayers(raw: unknown): DataLayers {
  if (!raw || typeof raw !== 'object') return { ...allDataLayers }
  const input = raw as Partial<Record<DataLayerId, unknown>>
  const out = { ...allDataLayers }
  for (const meta of layerCatalog) {
    if (typeof input[meta.id] === 'boolean') out[meta.id] = input[meta.id] as boolean
  }
  return out
}

// J2000 mean obliquity of the ecliptic (23°26′21.406″).
const OBLIQUITY = (23.439279444 * Math.PI) / 180
const COS_OBL = Math.cos(OBLIQUITY)
const SIN_OBL = Math.sin(OBLIQUITY)

/** Convert a J2000 ecliptic vector into J2000 equatorial (ECI) coordinates. */
export function eclipticToEci(p: Point3): Point {
  return {
    x: p.x,
    y: p.y * COS_OBL - p.z * SIN_OBL,
    z: p.y * SIN_OBL + p.z * COS_OBL,
  }
}

/**
 * Convert a JWST vector in the Sun-Earth rotating frame (km, +X away from Sun,
 * +Y in ecliptic, +Z ecliptic north) back to J2000 ecliptic coordinates (km),
 * given Earth's heliocentric J2000 ecliptic position.
 */
export function webbRotatingToEcliptic(point: Point3, earthHelio: Point3): Point3 {
  const r = Math.hypot(earthHelio.x, earthHelio.y, earthHelio.z)
  if (!r) return { ...point }
  const a = earthHelio.x / r
  const b = earthHelio.y / r
  const c = earthHelio.z / r
  const d = Math.hypot(a, b) || 1
  const ex = { x: a, y: b, z: c }
  const ey = { x: -b / d, y: a / d, z: 0 }
  const ez = { x: (-a * c) / d, y: (-b * c) / d, z: d }
  return {
    x: point.x * ex.x + point.y * ey.x + point.z * ez.x,
    y: point.x * ex.y + point.y * ey.y + point.z * ez.y,
    z: point.x * ex.z + point.y * ey.z + point.z * ez.z,
  }
}

/** Convert a JWST rotating-frame vector (km) into J2000 equatorial (ECI) km. */
export function webbRotatingToEci(point: Point3, earthHelio: Point3): Point {
  return eclipticToEci(webbRotatingToEcliptic(point, earthHelio))
}

/**
 * Map a geocentric distance (in AU) for outer Solar System objects onto a
 * readable outer celestial shell outside JWST (~3.34 R_E in enhanced mode).
 */
export function outerShellRadius(distanceAu: number, realScale: boolean) {
  if (realScale) {
    // At true scale, keep outer bodies on a visible distant celestial rim when zoomed out.
    return 290 + 38 * Math.log1p(Math.max(0, distanceAu) * 3)
  }
  return 3.92 + 0.62 * Math.log1p(Math.max(0, distanceAu) * 3.5)
}
