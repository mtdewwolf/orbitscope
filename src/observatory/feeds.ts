import { missionReports } from './telemetry.ts'
import { parseSchedule } from './schedule.ts'
import { readCompressed } from '../compressed.ts'
import urls from '../../scripts/observatory.json' with { type: 'json' }
import { archives, iso, pretty, type Datum } from './catalog.ts'

export const channels: Record<string, string[]> = {
  targets: ['targets'],
  sun: ['flare', 'flares'],
  grace: ['grace'],
  activity: ['gcn', 'flares', 'kp', 'grace'],
  feed: ['flares', 'kp', 'flare', 'gcn', 'fire', 'grace'],
  weather: ['kp', 'neutrons', 'wind', 'mag', 'spots', 'protons', 'sw', 'flares', 'flare'],
  aurora: ['aurora'],
  links: ['dsn', ...(import.meta.env?.VITE_MISSION_REPORTS_URL ? ['telemetry'] : [])],
  crew: ['people'],
  sent: ['sent'],
  fire: ['fire'],
  notices: ['gcn'],
  conjunctions: ['socrates'],
  traffic: ['decays'],
  biosignatures: ['biolit'],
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
function decodeHtml(s: string) {
  return s
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
function cells(rowHtml: string) {
  return Array.from(rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), (m) => m[1])
}
function parseUtcStamp(s: string) {
  const m = s.trim().match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d(?:\.\d+)?)(?:Z|\s*UTC)?$/i)
  if (!m) return NaN
  const t = Date.parse(m[1] + 'T' + m[2] + 'Z')
  return Number.isFinite(t) && iso(t).slice(0, 10) === m[1] ? t : NaN
}
function parseSocrates(raw: string): Datum[] {
  const asOf = raw.match(/Data current as of\s+([^<]+UTC)/i)?.[1]?.trim()
  const trs = Array.from(raw.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), (m) => cells(m[1]))
  const out: Datum[] = []
  const seen = new Set<string>()
  for (let i = 0; i < trs.length - 1; i++) {
    const a = trs[i],
      b = trs[i + 1]
    if (a.length < 7 || b.length < 6) continue
    const cat1 = Number(decodeHtml(a[1])),
      cat2 = Number(decodeHtml(b[1]))
    const tca = parseUtcStamp(decodeHtml(a[4]))
    const rangeKm = Number(decodeHtml(a[5])),
      relSpeed = Number(decodeHtml(a[6]))
    const maxProb = Number(decodeHtml(b[4])),
      dilutionKm = Number(decodeHtml(b[5]))
    if (
      !Number.isSafeInteger(cat1) ||
      !Number.isSafeInteger(cat2) ||
      cat1 <= 0 ||
      cat2 <= 0 ||
      !Number.isFinite(tca) ||
      !Number.isFinite(rangeKm) ||
      !Number.isFinite(relSpeed) ||
      !Number.isFinite(maxProb) ||
      maxProb < 0 ||
      maxProb > 1
    )
      continue
    const rawName1 = decodeHtml(a[2]),
      rawName2 = decodeHtml(b[2])
    const clean = (n: string) => n.replace(/\s*\[[^\]]+\]\s*$/, '').trim()
    const name1 = clean(rawName1) || 'NORAD ' + cat1
    const name2 = clean(rawName2) || 'NORAD ' + cat2
    const probText =
      maxProb >= 1
        ? '100%'
        : maxProb >= 1e-6
          ? (maxProb * 100).toPrecision(3) + '%'
          : maxProb.toExponential(2)
    let id = 'socrates-' + cat1 + '-' + cat2 + '-' + tca
    if (seen.has(id)) id += '-' + i
    seen.add(id)
    out.push({
      id,
      name: name1 + ' × ' + name2,
      kind: 'SOCRATES screen',
      quality: 'Forecast',
      at: iso(tca),
      separation: rangeKm,
      speed: relSpeed,
      target: 'sat:' + cat1 + ':' + cat2,
      info: [
        'Max possible probability ' +
          probText +
          ' (CelesTrak SOCRATES worst-case GP upper bound, not measured CDM covariance)',
        rangeKm.toFixed(3) + ' km min range',
        relSpeed.toFixed(2) + ' km/s relative',
        Number.isFinite(dilutionKm) ? 'dilution ' + dilutionKm.toFixed(3) + ' km' : '',
        'NORAD ' + cat1 + ' / ' + cat2,
        asOf ? 'run ' + asOf : '',
      ]
        .filter(Boolean)
        .join(' · '),
      url: 'https://celestrak.org/SOCRATES/table-socrates.php?NAME=,&ORDER=MAXPROB&MAX=50',
    })
    i++
  }
  return out
}
function parseDecays(raw: string): Datum[] {
  const bodyMatch = raw.match(/<table[^>]*id=["']?tableID["']?[^>]*>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i)
  if (!bodyMatch) return []
  const trs = Array.from(bodyMatch[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), (m) => cells(m[1]))
  const out: Datum[] = []
  const seen = new Set<string>()
  for (const cols of trs) {
    if (cols.length < 9) continue
    const intdes = decodeHtml(cols[0].replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ''))
    const norad = Number(decodeHtml(cols[1]))
    const name = decodeHtml(cols[2].replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ''))
    const period = Number(decodeHtml(cols[3]))
    const apogee = Number(decodeHtml(cols[4]))
    const perigee = Number(decodeHtml(cols[5]))
    const kindTag = decodeHtml(cols[6].replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ''))
    const ageDays = Number(decodeHtml(cols[7]))
    const decayRaw = decodeHtml(cols[8])
    if (!Number.isSafeInteger(norad) || norad <= 0 || !name) continue
    const decayMs = parseUtcStamp(decayRaw)
    const id = 'decay-' + norad
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      name: name + ' · NORAD ' + norad,
      kind: 'Impending decay',
      quality: 'Forecast',
      ...(Number.isFinite(decayMs)
        ? { at: iso(decayMs), reentry: { norad } }
        : { target: 'sat:' + norad }),
      info: [
        Number.isFinite(decayMs)
          ? 'CelesTrak SGP4 estimated decay (no official TIP uncertainty window)'
          : 'CelesTrak impending decay watch (decay epoch not converged)',
        Number.isFinite(apogee) && Number.isFinite(perigee)
          ? apogee + ' × ' + perigee + ' km'
          : '',
        Number.isFinite(period) ? period.toFixed(2) + ' min period' : '',
        kindTag || '',
        intdes || '',
        Number.isFinite(ageDays) ? 'GP age ' + ageDays.toFixed(2) + ' d' : '',
      ]
        .filter(Boolean)
        .join(' · '),
      url: 'https://celestrak.org/NORAD/elements/estimate-decay.php?CATNR=' + norad,
    })
  }
  return out
}
function parseBioLit(data: {
  resultList?: {
    result?: {
      id?: string
      source?: string
      pmid?: string
      doi?: string
      title?: string
      authorString?: string
      journalTitle?: string
      bookOrReportDetails?: { publisher?: string }
      pubYear?: string
      pubType?: string
      firstPublicationDate?: string
    }[]
  }
}): Datum[] {
  const list = data?.resultList?.result
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: Datum[] = []
  for (const r of list) {
    const title = decodeHtml(String(r.title || '')).replace(/\.$/, '')
    const rawId = r.pmid || r.id || r.doi
    if (!title || !rawId) continue
    const id = 'epmc-' + rawId
    if (seen.has(id)) continue
    seen.add(id)
    const preprint = /preprint/i.test(String(r.pubType || '')) || r.source === 'PPR'
    const venue = r.journalTitle || r.bookOrReportDetails?.publisher || (preprint ? 'Preprint server' : '')
    const date =
      typeof r.firstPublicationDate === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.firstPublicationDate)
        ? r.firstPublicationDate
        : undefined
    const authors = r.authorString
      ? r.authorString.length > 90
        ? r.authorString.slice(0, 87).trimEnd() + '…'
        : r.authorString
      : ''
    const url = r.doi
      ? 'https://doi.org/' + encodeURIComponent(r.doi).replace(/%2F/gi, '/')
      : r.source && r.id
        ? 'https://europepmc.org/article/' + encodeURIComponent(r.source) + '/' + encodeURIComponent(r.id)
        : 'https://europepmc.org/'
    out.push({
      id,
      name: title,
      kind: preprint ? 'Preprint' : 'Peer-reviewed study',
      quality: preprint ? 'Candidate' : 'Reported',
      ...(date ? { at: date } : {}),
      info: [
        preprint ? 'Preprint (not peer-reviewed)' : 'Peer-reviewed via Europe PMC',
        venue,
        !date && r.pubYear ? r.pubYear : '',
        authors,
      ]
        .filter(Boolean)
        .join(' · '),
      url,
    })
  }
  return out
}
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
  if (key === 'socrates') return parseSocrates(raw)
  if (key === 'decays') return parseDecays(raw)
  const data = JSON.parse(raw)
  if (key === 'biolit') return parseBioLit(data)
  if (key === 'grace') {
    type Report = {
      superevent_id: string
      category: string
      created: string
      labels: string[]
      far?: number
    }
    const reports: Report[] = data.superevents
    return reports
      .flatMap((event): Datum[] => {
        const id = event.superevent_id
        if (
          event.category !== 'Production' ||
          !/^S\d{6}[a-z]+$/.test(id) ||
          !Array.isArray(event.labels)
        )
          return []
        const time = typeof event.created === 'string' ? parseUtcStamp(event.created) : NaN
        if (!Number.isFinite(time)) return []
        const retracted = event.labels.some((label) => /RETRACT/i.test(label))
        const low = event.labels.some((label) => label.startsWith('LOW_SIGNIF'))
        const kind = retracted ? 'Retracted' : low ? 'Low significance' : 'GW candidate'
        return [
          {
            id,
            name: 'GraceDB ' + id,
            kind,
            quality: retracted ? 'Reported' : 'Candidate',
            at: iso(time),
            url: 'https://gracedb.ligo.org/superevents/' + id + '/view/',
            info: retracted
              ? 'The candidate was retracted.'
              : 'Gravitational-wave candidate · ' +
                (low ? 'low significance · ' : '') +
                (event.far != null && Number.isFinite(event.far) && event.far >= 0
                  ? 'false alarm rate ' + event.far.toExponential(2) + ' Hz'
                  : 'false alarm rate unavailable'),
          },
        ]
      })
      .sort((a, b) => b.at!.localeCompare(a.at!))
  }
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
      kind: /icecube|neutrino|km3net/i.test(x.title)
        ? 'Neutrino'
        : /GRB|gamma-ray burst/i.test(x.title)
          ? 'Gamma-ray burst'
          : /kilonova|tidal disruption|\bTDE\b|supernova|SN 20/i.test(x.title)
            ? /kilonova/i.test(x.title)
              ? 'Kilonova'
              : /tidal disruption|\bTDE\b/i.test(x.title)
                ? 'Tidal disruption'
                : 'Supernova'
            : /ligo|lvc|gw[0-9]|gravitational|kagra|virgo/i.test(x.title)
              ? 'Gravity'
              : /frb|fast radio burst|chime/i.test(x.title)
                ? 'Fast radio burst'
                : /magnetar|SGR /i.test(x.title)
                  ? 'Magnetar'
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
      (a: { time_tag: string }, b: { time_tag: string }) =>
        a.time_tag?.localeCompare(b.time_tag) ?? 0,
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
  const ttl = key === 'socrates' || key === 'decays' ? 1800000 : 300000
  if (!force && prev && Date.now() - prev.time < ttl) return prev.result
  const result = (async () => {
    try {
      const url = urls[key as keyof typeof urls]
      let raw = ''
      for (const endpoint of key === 'telemetry'
        ? [import.meta.env.VITE_MISSION_REPORTS_URL]
        : ['/api/observatory/' + key, ...(url && key !== 'flare' ? [url] : [])]) {
        try {
          const res = await fetch(endpoint, { signal: AbortSignal.timeout(8500) })
          const allowHtml =
            endpoint.startsWith('https://') && (key === 'socrates' || key === 'decays')
          if (res.ok && (allowHtml || !res.headers.get('content-type')?.includes('html'))) {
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
export async function requestBatch(
  topic: string,
  force = false,
  savedOnly = false,
  sources?: string[],
): Promise<Batch> {
  const keys = (channels[topic] || []).filter((k) => !sources || sources.includes(k))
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
