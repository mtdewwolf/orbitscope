import { missionReports } from './telemetry.ts'
import { parseSchedule } from './schedule.ts'
import { readCompressed } from '../compressed.ts'
import urls from '../../scripts/observatory.json' with { type: 'json' }
import { archives, iso, pretty, type Datum } from './catalog.ts'

export const channels: Record<string, string[]> = {
  targets: ['targets'],
  sun: ['flare', 'flares'],
  activity: ['gcn', 'flares', 'kp'],
  feed: ['flares', 'kp', 'flare', 'gcn', 'fire'],
  weather: ['kp', 'neutrons', 'wind', 'mag', 'spots', 'protons', 'sw', 'flares', 'flare'],
  aurora: ['aurora'],
  links: ['dsn', ...(import.meta.env?.VITE_MISSION_REPORTS_URL ? ['telemetry'] : [])],
  crew: ['people'],
  sent: ['sent'],
  fire: ['fire'],
  notices: ['gcn'],
}
export type Batch = { rows: Datum[]; fallback: string[]; updated: number }
const loaded = new Map<string, Promise<string>>()
export async function archive(key: string) {
  if (!loaded.has(key))
    loaded.set(
      key,
      readCompressed('/observatory/' + key + '.gz').catch((e) => {
        loaded.delete(key)
        throw e
      }),
    )
  const data = JSON.parse(await loaded.get(key)!)
  // Keep only a small number of compressed-table decodes in memory.
  if (loaded.size > 4) loaded.delete(loaded.keys().next().value!)
  return data
}
export async function table(key: string): Promise<Datum[]> {
  const data = await archive(key)
  if (key.startsWith('rover')) {
    return [
      {
        id: key,
        name: archives[key][0],
        kind: 'Mars traverse',
        info: data.length + ' waypoints · drag the sol slider to replay drives',
        series: data,
      },
    ]
  }
  return data
}

