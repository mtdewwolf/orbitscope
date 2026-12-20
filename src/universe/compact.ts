import { readBinary, readCompressed } from '../compressed.ts'
import type { Datum } from '../observatory/catalog.ts'

type Key = 'starfield' | 'quasarfield'
type Match = { index: number; score: number }

// All numeric columns share one buffer. Labels and descriptions aren't needed for rendering.
export function decodeCompact(key: Key, buffer: ArrayBuffer) {
  const {
    format,
    count,
    kinds,
    key: stored,
  } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 0, 256)))
  if (
    format !== 2 ||
    stored !== key ||
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    !Array.isArray(kinds)
  )
    throw Error('Invalid ' + key + ' header')
  let offset = 256
  function column<T extends ArrayBufferView>(
    type: new (buffer: ArrayBuffer, offset: number, length: number) => T,
  ) {
    const view = new type(buffer, offset, count)
    offset += Math.ceil(view.byteLength / 4) * 4
    return view
  }
  const ra = column(Float32Array),
    dec = column(Float32Array)
  const redshift = key === 'quasarfield' ? column(Float32Array) : undefined
  const ly = column(Float32Array),
    mag = column(Int16Array),
    kind = column(Uint8Array)
  const id = key === 'starfield' ? column(Uint32Array) : undefined
  if (offset !== buffer.byteLength) throw Error('Wrong length for ' + key)
  return {
    key,
    count: count as number,
    kinds: kinds as string[],
    ra,
    dec,
    ly,
    mag,
    kind,
    id,
    redshift,
  }
}
export type CompactCatalog = ReturnType<typeof decodeCompact>
const cache = new Map<Key, Promise<CompactCatalog>>()
export function loadCompact(key: Key) {
  if (!cache.has(key))
    cache.set(
      key,
      readBinary('/observatory/' + key + '.gz')
        .then((bytes) => decodeCompact(key, bytes))
        .catch((error) => {
          cache.delete(key)
          throw error
        }),
    )
  return cache.get(key)!
}

// One offset per row avoids splitting millions of strings or rescanning the catalog per hit.
export function indexLines(text: string, count: number) {
  const offsets = new Uint32Array(count + 1)
  for (let i = 1; i <= count; i++) {
    const next = text.indexOf('\n', offsets[i - 1])
    if (next < 0) throw Error('Truncated catalog labels')
    offsets[i] = next + 1
  }
  if (offsets[count] !== text.length) throw Error('Unexpected catalog label count')
  let folded: string | undefined
  return {
    row: (i: number) => text.slice(offsets[i], offsets[i + 1] - 1),
    search(query: string, limit: number): Match[] {
      const q = query.trim().toLowerCase()
      if (q.length < 3 || q.includes('\n')) return []
      // Preserve UTF-16 indices even for names containing non-ASCII characters.
      folded ??= text.toLowerCase()
      const found: Match[] = []
      let pos = 0
      while (pos < folded.length) {
        const hit = folded.indexOf(q, pos)
        if (hit < 0) break
        let lo = 0,
          hi = count
        while (hi - lo > 1) {
          const mid = (lo + hi) >>> 1
          if (offsets[mid] <= hit) lo = mid
          else hi = mid
        }
        pos = offsets[lo + 1]
        const score = offsets[lo] !== hit ? 2 : hit + q.length === pos - 1 ? 0 : 1
        if (found.length < limit || score < found[found.length - 1].score) {
          const i = found.findIndex((m) => m.score > score)
          found.splice(i < 0 ? found.length : i, 0, { index: lo, score })
          if (found.length > limit) found.pop()
        }
        if (found.length === limit && found[limit - 1].score === 0) break
      }
      return found
    },
  }
}
type Lines = ReturnType<typeof indexLines>
const labels = new Map<string, Promise<Lines>>()
function lines(key: Key, part: 'names' | 'info', count: number) {
  const name = key + '-' + part
  if (!labels.has(name))
    labels.set(
      name,
      readCompressed('/observatory/' + name + '.gz')
        .then((text) => indexLines(text, count))
        .catch((e) => {
          labels.delete(name)
          throw e
        }),
    )
  return labels.get(name)!
}
export async function compactRow(c: CompactCatalog, i: number): Promise<Datum> {
  if (!Number.isInteger(i) || i < 0 || i >= c.count) throw Error('Invalid catalog index')
  const [names, info] = await Promise.all([
    lines(c.key, 'names', c.count),
    lines(c.key, 'info', c.count),
  ])
  const name = names.row(i)
  return {
    id: c.id ? String(c.id[i]) : 'q-' + name,
    name,
    kind: c.kinds[c.kind[i]],
    info: info.row(i),
    ra: c.ra[i],
    dec: c.dec[i],
    ly: c.ly[i] || undefined,
    mag: c.mag[i] === -32768 ? undefined : c.mag[i] / 100,
    redshift: c.redshift?.[i] ? +c.redshift[i].toFixed(4) : undefined,
    quality: 'Catalog',
  }
}
export async function compactSearch(c: CompactCatalog, query: string, limit: number) {
  const number = /^at[- ]?hyg\s*(\d+)$/i.exec(query)
  if (number && c.id) {
    const index = c.id.indexOf(Number(number[1]))
    return index < 0 ? [] : [{ index, score: 0 }]
  }
  const names = await lines(c.key, 'names', c.count)
  const hits = names.search(query, limit)
  // Proper names replace HIP numbers in the primary name column.
  if (c.id && /^hip\s*\d+$/i.test(query)) {
    const info = await lines(c.key, 'info', c.count)
    const hip = query.replace(/^hip\s*/i, 'HIP ')
    for (const hit of info.search(hip, limit)) {
      if (info.row(hit.index).split(' · ').includes(hip) && !hits.some((h) => h.index === hit.index))
        hits.unshift({ ...hit, score: 0 })
    }
  }
  return hits.slice(0, limit)
}
