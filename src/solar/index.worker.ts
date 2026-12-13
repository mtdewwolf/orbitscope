import { extract } from './catalog'

// Keep a single text buffer and offsets rather than 1.6 million JS objects.
async function createIndex(count: number) {
  const names = await extract('names')
  const lower = names.toLowerCase()
  const starts = new Uint32Array(count + 1)
  let rows = 1
  for (let i = 0; i < names.length; i++) if (names.charCodeAt(i) === 10) starts[rows++] = i + 1
  if (rows !== count) throw Error('Index mismatch')
  starts[count] = names.length + 1
  return { names, lower, starts }
}
let ready: ReturnType<typeof createIndex> | undefined
let latest = 0
self.onmessage = async ({ data: { query, count, numbered, limit, id } }) => {
  latest = id
  try {
    const { names, lower, starts } = await (ready ??= createIndex(count))
    if (id !== latest) return
    const rows = new Set<number>()
    if (/^\d+$/.test(query) && +query > 0 && +query <= numbered) rows.add(+query - 1)
    if (query) {
      const exact = lower.indexOf('\n' + query + '\n')
      let pos = 0
      while (rows.size < limit + 1) {
        const found = lower.indexOf(query, pos)
        if (found < 0) break
        let l = 0,
          r = count
        while (l + 1 < r) {
          const mid = (l + r) >>> 1
          if (starts[mid] <= found) l = mid
          else r = mid
        }
        rows.add(l)
        pos = starts[l + 1]
      }
      if (exact >= 0) rows.add(starts.indexOf(exact + 1))
    } else for (let i = 0; i < Math.min(limit + 1, count); i++) rows.add(i)
    const matches = Array.from(rows, (row) => ({
      id: 'a' + (row + 1),
      name: names.slice(starts[row], starts[row + 1] - 1),
      kind: 'Asteroid',
      number: row < numbered ? row + 1 : undefined,
    }))
    self.postMessage({ id, matches })
  } catch {
    ready = undefined
    self.postMessage({ id, error: true })
  }
}