const solar = 'https://www.swpc.noaa.gov/'
const source: Record<string, string> = {
  kp: 'Planetary Kp',
  wind: 'Solar wind',
  mag: 'Interplanetary field',
  sw: 'GOES electrons',
  protons: 'GOES protons',
  spots: 'Sunspot cycle',
}
const utc = (s: string) => (s.endsWith('Z') ? s : s + 'Z')
function dsn(raw: string): Datum[] {
  const doc = new DOMParser().parseFromString(raw, 'application/xml')
  const result: Datum[] = []
  let station = '',
    at = ''
  for (const node of doc.documentElement.children) {
    if (node.tagName === 'station') {
      station = node.getAttribute('friendlyName') || ''
      at = iso(Number(node.getAttribute('timeUTC')))
    }
    if (node.tagName !== 'dish') continue
    const name = node.getAttribute('name') || ''
    const links = Array.from(node.querySelectorAll('[active="true"]'), (x) =>
      [
        x.tagName === 'upSignal' ? '↑' : '↓',
        x.getAttribute('spacecraft'),
        x.getAttribute('band') + ' band',
        Number(x.getAttribute('dataRate')) > 0
          ? pretty(Number(x.getAttribute('dataRate'))) + ' b/s'
          : '',
      ].join(' '),
    )
    const coordinates: Record<string, [number, number]> = {
      Goldstone: [35.43, -116.89],
      Madrid: [40.43, -4.25],
      Canberra: [-35.4, 148.98],
    }
    const rtlt = Number(node.querySelector('target')?.getAttribute('rtlt'))
    const az = Number(node.getAttribute('azimuthAngle')),
      el = Number(node.getAttribute('elevationAngle'))
    result.push({
      id: name,
      lat: coordinates[station]?.[0],
      lon: coordinates[station]?.[1],
      az,
      el,
      name: station + ' · ' + name,
      kind: links.length ? 'Signal' : 'Station',
      info: [
        node.getAttribute('activity'),
        ...new Set(links),
        'Az ' + az + '° · El ' + el + '°',
        rtlt > 0 ? 'Round trip ' + pretty(rtlt) + ' s' : '',
      ]
        .filter(Boolean)
        .join(' · '),
      at,
      url: 'https://eyes.nasa.gov/apps/dsn/',
    })
  }
  return result
}
export function parseChannel(key: string, raw: string): Datum[] {
  if (key === 'dsn') return dsn(raw)
  const data = JSON.parse(raw)
  if (key === 'telemetry') return missionReports(data)
  if (key === 'neutrons') {
    const last = data.at(-1)
    return [
      {
        id: 'OULU',
        name: pretty(last[1]) + ' counts/s · Oulu',
        kind: 'Cosmic rays',
        at: last[0],
        points: data.map((x: [string, number]) => x[1]),
        quality: 'Observed',
        info: 'Hourly corrected neutron counts · Oulu, Sodankylä Geophysical Observatory, University of Oulu via NMDB (EU FP7 213007). Noncommercial use only. This ground station measures secondary particles.',
        url: 'https://www.nmdb.eu/nest/',
      },
    ]
  }
  if (key === 'targets') return parseSchedule(data)
  if (key === 'people')
    return data.people.map(
      (p: {
        name: string
        agency: string
        spacecraft: string
        position: string
        iss: boolean
        launched: number
      }) => ({
        id: p.name,
        name: p.name,
        kind: p.iss ? 'ISS' : 'Tiangong',
        info: [p.agency, p.spacecraft, p.position, 'Launch date below'].join(' · '),
        at: iso(p.launched * 1000),
        target: p.iss ? 'sat:25544' : 'sat:48274',
        url: 'https://github.com/corquaid/international-space-station-APIs',
      }),
    )
  if (key === 'gcn')
    return data.map((x: { id: string; title: string; at?: string; ra?: number; dec?: number }) => ({
      id: x.id,
      name: 'GCN ' + x.id,
      kind: /icecube|neutrino/i.test(x.title)
        ? 'Neutrino'
        : /GRB/i.test(x.title)
          ? 'Gamma-ray burst'
          : /supernova|SN 20/i.test(x.title)
            ? 'Supernova'
            : /ligo|lvc|gw[0-9]/i.test(x.title)
              ? 'Gravity'
              : 'Circular',
      ra: x.ra,
      dec: x.dec,
      quality: x.ra == null ? 'Reported' : 'Candidate',
      at: x.at,
      info: x.title,
      url: 'https://gcn.nasa.gov/circulars/' + x.id,
    }))
  if (key === 'sent')
    return data.data.map(
      (s: {
        des: string
        range: string
        ip: string
        ps_cum: string
        diameter: string
        last_obs: string
      }) => ({
        name: s.des,
        id: s.des,
        kind: 'Sentry',
        quality: 'Candidate',
        info:
          'Modeled cumulative probability ' +
          Number(+s.ip * 100).toPrecision(3) +
          '% · ' +
          s.range +
          ' · Palermo ' +
          s.ps_cum +
          ' · last observation ' +
          s.last_obs,
        km: +s.diameter,
        url: 'https://cneos.jpl.nasa.gov/sentry/',
      }),
    )
  if (key === 'fire')
    return data.data.map(([t, , energy, lat, ns, lon, ew, alt]: string[]) => ({
      id: t,
      name: energy + ' kt fireball',
      kind: 'Fireball',
      info: 'Estimated impact energy' + (alt ? ' · peak brightness at ' + alt + ' km' : ''),
      at: t.replace(' ', 'T') + 'Z',
      ...(lat && lon ? { lat: +lat * (ns === 'S' ? -1 : 1), lon: +lon * (ew === 'W' ? -1 : 1) } : {}),
      url: 'https://cneos.jpl.nasa.gov/fireballs/',
    }))
  if (key === 'flare')
    return data
      .slice()
      .reverse()
      .map(
        (c: {
          activityID: string
          startTime: string
          sourceLocation: string
          cmeAnalyses?: {
            isMostAccurate: boolean
            speed: number
            longitude: number
            latitude: number
            halfAngle: number
          }[]
        }) => {
          const model = c.cmeAnalyses?.find((a) => a.isMostAccurate) ?? c.cmeAnalyses?.[0]
          return {
            id: c.activityID,
            speed: model?.speed,
            az: model?.longitude,
            el: model?.latitude,
            width: model?.halfAngle,
            name: 'Coronal mass ejection',
            kind: 'CME',
            at: c.startTime,
            info:
              (c.sourceLocation || 'Source unreported') +
              (model?.speed ? ' · ' + model.speed + ' km/s' : ''),
            url: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
          }
        },
      )
  if (key === 'flares')
    return data
      .filter((f: { max_time: string }) => f.max_time)
      .reverse()
      .map((f: { max_time: string; max_class: string; begin_time: string; end_time: string }) => ({
        id: f.max_time,
        name: f.max_class + ' solar flare',
        kind: 'Solar flare',
        info: 'Peak soft X-ray class · GOES',
        at: f.max_time,
        end: f.end_time,
        url: solar + 'products/goes-x-ray-flux',
      }))
  if (key === 'aurora')
    return [
      {
        id: 'oval',
        name: 'Auroral oval',
        kind: 'OVATION',
        quality: 'Forecast',
        info: 'Forecast grid · local darkness and cloud cover affect viewing',
        series: data.coordinates,
        at: data['Forecast Time'],
        url: solar + 'products/aurora-30-minute-forecast',
      },
    ]
  const rows: Record<string, string | number>[] = data
    .filter(
      (x: { active?: boolean; energy?: string }) =>
        x.active !== false && (key !== 'protons' || x.energy === '>=10 MeV'),
    )
    .sort(
      (a: { time_tag: string }, b: { time_tag: string }) => a.time_tag?.localeCompare(b.time_tag) ?? 0,
    )
  const metrics: Record<string, string[][]> = {
    kp: [['Kp', 'Kp']],
    wind: [
      ['proton_speed', 'km/s'],
      ['proton_density', 'protons/cm³'],
    ],
    mag: [['bz_gsm', 'nT Bz']],
    spots: [['ssn', 'sunspots']],
    protons: [['flux', 'pfu ≥10 MeV']],
    sw: [['flux', '≥2 MeV · cm⁻² s⁻¹ sr⁻¹']],
  }
  return metrics[key].map(([field, unit]) => {
    const valid = rows.filter((row) => row[field] != null && Number.isFinite(+row[field]))
    const latest = valid.at(-1)!
    const v = Number(latest[field])
    return {
      id: key + field,
      name: pretty(v) + ' ' + unit,
      kind: source[key],
      info:
        key === 'kp'
          ? v >= 5
            ? 'Geomagnetic storm levels'
            : 'Below storm levels'
          : key === 'spots'
            ? 'Monthly mean sunspot number since 1749'
            : 'Measurements in chronological order',
      points: valid.map((row) => +row[field]),
      at: latest.time_tag ? utc(String(latest.time_tag)) : latest['time-tag'] + '-01',
      url: solar,
    }
  })
}
async function snapshot(key: string) {
  if (key === 'neutrons' || key === 'telemetry') throw Error('No bundled reports')
  return {
    rows:
      key === 'targets'
        ? await table(key)
        : key === 'gcn'
          ? ((await archive('notices')) as Datum[]).slice(0, 20)
          : parseChannel(key, await archive(key)),
    saved: true,
  }
}
const recent = new Map<string, { time: number; result: Promise<{ rows: Datum[]; saved: boolean }> }>()
async function channel(key: string, force: boolean) {
  const prev = recent.get(key)
  if (!force && prev && Date.now() - prev.time < 300000) return prev.result
  const result = (async () => {
    try {
      const url = urls[key as keyof typeof urls]
      let raw = ''
      for (const endpoint of key === 'telemetry'
        ? [import.meta.env.VITE_MISSION_REPORTS_URL]
        : ['/api/observatory/' + key, ...(url && key !== 'flare' ? [url] : [])]) {
        try {
          const res = await fetch(endpoint, { signal: AbortSignal.timeout(8500) })
          if (res.ok && !res.headers.get('content-type')?.includes('html')) {
            raw = await res.text()
            break
          }
        } catch {}
      }
      const rows = parseChannel(key, raw)
      if (!rows.length) throw Error()
      return { rows, saved: false }
    } catch {
      return snapshot(key)
    }
  })()
  recent.set(key, { time: Date.now(), result })
  return result
}
export async function requestBatch(topic: string, force = false, savedOnly = false): Promise<Batch> {
  const keys = channels[topic] || []
  const results = await Promise.allSettled(
    keys.map((k) => (savedOnly ? snapshot(k) : channel(k, force))),
  )
  const fallback: string[] = [],
    rows: Datum[] = []
  for (const [i, r] of results.entries()) {
    if (r.status === 'rejected') {
      fallback.push(keys[i] + ' unavailable')
      continue
    }
    if (r.value.saved) fallback.push(keys[i])
    for (const row of r.value.rows) {
      if (topic === 'feed' && keys[i] === 'fire' && rows.length > 0 && row !== r.value.rows[0]) break
      if (row.at && !Number.isFinite(Date.parse(row.at))) continue
      if (row.end && !Number.isFinite(Date.parse(row.end))) delete row.end
      rows.push({ ...row, quality: row.quality ?? 'Reported', source: keys[i] })
    }
  }
  return { rows, fallback, updated: Date.now() }
}
