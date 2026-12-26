import { readCompressed } from '../compressed.ts'
import { isStarlink, type Body } from '../orbits.ts'
import { elements, day, au, type SolarObject } from '../solar/dynamics.ts'
import { stories, type Story, type Milestone } from './stories.ts'

export type Subject = Body | SolarObject
export type Source = [label: string, url: string]
type RecordSet = { events: Milestone[]; sources: Source[] }
type MoonIndex = {
  moons: Record<string, [string, string]>
  comets: Record<string, [first: string, last: string, count: number | null]>
  chunk: number
}
type LaunchIndex = Record<number, [designator: string, date: string, site: string]>

const jpl: Source = ['JPL elements', 'https://ssd.jpl.nasa.gov/sb/elem_tables.html']
const satcat: Source = ['CelesTrak SATCAT', 'https://celestrak.org/satcat/search.php']
const breakups =
  'https://www.sdo.esoc.esa.int/publications/Space_Environment_Report_I8R0_20240719.pdf#page=69'
const sites: Record<string, string> = {
  AFETR: 'Eastern Range, Florida',
  AFWTR: 'Western Range, California',
  FRGUI: 'Kourou, French Guiana',
  JSC: 'Jiuquan, China',
  PLMSC: 'Plesetsk, Russia',
  RLLB: 'Mahia Peninsula, New Zealand',
  SRILR: 'Satish Dhawan Space Centre, India',
  STARB: 'Starbase, Texas',
  TAISC: 'Taiyuan, China',
  TANSC: 'Tanegashima, Japan',
  TYMSC: 'Baikonur Cosmodrome, Kazakhstan',
  VOSTO: 'Vostochny, Russia',
  WSC: 'Wenchang, China',
  XICLF: 'Xichang, China',
  YSLA: 'the Yellow Sea',
  SEAL: 'the Sea Launch platform',
  DLS: 'Dombarovskiy, Russia',
  NSC: 'Naro, South Korea',
  WLPIS: 'Wallops Island, Virginia',
  KSCUT: 'Uchinoura, Japan',
  ERAS: 'Eastern Range airspace',
  SCSLA: 'the South China Sea',
  WRAS: 'Western Range airspace',
  HGSTR: 'Hammaguira, Algeria',
  ANDSP: 'Andøya, Norway',
  KODAK: 'Kodiak, Alaska',
  SMTS: 'Shahrud, Iran',
  SEMLS: 'Semnan, Iran',
  YUN: 'Sohae, North Korea',
  JJSLA: 'waters off Jeju Island, South Korea',
  WOMRA: 'Woomera, Australia',
  SVOBO: 'Svobodnyy, Russia',
  KYMSC: 'Kapustin Yar, Russia',
}
const fmt = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format
const dateOptions: Intl.DateTimeFormatOptions = {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
}
const modernDate = new Intl.DateTimeFormat('en-US', dateOptions)
const ancientDate = new Intl.DateTimeFormat('en-US', { ...dateOptions, era: 'short' })
function date(iso: string) {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return iso
  return (d.getUTCFullYear() <= 0 ? ancientDate : modernDate).format(d)
}
function jplDate(t: number) {
  return date(new Date((t + 10957.5) * day).toISOString())
}
function astronomicalFact(o: SolarObject) {
  const el = elements(o, o.dataEpoch ?? 0)
  const distance = el.q * (el.local ? 1 : au)
  if (el.e >= 1)
    return 'This orbit is open. The model predicts a single pass around the Sun and no return.'
  if (el.i > 90)
    return (
      'Its orbit runs backward relative to the reference plane, completing a circuit in about ' +
      fmt(el.period) +
      ' days.'
    )
  if (el.e > 0.33)
    return (
      'At its farthest, it is about ' +
      fmt((1 + el.e) / (1 - el.e)) +
      ' times as far from ' +
      (o.parent ?? 'the Sun') +
      ' as at its closest.'
    )
  if (el.local) {
    if (el.period < 1)
      return (
        'This moon completes about ' +
        fmt(1 / el.period) +
        ' orbits of ' +
        o.parent +
        ' in one Earth day.'
      )
    return (
      'At closest approach, light from the center of ' +
      o.parent +
      ' would reach this moon in about ' +
      fmt(distance / 299792.458) +
      ' seconds.'
    )
  }
  return (
    'At its closest approach, sunlight takes about ' +
    fmt(distance / 299792.458 / 60) +
    ' minutes to reach this world.'
  )
}

