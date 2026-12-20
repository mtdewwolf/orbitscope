import { table } from '../observatory/feeds.ts'
import type { CosmicObject } from '../cosmos/catalog.ts'
import { loadCompact, compactRow, compactSearch } from './compact.ts'
import { cosmicRecord, mappable } from './fields.ts'

const priority = {
  quasars: 0,
  voids: 1,
  filaments: 1,
  lensing: 0,
  clusters: 1,
  seti: 2,
  stars: 3,
  pulsars: 4,
  ngc: 5,
  worlds: 6,
}
type Key = keyof typeof priority
export type DeepSkyHit = { key: Key; object: CosmicObject; score: number }

const tables = new Map<string, ReturnType<typeof table>>()
export function fieldTable(key: string) {
  if (!tables.has(key))
    tables.set(
      key,
      table(key).catch((e) => {
        tables.delete(key)
        throw e
      }),
    )
  return tables.get(key)!
}
async function matches(key: Key, q: string, limit: number): Promise<DeepSkyHit[]> {
  if (key === 'stars' || key === 'quasars') {
    const catalog = await loadCompact(key === 'stars' ? 'starfield' : 'quasarfield')
    const hits = await compactSearch(catalog, q, limit)
    return Promise.all(
      hits.map(async (hit) => ({
        key,
        object: cosmicRecord({ ...(await compactRow(catalog, hit.index)), source: key }),
        score: hit.score,
      })),
    )
  }
  const rows = await fieldTable(key)
  const hits = []
  for (const row of rows) {
    if (!mappable(row)) continue
    const name = row.name.toLowerCase()
    const score =
      name === q || row.id.toLowerCase() === q
        ? 0
        : name.startsWith(q)
          ? 1
          : name.includes(q)
            ? 2
            : row.info.toLowerCase().includes(q)
              ? 3
              : 4
    if (score === 4) continue
    hits.push({ row, score })
  }
  return hits
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ row, score }) => ({
      key,
      object: cosmicRecord(
        { ...row, source: key },
        key === 'worlds' && row.host ? rows.filter((r) => r.host === row.host) : undefined,
      ),
      score,
    }))
}
export async function searchDeepSky(query: string, limit = 24) {
  const keys = Object.keys(priority) as Key[]
  const result = await Promise.allSettled(
    keys.map((k) => matches(k, query.trim().toLowerCase(), limit)),
  )
  const failed = keys.filter((_, i) => result[i].status === 'rejected')
  const hits = result
    .flatMap((res) => (res.status === 'fulfilled' ? res.value : []))
    .sort(
      (a, b) =>
        a.score - b.score ||
        priority[a.key] - priority[b.key] ||
        a.object.name.localeCompare(b.object.name),
    )
    .slice(0, limit)
  return { hits, failed }
}
