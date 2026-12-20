import { cosmicCatalog } from '../cosmos/catalog.ts'
import { elements, days, state, au, type SolarObject } from '../solar/dynamics.ts'
import type { Catalog } from '../solar/catalog.ts'
import { deepSpaceState, formatLightTime, type DeepSpaceCatalog } from '../solar/deepspace.ts'
import { type Datum, pretty, day } from './catalog.ts'

const nasa = 'https://science.nasa.gov/'
const solar = nasa + 'solar-system/'
const web = nasa + 'universe/galaxies/large-scale-structures/'
const guide = (
  name: string,
  kind: string,
  info: string,
  url: string,
  extra: Partial<Datum> = {},
): Datum => ({ id: name, name, kind, info, url, quality: 'Catalog', ...extra })
const model = (id: string, name: string, info: string, url = web) =>
  guide(name, 'Interactive model', info, url, { id, quality: 'Model' })
export const life = [
  guide(
    'K2-18 b',
    'Atmosphere',
    'Webb detected methane. See Biosignatures for competing interpretations of the carbon dioxide and sulfur signals.',
    nasa + 'missions/webb/webb-discovers-methane-carbon-dioxide-in-atmosphere-of-k2-18-b/',
    { ly: 124, quality: 'Candidate', target: 'worlds:K2-18 b' },
  ),
  guide(
    'Breakthrough Listen Exotica Catalog',
    'SETI survey',
    '697 sidereal targets chosen to cover the astrophysical zoo—prototypes, superlatives, anomalies and controls—for technosignature searches. Open SETI targets to browse and map them.',
    'https://seti.berkeley.edu/exotica',
    { quality: 'Catalog' },
  ),
  guide(
    'Proxima Centauri · BLC1',
    'SETI',
    'A narrowband radio signal in a Breakthrough Listen observation was traced to interference. The search tests candidate technosignatures against terrestrial sources.',
    'https://www.seti.org/news-archive/news-archive-detail/?id=4783',
    { target: 'cosmos:sys-proxima', ly: 4.25 },
  ),
  guide(
    'Wow! signal',
    'Unresolved radio signal',
    'A one-time radio detection in 1977. Its origin remains uncertain.',
    'https://www.bigear.org/wow20th.htm',
    { at: '1977-08-15', quality: 'Reported' },
  ),
  model(
    'radio',
    'Arecibo message',
    'An idealized light-speed transmission toward M13. The distance measures travel in vacuum, not how far a receiver could detect the signal.',
    nasa + 'image-article/apod-2020-may-3-a-message-from-earth/',
  ),
  ...['Europa', 'Enceladus', 'Titan', 'Ganymede', 'Callisto', 'Ceres'].map((name) =>
    guide(
      name,
      'Ocean worlds',
      'Explore the evidence for water, ice and possible subsurface reservoirs. Habitability remains an open question.',
      solar + 'ocean-worlds/',
      { target: name, quality: 'Candidate' },
    ),
  ),
  ...cosmicCatalog.flatMap(
    (x) =>
      x.planets
        ?.filter((p) => p.habitableZone)
        .map((p) =>
          guide(p.name, 'Habitable zone', p.fact, x.sourceUrl, {
            target: 'cosmos:' + x.id + ':' + p.id,
            ly: x.distanceLy,
            km: p.radiusEarth * 12742,
            quality: 'Candidate',
          }),
        ) || [],
  ),
]
export const universe = [
  model(
    'expansion',
    'Expansion & cosmic background',
    'Explore the cosmic microwave background temperature and expansion in a flat matter and dark-energy model. The present observable radius is roughly 46 billion light-years.',
    nasa + 'astrophysics/programs/physics-of-the-cosmos/big-bang-and-the-evolution-of-the-universe/',
  ),
  model(
    'filaments',
    'Cosmic web & dark matter',
    'A schematic mass distribution. Dense nodes represent clusters, thin strands trace filaments, and the gaps are voids. The coordinates are illustrative.',
  ),
  model(
    'lens',
    'Gravitational lensing',
    'Move a source across a point lens in units of the Einstein radius. The two images merge into a ring at exact alignment.',
  ),
  model(
    'merger',
    'Galaxy collision',
    'Explore a schematic encounter between two spirals. The animation illustrates tidal distortion without predicting the Milky Way’s future.',
  ),
  model(
    'stellar',
    'Life of the Sun',
    'Follow a Sun-like star from the main sequence to a red giant and white dwarf. Stage durations and sizes are illustrative.',
    nasa + 'sun/facts/',
  ),
  guide(
    '3C 273',
    'Quasar jet',
    'Light from material falling toward a supermassive black hole makes this active galactic nucleus exceptionally bright. A jet extends far outside its host galaxy.',
    nasa + 'asset/hubble/quasar-3c-273-2/',
  ),
  guide(
    'Sirius B',
    'White dwarf',
    'The faint companion of Sirius A is a dense stellar remnant. Its gravity shifts the wavelength of light escaping its surface.',
    nasa + 'missions/hubble/measuring-a-white-dwarf-star/',
    { ly: 8.6 },
  ),
  guide(
    'Eagle Nebula · M16',
    'Stellar nursery',
    'Young stars illuminate the gas and dust of the Pillars of Creation. Search NGC 6611 for the embedded cluster.',
    nasa + 'mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-16/',
  ),
  guide('Perseus Cluster', 'Galaxy cluster', 'Hot gas between galaxies glows in X-rays.', web),
  guide(
    'Laniakea',
    'Supercluster',
    'Our region of the cosmic web, mapped using the motions of galaxies.',
    web,
  ),
  guide(
    'SIMP 0136',
    'Brown dwarf / rogue planet',
    'This isolated object lies near the boundary between giant planets and brown dwarfs. Webb measured changes as it rotated.',
    nasa + 'missions/webb/nasas-webb-exposes-complex-atmosphere-of-starless-super-jupiter/',
  ),
  guide(
    'S5-HVS1',
    'Hypervelocity star',
    'A fast-moving star traced back toward the center of the Milky Way.',
    'https://www.esa.int/ga/articles/about-us/directorates/science/gaia/artificial-brain-helps-gaia-catch-speeding-stars',
  ),
  guide(
    'TXS 0506+056',
    'Blazar',
    'A relativistic jet pointed near our line of sight. A high-energy neutrino was associated with this direction.',
    'https://icecube.wisc.edu/science/',
  ),
  guide(
    'GW170817',
    'Neutron star merger',
    'Gravitational waves, a short gamma-ray burst and a kilonova were seen in the same event.',
    'https://gwosc.org/events/GW170817/',
    { at: '2017-08-17' },
  ),
  guide(
    'GW150914',
    'Black hole merger',
    'The first directly observed gravitational-wave event came from merging black holes.',
    'https://gwosc.org/events/GW150914/',
    { at: '2015-09-14' },
  ),
  ...cosmicCatalog
    .filter((c) => c.kind === 'Galaxy' || c.kind === 'Black hole' || c.kind === 'Nebula')
    .map((c) =>
      guide(c.name, c.subtype, c.summary + ' ' + c.fact, c.sourceUrl, {
        target: 'cosmos:' + c.id,
        ly: c.distanceLy,
        ra: c.raDeg,
        dec: c.decDeg,
        km: c.radiusLy ? c.radiusLy * 2 * 9.46073e12 : undefined,
      }),
    ),
]
export const history = [
  ...(
    [
      ['Sputnik 1', '1957-10-04', 'First artificial satellite in orbit.'],
      ['Apollo 11 · liftoff', '1969-07-16T13:32:00Z', 'Saturn V departed Kennedy Space Center.'],
      ['Apollo 11 · lunar orbit', '1969-07-19T17:21:00Z', 'Columbia and Eagle entered lunar orbit.'],
      ['Apollo 11 · landing', '1969-07-20T20:17:40Z', 'Eagle reached the Sea of Tranquility.'],
      ['Apollo 11 · first step', '1969-07-21T02:56:00Z', 'Neil Armstrong stepped onto the Moon.'],
      ['Apollo 11 · splashdown', '1969-07-24T16:50:00Z', 'The command module returned to the Pacific.'],
      [
        'Fengyun 1C breakup',
        '2007-01-11',
        'Destruction of the weather satellite produced thousands of tracked fragments.',
      ],
      ['Iridium 33 & Cosmos 2251', '2009-02-10', 'The satellite collision created two debris clouds.'],
      ['OSIRIS-REx sample return', '2023-09-24', 'The return capsule delivered material from Bennu.'],
      ['Tunguska airburst', '1908-06-30', 'An explosion above Siberia flattened a wide area of forest.'],
      ['Chelyabinsk fireball', '2013-02-15', 'A large meteoroid broke up over Russia.'],
      ['Halley’s comet', '1986-02-09', 'Perihelion on the return observed by the Giotto mission.'],
      ['Halley’s comet', '1910-04-20', 'Historical perihelion.'],
    ] as const
  ).map(([name, at, info]) =>
    guide(
      name,
      'Milestone',
      info,
      name.startsWith('Apollo')
        ? 'https://www.nasa.gov/mission/apollo-11/'
        : name.startsWith('Halley')
          ? solar + 'comets/1p-halley/'
          : name.startsWith('OSIRIS')
            ? nasa + 'mission/OSIRIS-REx/'
            : name.includes('airburst') || name.includes('fireball')
              ? 'https://cneos.jpl.nasa.gov/fireballs/'
              : 'https://orbitaldebris.jsc.nasa.gov/',
      {
        id: at,
        at,
        quality: 'Reported',
        target: name.startsWith('Halley') ? '1P/Halley' : name.startsWith('Apollo') ? 'Moon' : 'Earth',
      },
    ),
  ),
]
export const fieldGuide = [
  model(
    'field',
    'Magnetosphere & Van Allen belts',
    'Schematic cross-section. Vary the solar wind pressure to see the dayside boundary compress. The radiation belts are illustrative.',
    nasa + 'reference/the-heliopedia/',
  ),
  guide(
    'Oulu neutron monitor',
    'Cosmic rays',
    'Ground-level neutron counts track changes in cosmic-ray intensity. Open the NMDB station record for measurements.',
    'https://www.nmdb.eu/nest/',
  ),
]
export const infrastructure = [
  guide(
    'Goldstone',
    'Deep Space Network',
    'California · NASA deep-space ground station',
    'https://eyes.nasa.gov/apps/dsn/',
    { lat: 35.43, lon: -116.89 },
  ),
  guide(
    'Madrid',
    'Deep Space Network',
    'Spain · NASA deep-space ground station',
    'https://eyes.nasa.gov/apps/dsn/',
    { lat: 40.43, lon: -4.25 },
  ),
  guide(
    'Canberra',
    'Deep Space Network',
    'Australia · NASA deep-space ground station',
    'https://eyes.nasa.gov/apps/dsn/',
    { lat: -35.4, lon: 148.98 },
  ),
  guide('ALMA', 'Radio array', 'Atacama Desert, Chile', 'https://www.almaobservatory.org/', {
    lat: -23.03,
    lon: -67.75,
  }),
  guide(
    'Very Large Array',
    'Radio array',
    'New Mexico, United States',
    'https://public.nrao.edu/telescopes/vla/',
    { lat: 34.08, lon: -107.62 },
  ),
  model(
    'power',
    'Voyager power decline',
    'Each Voyager loses roughly four watts of electrical power per year. Instrument shutdowns and fuel limits affect mission lifetime.',
    nasa + 'mission/voyager/science/',
  ),
  model(
    'fuel',
    'Propellant lifetime',
    'Enter an assumed usable mass and annual consumption. This hypothetical estimate excludes reserves, failures and power constraints.',
    nasa + 'mission/webb/orbit/',
  ),
]
const diameter: Record<string, number> = {
  Sun: 1392700,
  Mercury: 4879,
  Venus: 12104,
  Earth: 12742,
  Moon: 3475,
  Mars: 6779,
  Jupiter: 139820,
  Saturn: 116460,
  Uranus: 50724,
  Neptune: 49244,
  Pluto: 2377,
}
export function solarList(c: Catalog | null, deep: DeepSpaceCatalog | null, time: number): Datum[] {
  if (!c) return []
  const earth = state(elements(c.map.get('Earth')!, days(time))).point
  const missions =
    deep?.missions.flatMap((m) => {
      const p = deepSpaceState(m, time, earth)
      if (!p?.inRange) return []
      return [
        guide(
          m.name,
          'Spacecraft',
          pretty(p.earthAu) +
            ' AU from Earth · ' +
            formatLightTime(p.lightTimeSec) +
            ' one way · ' +
            pretty(p.speedKms) +
            ' km/s heliocentric',
          'https://ssd.jpl.nasa.gov/horizons/',
          { target: 'deep:' + m.id, ly: p.lightTimeSec / 31557600, quality: 'Model' },
        ),
      ]
    }) || []
  const row = (o: SolarObject) => {
    const p = o.kind === 'Star' ? { x: 0, y: 0, z: 0 } : state(elements(o, days(time))).point
    const km =
      o.kind === 'Moon'
        ? Math.hypot(p.x, p.y, p.z)
        : Math.hypot(p.x - earth.x, p.y - earth.y, p.z - earth.z) * au
    const kind = /^[123]I\//.test(o.name) ? 'Interstellar' : o.kind
    return guide(
      o.name,
      kind,
      pretty(km) +
        ' km from Earth · ' +
        formatLightTime(km / 299792.458) +
        ' one way' +
        (['Jupiter', 'Saturn', 'Uranus', 'Neptune'].includes(o.name) ? ' · ring system' : ''),
      solar + 'solar-system-facts/',
      { target: o.name, km: diameter[o.name], ly: km / 9.46073e12, quality: 'Model' },
    )
  }
  return [
    ...missions,
    ...[
      c.map.get('Sun')!,
      ...c.planets,
      c.moons.find((x) => x.name === 'Moon')!,
      ...c.dwarfs,
      ...c.asteroids,
      ...c.comets.filter((x) => /^[23]I\//.test(x.name)),
    ].map(row),
    guide(
      '1I/ʻOumuamua',
      'Interstellar',
      'The first recognized interstellar visitor was discovered after its closest approach to the Sun. Its trajectory carries it back into interstellar space.',
      solar + 'comets/oumuamua/',
      { at: '2017-10-19', quality: 'Reported' },
    ),
    model(
      'lagrange',
      'Sun–Earth Lagrange points',
      'Rotating frame with L1–L5. L1 and L2 offsets are exaggerated. SOHO operates near L1 and Webb near L2.',
      nasa + 'mission/webb/orbit/',
    ),
    model(
      'outer',
      'Kuiper Belt & Oort Cloud',
      'Logarithmic distance from the Sun. The Oort Cloud is a proposed distant reservoir of comets.',
      solar + 'solar-system-facts/',
    ),
    model(
      'trojans',
      'Jupiter Trojans',
      'Idealized swarms near the two triangular Lagrange points, leading and trailing Jupiter by 60°.',
      nasa + 'mission/lucy/',
    ),
  ]
}
export function lightAge(ly: number, now: number) {
  if (!ly) return 'Here on Earth'
  if (ly < 1) return formatLightTime(ly * 31557600) + ' light time'
  if (ly > 1e5) return pretty(ly) + ' light-years · cosmological lookback depends on redshift'
  const y = new Date(now).getUTCFullYear() - Math.round(ly)
  return 'Light left around ' + (y > 0 ? y : 1 - y + ' BCE')
}
export const radioRange = (time: number) =>
  Math.max(0, (time - Date.parse('1974-11-16')) / (day * 365.25))
