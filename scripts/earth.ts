import { parse } from 'csv-parse/sync'
import type { Entry } from '../src/orbits.ts'

type Classification = Pick<Entry, 'OBJECT_TYPE' | 'LAUNCH_DATE'>

export function classifications(csv: string) {
  const types = new Map<number, Classification>()
  const rows: Record<string, string>[] = parse(csv, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
  })
  for (const { NORAD_CAT_ID, OBJECT_TYPE, ORBIT_CENTER, DECAY_DATE, LAUNCH_DATE } of rows) {
    if (ORBIT_CENTER === 'EA' && !DECAY_DATE && (OBJECT_TYPE === 'DEB' || OBJECT_TYPE === 'R/B')) {
      types.set(+NORAD_CAT_ID, { OBJECT_TYPE, LAUNCH_DATE })
    }
  }
  return types
}

// GP name searches can overlap and can also return payloads. SATCAT is
// authoritative for object type and decay status.
export function matchDebris(types: Map<number, Classification>, entries: Entry[]) {
  const objects = new Map<number, Entry>()
  for (const entry of entries) {
    const id = entry.NORAD_CAT_ID
    const type = types.get(id)
    const previous = objects.get(id)
    if (type && (!previous || previous.EPOCH < entry.EPOCH)) objects.set(id, { ...entry, ...type })
  }
  return Array.from(objects.values())
}

export class SourceResponseError extends Error {}
async function download(url: string) {
  const res = await fetch(url, {
    redirect: 'manual',
    headers: { 'User-Agent': 'OrbitScope/1.0', 'Accept-Encoding': 'gzip, br' },
    signal: AbortSignal.timeout(18000),
  })
  if (res.status !== 200) {
    const reason = (await res.text().catch(() => ''))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200)
    throw new SourceResponseError(
      'CelesTrak returned HTTP ' + res.status + ' for ' + url + ' ' + reason,
    )
  }
  return res.text()
}
export function parseElements(csv: string) {
  const rows: Entry[] = parse(csv, { columns: true, skip_empty_lines: true, bom: true })
  if (
    !rows.length ||
    !rows.every(
      (o) =>
        o.OBJECT_NAME &&
        +o.NORAD_CAT_ID > 0 &&
        +o.MEAN_MOTION > 0 &&
        [
          o.ECCENTRICITY,
          o.INCLINATION,
          o.RA_OF_ASC_NODE,
          o.ARG_OF_PERICENTER,
          o.MEAN_ANOMALY,
          o.BSTAR,
          o.MEAN_MOTION_DOT,
          o.MEAN_MOTION_DDOT,
        ].every((value) => String(value).trim() !== '' && Number.isFinite(+value)) &&
        Number.isFinite(Date.parse(o.EPOCH)),
    )
  )
    throw Error('Invalid GP catalog')
  return rows.map((row) => ({ ...row, NORAD_CAT_ID: +row.NORAD_CAT_ID }))
}
async function gp(query: string) {
  return parseElements(
    await download('https://celestrak.org/NORAD/elements/gp.php?' + query + '&FORMAT=CSV'),
  )
}

export async function refreshActive() {
  const items = await gp('GROUP=active')
  if (!items.some((item) => item.NORAD_CAT_ID === 25544)) throw Error('Incomplete active catalog')
  return items
}

export async function refreshDebris() {
  const types = classifications(await download('https://celestrak.org/pub/satcat.csv'))
  const objects = matchDebris(types, [...(await gp('NAME=DEB')), ...(await gp('NAME=R%2FB'))])
  if (!objects.some((o) => o.OBJECT_TYPE === 'R/B') || !objects.some((o) => o.OBJECT_TYPE === 'DEB'))
    throw Error('Incomplete debris catalog')
  return objects
}
