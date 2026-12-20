import { iso, pretty, type Datum } from './catalog.ts'
import { isDeepSpaceId } from '../solar/deepspace.ts'

export function missionReports(value: unknown): Datum[] {
  if (!Array.isArray(value)) throw Error('Expected an array of reports')
  return value
    .flatMap((r) => {
      if (
        !r ||
        typeof r.id !== 'string' ||
        typeof r.at !== 'string' ||
        !Number.isFinite(Date.parse(r.at)) ||
        !/T.*(Z|[+-]\d\d:\d\d)$/.test(r.at)
      )
        return []
      const fields = []
      for (const [key, unit] of [
        ['powerW', 'W available'],
        ['fuelKg', 'kg propellant'],
        ['remainingDays', 'days estimated remaining'],
      ]) {
        if (Number.isFinite(r[key]) && r[key] >= 0) fields.push(pretty(r[key]) + ' ' + unit)
      }
      const coords =
        Number.isFinite(r.ra) &&
        r.ra >= 0 &&
        r.ra < 360 &&
        Number.isFinite(r.dec) &&
        Math.abs(r.dec) <= 90
      if (coords) fields.push('Pointing · RA ' + pretty(r.ra) + '° Dec ' + pretty(r.dec) + '°')
      if (!fields.length) return []
      const target = isDeepSpaceId(r.id) ? 'deep:' + r.id : r.id === 'JWST' ? 'JWST' : undefined
      return [
        {
          id: r.id + '-' + r.at,
          name: String(r.name || r.id),
          kind: 'Mission telemetry',
          quality: 'Reported' as const,
          at: iso(Date.parse(r.at)),
          info: fields.join(' · '),
          target,
          ra: coords ? r.ra : undefined,
          dec: coords ? r.dec : undefined,
        },
      ]
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}
