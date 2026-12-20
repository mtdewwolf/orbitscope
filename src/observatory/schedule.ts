import { iso, type Datum } from './catalog.ts'
export function parseSchedule(raw: string): Datum[] {
  const visits: Datum[] = []
  for (const line of raw.split(/\r?\n/)) {
    const at = line.slice(58, 78),
      duration = line.slice(80, 91).match(/^(\d+)\/(\d\d):(\d\d):(\d\d)$/)
    if (!duration || !Number.isFinite(Date.parse(at)) || !at.endsWith('Z')) continue
    const [, days, h, m, s] = duration.map(Number)
    const visit = line.slice(0, 13).trim()
    visits.push({
      id: visit + '-' + at,
      name: line.slice(145, 178).trim() || visit,
      kind: line.slice(178, 210).trim() || 'Observation',
      info: [line.slice(93, 145).trim(), line.slice(210).trim(), visit].filter(Boolean).join(' · '),
      at,
      end: iso(Date.parse(at) + 1000 * (days * 86400 + h * 3600 + m * 60 + s)),
      quality: 'Scheduled',
      target: 'JWST',
    })
  }
  return visits
}
export function visitAt(rows: Datum[], time: number) {
  return rows.find((v) => v.at && v.end && Date.parse(v.at) <= time && Date.parse(v.end) > time)
}