function earthStory(o: Body): Story | undefined {
  const name = o.entry.OBJECT_NAME
  if (isStarlink(o.entry))
    return {
      fact: 'The Starlink network can pass data between satellites using laser beams in space.',
      events: [],
      sources: ['https://starlink.com/technology'],
    }
  if (/^(CREW |CARGO )?DRAGON\b/.test(name))
    return {
      fact: 'Dragon can bring cargo back to Earth as well as carry it into orbit.',
      events: [],
      sources: ['https://www.spacex.com/vehicles/dragon'],
    }
  if (o.entry.OBJECT_TYPE !== 'DEB') return
  if (name.startsWith('FENGYUN 1C DEB'))
    return {
      fact: 'This fragment came from a satellite that broke apart more than seven years after launch.',
      events: [['Jan 11, 2007', 'Fengyun 1C broke apart, creating a cloud of orbital debris.']],
      sources: [breakups],
    }
  if (/^(IRIDIUM 33|COSMOS 2251) DEB/.test(name))
    return {
      fact: 'This is a piece of one of two satellites that collided nearly 800 km above Earth.',
      events: [
        ['Feb 10, 2009', 'Iridium 33 and Cosmos 2251 collided. Both satellites broke into fragments.'],
      ],
      sources: [breakups],
    }
}

export function profile(o: Subject) {
  let story: Story | undefined
  let comparison: string
  let reference: Source
  if ('entry' in o) {
    story = stories[o.id] ?? earthStory(o)
    const laps = day / o.period
    comparison =
      laps >= 2
        ? 'At this orbital period, it circles Earth about ' + fmt(laps * 7) + ' times in one week.'
        : 'One orbit takes about ' +
          fmt(o.period / 3600000) +
          ' hours, compared with 24 hours in an Earth day.'
    reference = ['CelesTrak orbit', 'https://celestrak.org/NORAD/elements/']
  } else {
    // A minor planet can share its name with a moon. Use stable catalog IDs.
    let key = o.id
    if (o.kind === 'Moon') key = o.name
    if (o.kind === 'Comet' || o.name.startsWith('1I/')) key = o.name.split(' · ')[0]
    if (o.kind === 'Comet' && o.name.endsWith('(Shoemaker-Levy 9)')) key = 'Shoemaker-Levy 9'
    story = stories[key]
    comparison =
      o.kind === 'Spacecraft' || o.kind === 'Star' || key === 'Shoemaker-Levy 9'
        ? ''
        : astronomicalFact(o)
    reference =
      o.kind === 'Spacecraft'
        ? [
            'JPL Horizons',
            o.id === 'JWST'
              ? 'https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27-170%27&MAKE_EPHEM=%27NO%27'
              : 'https://ssd.jpl.nasa.gov/horizons/',
          ]
        : o.kind === 'Moon'
          ? ['JPL moon orbits', 'https://ssd.jpl.nasa.gov/sats/elem/']
          : o.kind === 'Planet' || o.kind === 'Star'
            ? ['JPL planets', 'https://ssd.jpl.nasa.gov/planets/approx_pos.html']
            : jpl
  }
  const sources: Source[] = (story?.sources ?? []).map((url) => {
    const { hostname: host, pathname } = new URL(url)
    if (pathname.includes('/webb/'))
      return [
        pathname.includes('first-images')
          ? 'First images'
          : pathname.includes('unfolding')
            ? 'Deployment'
            : 'NASA Webb',
        url,
      ]
    if (pathname.includes('/mission/'))
      return [
        pathname.includes('pointing-control')
          ? 'NASA pointing control'
          : pathname.includes('timeline')
            ? 'NASA timeline'
            : 'NASA mission',
        url,
      ]
    if (pathname.endsWith('/facts/')) return ['NASA facts', url]
    if (pathname.endsWith('.pdf') && host.endsWith('nasa.gov')) return ['NASA report', url]
    const label = host.endsWith('nasa.gov')
      ? 'NASA'
      : host.endsWith('esa.int')
        ? 'ESA'
        : host.endsWith('noaa.gov')
          ? 'NOAA'
          : host.endsWith('starlink.com')
            ? 'Starlink'
            : 'SpaceX'
    return [label, url]
  })
  return {
    fact: story?.fact ?? comparison,
    calculated: !story,
    comparison: story ? comparison : '',
    events: story?.events ?? [],
    sources: [...sources, reference],
  }
}

