import { useEffect, useMemo, useState, useRef, type RefObject } from 'react'
import { Check, Plus, Search, X } from 'lucide-react'
import {
  defaults,
  debrisDefaults,
  isStarlink,
  isSpaceX,
  kind,
  title,
  type Track,
  type Entry,
} from './orbits'
import { webb, matchesWebb } from './solar/webb'
import { ObjectIcon } from './ObjectIcon'

type Props = {
  input: RefObject<HTMLInputElement | null>
  catalog: Map<number, Entry>
  tracks: Track[]
  debris: boolean
  category: EarthCategory
  setCategory: (category: EarthCategory) => void
  open: boolean
  show: () => void
  close: () => void
  select: (id: number) => void
}
const categories = ['All', 'Satellites', 'Starlink', 'SpaceX', 'Fragments', 'Rocket bodies'] as const
export type EarthCategory = (typeof categories)[number]
const featured = [...defaults, ...debrisDefaults]
  .map((o) => o.id)
  .concat([39084, 49260, 27424, 54234, 40697, 37849])

export function EarthSearch({
  input,
  catalog,
  tracks,
  debris,
  category,
  setCategory,
  open,
  show,
  close,
  select,
}: Props) {
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [limit, setLimit] = useState(50)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) setQuery('')
  }, [open])
  useEffect(() => {
    setHighlight(0)
    setLimit(50)
    list.current?.scrollTo(0, 0)
  }, [query, category, open])
  const entries = useMemo(() => {
    if (!open) return []
    const q = query
      .trim()
      .toLowerCase()
      .replace(/^norad\s*/, '')
      .replace(/space x/g, 'spacex')
      .replace(/starlink[ -]?(?=\d)/g, 'starlink-')
    const matches: Entry[] = []
    for (const entry of catalog.values()) {
      const group =
        entry.OBJECT_TYPE === 'R/B' ? 'Rocket bodies' : entry.OBJECT_TYPE ? 'Fragments' : 'Satellites'
      if (
        category === 'Starlink'
          ? !isStarlink(entry)
          : category === 'SpaceX'
            ? !isSpaceX(entry)
            : category !== 'All' && category !== group
      )
        continue
      const terms = entry.OBJECT_TYPE ? 'space debris space trash space junk' : ''
      if (
        q &&
        ![
          entry.OBJECT_NAME,
          title(entry),
          entry.OBJECT_ID,
          String(entry.NORAD_CAT_ID),
          kind(entry),
          group,
          isSpaceX(entry) ? 'spacex ' + entry.OBJECT_NAME : '',
          terms,
        ].some((s) => s?.toLowerCase().includes(q))
      )
        continue
      matches.push(entry)
    }
    const top = new Set(q ? [+q] : featured)
    if (category === 'SpaceX' || q === 'spacex')
      matches.sort((a, b) => Number(isStarlink(a)) - Number(isStarlink(b)))
    if ((category === 'SpaceX' && !q) || q === 'spacex') return matches
    return [
      ...matches.filter((m) => top.has(m.NORAD_CAT_ID)),
      ...matches.filter((m) => !top.has(m.NORAD_CAT_ID)),
    ]
  }, [open, catalog, category, query])
  const q = query.trim().replace(/^norad\s*/i, '')
  const showWebb =
    !debris && (category === 'All' || category === 'Satellites') && q.length >= 2 && matchesWebb(q)
  const results: (Entry | typeof webb)[] = showWebb ? [webb, ...entries] : entries
  function pick(index: number) {
    const result = results[index]
    if (!result) return
    if (!('NORAD_CAT_ID' in result)) {
      close()
      location.hash = '#jwst'
    } else select(result.NORAD_CAT_ID)
  }
  return (
    <div className={'search pop ' + (open ? 'open' : '')} data-pop>
      <Search size={18} />
      <input
        ref={input}
        placeholder={debris ? 'Search debris or NORAD ID' : 'Search objects or NORAD ID'}
        value={query}
        aria-label="Search objects or NORAD ID"
        onFocus={show}
        onClick={show}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results[highlight]) pick(highlight)
          if (e.key === 'Escape') close()
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const next = Math.max(
              0,
              Math.min(results.length - 1, highlight + (e.key === 'ArrowUp' ? -1 : 1)),
            )
            if (next >= limit) setLimit(limit + 50)
            setHighlight(next)
            requestAnimationFrame(() =>
              document.getElementById('result' + next)?.scrollIntoView({ block: 'nearest' }),
            )
          }
        }}
      />
      {open ? (
        <button aria-label="Close search" onClick={close}>
          <X size={18} />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
      {open && (
        <div className="panel solar-pop">
          <div className="categories satellite-categories">
            {categories
              .filter((c) => !debris || !['Satellites', 'Starlink', 'SpaceX'].includes(c))
              .map((c) => (
                <button
                  key={c}
                  aria-pressed={c === category}
                  onClick={() => {
                    setCategory(c)
                    input.current?.focus()
                  }}
                >
                  {c}
                </button>
              ))}
          </div>
          <div className="solar-results menu" ref={list}>
            <h4>
              {results.length
                ? results.length.toLocaleString('en-US') + ' objects · NORAD ID'
                : 'No matching objects'}
            </h4>
            {results.slice(0, limit).map((o, i) =>
              !('NORAD_CAT_ID' in o) ? (
                <button
                  key={o.id}
                  id={'result' + i}
                  className={highlight === i ? 'hover' : ''}
                  onClick={() => pick(i)}
                >
                  <img src="/solar/webb.svg" width={18} alt="" />
                  <b>{o.name}</b>
                  <small>Solar System · L2</small>
                </button>
              ) : (
                <button
                  id={'result' + i}
                  key={o.NORAD_CAT_ID}
                  title={kind(o) + ' · ' + o.OBJECT_ID}
                  data-type={o.OBJECT_TYPE}
                  className={highlight === i ? 'hover' : ''}
                  onClick={() => select(o.NORAD_CAT_ID)}
                >
                  <ObjectIcon entry={o} size={17} />
                  <b>{title(o)}</b>
                  <small>{o.NORAD_CAT_ID}</small>
                  {tracks.some((t) => t.id === o.NORAD_CAT_ID) ? <Check /> : <Plus />}
                </button>
              ),
            )}
            {limit < results.length && (
              <button className="load-more" onClick={() => setLimit(limit + 50)}>
                Show more
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
