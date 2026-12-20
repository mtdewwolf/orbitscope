export type Certainty =
  'Observed' | 'Reported' | 'Forecast' | 'Model' | 'Candidate' | 'Scheduled' | 'Catalog'
export type Datum = {
  id: string
  name: string
  kind: string
  info: string
  at?: string
  end?: string
  url?: string
  ra?: number
  dec?: number
  lat?: number
  lon?: number
  mag?: number
  redshift?: number
  separation?: number
  lens?: {id:string;arcmin:number}
  spine?: number[]
  studies?: import('./biosignatures.ts').Study[]
  encounter?: import('./conjunction.ts').Encounter
  reentry?: import('./reentry.ts').Reentry
  km?: number
  ly?: number
  radiusLy?: number
  siblings?: Datum[]
  host?: string
  orbit?: number
  period?: number
  eqTemp?: number
  mass?: number
  year?: number
  az?: number
  el?: number
  speed?: number
  width?: number
  hz?: number
  quality?: Certainty
  source?: string
  points?: number[]
  series?: number[][]
  target?: string
  key?: string
}
export const archives: Record<string, [string, string, string]> = {
  launch: [
    'Launch history',
    'GCAT • Jonathan McDowell',
    'https://planet4589.org/space/gcat/web/launch/ldes.html',
  ],
  dock: [
    'Docking & undocking',
    'GCAT • Jonathan McDowell',
    'https://planet4589.org/space/gcat/tsv/cat/ecat.tsv',
  ],
  eva: ['Spacewalks', 'Jonathan McDowell', 'https://planet4589.org/space/astro/lists/evas.html'],
  decay: [
    'Reentries & disposal',
    'GCAT • Jonathan McDowell',
    'https://planet4589.org/space/gcat/tsv/cat/satcat.tsv',
  ],
  ports: [
    'Launch sites',
    'GCAT • Jonathan McDowell',
    'https://planet4589.org/space/gcat/tsv/tables/sites.tsv',
  ],
  probes: [
    'Interplanetary probes',
    'GCAT • Jonathan McDowell',
    'https://planet4589.org/space/gcat/tsv/cat/deepcat.tsv',
  ],
  landers: [
    'Landers & impacts',
    'GCAT • Jonathan McDowell',
    'https://planet4589.org/space/gcat/tsv/cat/landercat.tsv',
  ],
  rover: [
    'Perseverance',
    'NASA / JPL',
    'https://science.nasa.gov/mission/mars-2020-perseverance/location-map/',
  ],
  rover2: ['Curiosity', 'NASA / JPL', 'https://science.nasa.gov/mission/msl-curiosity/location-map/'],
  targets: [
    'Webb observing plan',
    'STScI',
    'https://www.stsci.edu/jwst/science-execution/observing-schedules',
  ],
  stars: ['Stars & variables', 'AT-HYG 4.0 • CC BY-SA 4.0', 'https://codeberg.org/astronexus/athyg'],
  worlds: ['Exoplanets', 'NASA Exoplanet Archive', 'https://exoplanetarchive.ipac.caltech.edu/'],
  pulsars: [
    'Pulsars & magnetars',
    'ATNF • Manchester et al.',
    'https://www.atnf.csiro.au/research/pulsar/psrcat/',
  ],
  ngc: ['Clusters & galaxies', 'OpenNGC • CC BY-SA 4.0', 'https://github.com/mattiaverga/OpenNGC'],
  quasars: [
    'Quasars & AGN',
    'MILLIQUAS v8 • E. W. Flesch',
    'https://quasars.org/milliquas.htm',
  ],
  lensing: ['Lensing mass maps', 'Hubble Frontier Fields · Diego v4', 'https://archive.stsci.edu/prepds/frontier/lensmodels/'],
  filaments: ['Cosmic filaments', 'Tempel et al. · SDSS DR8', 'https://www.aai.ee/~elmo/sdss-filaments/'],
  voids: ['Cosmic voids', 'VAST DR7 v1 • Douglass et al.', 'https://zenodo.org/records/5834787'],
  clusters: [
    'Galaxy clusters',
    'MCXC • Piffaretti+ 2011 · Abell • Corwin+ 1989',
    'https://heasarc.gsfc.nasa.gov/W3Browse/galaxy-catalog/mcxc.html',
  ],
  seti: ['SETI targets', 'Breakthrough Listen Exotica Catalog', 'https://seti.berkeley.edu/exotica'],
  frbs: ['Fast radio bursts', 'CHIME/FRB Catalog 1', 'https://www.chime-frb.ca/catalog'],
  waves: ['Gravitational waves', 'GWOSC', 'https://gwosc.org/'],
  notices: ['Transient reports', 'NASA GCN', 'https://gcn.nasa.gov/circulars'],
}
export const topics: Record<string, string> = {
  feed: 'Event feed',
  grace: 'GraceDB candidates',
  weather: 'Space weather',
  aurora: 'Aurora forecast',
  sky: 'Sky & camera',
  calendar: 'Sky calendar',
  traffic: 'Space traffic',
  conjunctions: 'Close approaches',
  crew: 'Crew in orbit',
  links: 'Antennas & signals',
  fire: 'Fireballs',
  sent: 'Impact monitoring',
  solar: 'Solar System',
  life: 'Life & SETI',
  biosignatures: 'Biosignatures',
  universe: 'Cosmic evolution',
  history: 'Mission replay',
  compare: 'Compare',
  saved: 'Watchlist',
  ...Object.fromEntries(Object.entries(archives).map(([k, v]) => [k, v[0]])),
}
export const groups: [string, string[]][] = [
  ['Observe', ['feed', 'sky', 'calendar', 'saved', 'compare']],
  [
    'Sun & Earth',
    ['weather', 'aurora', 'traffic', 'conjunctions', 'crew', 'dock', 'eva', 'decay', 'fire', 'sent'],
  ],
  [
    'Exploration',
    ['links', 'targets', 'probes', 'landers', 'rover', 'rover2', 'solar', 'ports', 'launch', 'history'],
  ],
  [
    'Beyond the Sun',
    [
      'universe',
      'life',
      'biosignatures',
      'worlds',
      'stars',
      'pulsars',
      'quasars',
      'clusters',
      'voids',
      'filaments',
      'lensing',
      'seti',
      'ngc',
      'notices',
      'grace',
      'waves',
      'frbs',
    ],
  ],
]
export const day = 86400000
export const stamp = (s?: string) =>
  s ? (s.length === 10 ? s : new Date(s).toISOString().slice(0, 16).replace('T', ' ') + ' UTC') : ''
export const iso = (t: number) => new Date(t).toISOString()
export const pretty = (n: number) => n.toLocaleString('en-US', { maximumSignificantDigits: 5 })
export const short = (n: number) =>
  n.toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 3 })
export const identity = (r: Datum) => (r.source || r.kind) + '/' + r.id