export function launchHistory(o: Body, index: LaunchIndex): RecordSet {
  const row = index[o.id]
  const match = row && row[0] === o.entry.OBJECT_ID ? row : undefined
  const launched = o.entry.LAUNCH_DATE || match?.[1]
  const site = match?.[2]
  const year = /^(\d{4})-/.exec(o.entry.OBJECT_ID)?.[1]
  const events: Milestone[] = []
  const origin =
    o.entry.OBJECT_TYPE === 'DEB'
      ? 'Parent launch'
      : o.entry.OBJECT_TYPE === 'R/B'
        ? 'Rocket launch'
        : o.id === 25544
          ? 'Zarya, the first ISS module, launched'
          : o.id === 48274
            ? 'Tianhe, Tiangong’s core module, launched'
            : 'Launched'
  if (launched || year)
    events.push([
      launched ? date(launched) : year!,
      origin + (site ? ' from ' + (sites[site] ?? 'site ' + site) : '') + '.',
    ])
  const sources: Source[] = [[satcat[0], satcat[1] + '?CATNR=' + o.id]]
  if (site) sources.push(['Launch sites', 'https://celestrak.org/satcat/launchsites.php'])
  return { events, sources }
}

export function minorHistory(o: SolarObject, line: string): RecordSet {
  const [name, year, last, count] = line.split('|')
  const events: Milestone[] = []
  if (!last || !count || (!o.number && name !== o.name) || (o.number && name))
    return { events, sources: [] }
  if (year)
    events.push([year, 'First year of observations used in the Minor Planet Center’s orbit solution.'])
  const end = last.slice(0, 4) + '-' + last.slice(4, 6) + '-' + last.slice(6)
  events.push([
    date(end),
    'Last observation in the Minor Planet Center solution, which uses ' +
      Number(count).toLocaleString('en-US') +
      ' observations.',
  ])
  return { events, sources: [['MPC orbit archive', 'https://minorplanetcenter.net/iau/MPCORB.html']] }
}
// JPL includes partial dates and astronomical years (year 0 = 1 BC).
function observationDate(value: string) {
  const year = Number.parseInt(value, 10)
  if (year <= 0) return 1 - year + ' BC'
  if (year < 1000 || value.includes('?')) return String(year)
  return date(value)
}

export function solarHistory(o: SolarObject, index: MoonIndex): RecordSet {
  const events: Milestone[] = []
  const sources: Source[] = []
  const moon = index.moons[o.id]
  if (moon) {
    events.push([moon[0], 'Discovery credited to ' + moon[1] + '.'])
    sources.push(['JPL discoveries', 'https://ssd.jpl.nasa.gov/sats/discovery.html'])
  }
  if (o.kind === 'Comet') {
    const arc = index.comets[o.name]
    if (arc) {
      const [first, last, count] = arc
      const start = observationDate(first),
        end = observationDate(last)
      if (start !== end) events.push([start, 'First observation used in the saved JPL orbit solution.'])
      const total = count
        ? 'JPL used ' + count.toLocaleString('en-US') + ' observations to calculate this orbit.'
        : ''
      events.push([
        end,
        (start === end
          ? 'Observations used in the JPL orbit solution. '
          : 'Last observation in the JPL orbit solution. ') + total,
      ])
      sources.push(['JPL observations', 'https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html'])
    } else if (!o.name.endsWith('(Shoemaker-Levy 9)') && (o.elements![5] + 10957.5) * day < Date.now()) {
      events.push([
        jplDate(o.elements![5]),
        'Estimated closest approach to the Sun in the saved JPL orbit model.',
      ])
    }
  }
  return { events, sources }
}

let earthIndex: Promise<LaunchIndex> | undefined
let solarIndex: Promise<MoonIndex> | undefined
export async function historyFor(o: Subject): Promise<RecordSet> {
  if ('entry' in o) {
    earthIndex ??= readCompressed('/history/earth.gz')
      .then(JSON.parse)
      .catch((e) => {
        earthIndex = undefined
        throw e
      })
    return launchHistory(o, await earthIndex)
  }
  if (o.kind === 'Planet' || o.kind === 'Star' || o.kind === 'Spacecraft')
    return { events: [], sources: [] }
  solarIndex ??= readCompressed('/history/solar.gz')
    .then(JSON.parse)
    .catch((e) => {
      solarIndex = undefined
      throw e
    })
  const index = await solarIndex
  if (o.kind === 'Moon' || o.kind === 'Comet') return solarHistory(o, index)
  const i = Number(o.id.slice(1)) - 1
  const block = await readCompressed('/history/' + Math.floor(i / index.chunk) + '.gz')
  const history = minorHistory(o, block.split('\n')[i % index.chunk] ?? '')
  if (!history.events.length && o.dataEpoch !== undefined) {
    history.events.push([
      jplDate(o.dataEpoch),
      'Reference date for the saved JPL orbital elements. No observation history is available here.',
    ])
  }
  return history
}
