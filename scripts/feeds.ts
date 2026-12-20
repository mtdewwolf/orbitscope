import type { PreviewServer, ViteDevServer } from 'vite'
import endpoints from './observatory.json'

// Only these public feeds are available. Never forward arbitrary URLs or client headers.
const feeds = new Map<string, string>(
  Object.entries(endpoints).filter(([name]) =>
    [
      'grace',
      'kp',
      'mag',
      'wind',
      'sw',
      'protons',
      'flares',
      'spots',
      'aurora',
      'dsn',
      'people',
      'sent',
      'fire',
      'flare',
      'socrates',
      'decays',
      'biolit',
    ].includes(name),
  ),
)
feeds.set(
  'neutrons',
  'https://www.nmdb.eu/nest/draw_graph.php?formchk=1&stations[]=OULU&output=ascii&tabchoice=revori&dtype=corr_for_efficiency&date_choice=last&last_days=2&yunits=0&tresolution=60',
)
feeds.set('targets', 'https://www.stsci.edu/jwst/science-execution/observing-schedules')
feeds.set('gcn', 'https://gcn.nasa.gov/circulars')
const circulars = new Map<string, { at: string; ra?: number; dec?: number }>()
async function localization(id: string) {
  if (circulars.has(id)) return circulars.get(id)
  try {
    const res = await fetch('https://gcn.nasa.gov/circulars/' + id + '.json', {
      signal: AbortSignal.timeout(3500),
    })
    if (!res.ok) return
    const data = await res.json()
    const matches = Array.from(
      String(data.body).matchAll(
        /\bR\.?A\.?\s*(?:\(J2000\))?\s*[:=]\s*(\d{1,3}\.\d+)\s*(?:deg(?:rees?)?|°)?[ ,;\r\n\t]+Dec\.?\s*(?:\(J2000\))?\s*[:=]\s*([+-]?\d{1,2}\.\d+)\s*(?:deg(?:rees?)?\b|°)/gi,
      ),
    )
    const at = new Date(data.createdOn).toISOString()
    const result =
      matches.length === 1 && +matches[0][1] < 360 && Math.abs(+matches[0][2]) <= 90
        ? { at, ra: +matches[0][1], dec: +matches[0][2] }
        : { at }
    if (circulars.size >= 100) circulars.delete(circulars.keys().next().value!)
    circulars.set(id, result)
    return result
  } catch {
    return undefined
  }
}
const cache = new Map<string, { until: number; load: Promise<string> }>()
async function read(key: string, url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw Error('Feed unavailable')
  const raw = await response.text()
  if (key === 'neutrons') {
    const points = Array.from(
      raw.matchAll(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d);\s*(\d+(?:\.\d+)?)\s*$/gm),
      (m) => [m[1] + 'T' + m[2] + 'Z', Number(m[3])],
    )
    if (!points.length) throw Error('Station unavailable')
    return JSON.stringify(points)
  }
  if (key === 'targets') {
    const schedules = [
      ...new Set(
        raw.match(
          /\/files\/live\/sites\/www\/files\/home\/jwst\/science-execution\/observing-schedules\/_documents\/\d{8}_report_\d{8}\.txt/g,
        ),
      ),
    ]
      .sort()
      .slice(-2)
    if (!schedules.length) throw Error('Schedule unavailable')
    const data = await Promise.all(
      schedules.map(async (path) => {
        const file = await fetch(new URL(path, url), { signal: AbortSignal.timeout(6000) })
        if (!file.ok) throw Error('Schedule unavailable')
        return file.text()
      }),
    )
    return JSON.stringify(data.join('\n'))
  }
  if (key === 'gcn') {
    const rows = Array.from(
      raw.matchAll(/"circularId":(\d+),"subject":\["((?:[^"\\]|\\.)*)"/g),
      (m) => ({ id: m[1], title: JSON.parse('"' + m[2] + '"') }),
    )
    if (!rows.length) throw Error('Missing circulars')
    await Promise.all(
      rows.slice(0, 4).map(async (row) => Object.assign(row, await localization(row.id))),
    )
    return JSON.stringify(rows)
  }
  if (key === 'socrates') {
    if (!raw.includes('NORAD') || !raw.includes('table-socrates.php'))
      throw Error('SOCRATES unavailable')
    return raw
  }
  if (key === 'decays') {
    if (!raw.includes('id="tableID"') || !raw.includes('Impending Decays'))
      throw Error('Decay list unavailable')
    return raw
  }
  if (key !== 'dsn') JSON.parse(raw)
  return raw
}
export function serveObservatory(server: ViteDevServer | PreviewServer) {
  server.middlewares.use('/api/observatory', async (req, res) => {
    const key = (req.url ?? '').slice(1),
      url = feeds.get(key)
    if (!url) {
      res.statusCode = 404
      res.end()
      return
    }
    let record = cache.get(key)
    if (!record || record.until < Date.now()) {
      record = {
        until:
          Date.now() +
          (['socrates', 'decays'].includes(key)
            ? 14400000
            : ['neutrons', 'targets', 'fire', 'sent', 'spots', 'people', 'biolit'].includes(key)
              ? 3600000
              : 300000),
        load: read(key, url),
      }
      cache.set(key, record)
    }
    try {
      const content = await record.load
      res.setHeader(
        'Content-Type',
        key === 'dsn'
          ? 'application/xml'
          : key === 'socrates' || key === 'decays'
            ? 'text/plain; charset=utf-8'
            : 'application/json',
      )
      res.end(content)
    } catch {
      res.statusCode = 503
      res.end()
    }
  })
}
