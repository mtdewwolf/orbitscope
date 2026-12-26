import { useState, useRef, useEffect, useMemo, type RefObject } from 'react'
import { Search, X, ChevronRight, Orbit, Moon, Sun, Waypoints } from 'lucide-react'
import { webb, matchesWebb } from './webb'
import { releaseIdleIndex } from './idleIndex'
import { resolveObject, type Catalog } from './catalog'
import type { ObjectInfo, SolarObject } from './dynamics'

type Props = {
  catalog: Catalog | null
  open: boolean
  show: () => void
  close: () => void
  input: RefObject<HTMLInputElement | null>
  select: (o: SolarObject) => void
}
const types = ['All', 'Planets', 'Dwarfs', 'Moons', 'Asteroids', 'Comets'] as const
export function SolarSearch({ catalog, open, show, close, input, select }: Props) {
  const [category, setCategory] = useState<(typeof types)[number]>('All')
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(40)
  const [cursor, setCursor] = useState(0)
  const [response, setResponse] = useState<{ key: string; items: ObjectInfo[] } | null>(null)
  const [error, setError] = useState('')
  const worker = useRef<Worker | null>(null)
  const sequence = useRef(0)
  const pendingEnter = useRef<string | null>(null)
  const selected = useRef(0)
  const query = text.trim().toLowerCase().replace(/^#/, '')
  const minorSearch = category === 'Asteroids' || (category === 'All' && query !== '')
  const key = JSON.stringify([category, query, limit])
  const busy = open && minorSearch && response?.key !== key
  const remote = response?.key === key ? response.items : undefined
  const usingIndex = !!catalog && open && minorSearch
  useEffect(() => {
    if (!usingIndex) return releaseIdleIndex(worker)
  }, [usingIndex])
  useEffect(
    () => () => {
      worker.current?.terminate()
      worker.current = null
    },
    [],
  )
  useEffect(() => {
    if (!open) {
      setText('')
      setCategory('All')
      selected.current++
    }
  }, [open])
  useEffect(() => {
    selected.current++
    setCursor(0)
    setLimit(40)
    document.querySelector('.solar-results')?.scrollTo(0, 0)
  }, [category, text, open])
  useEffect(() => {
    const id = ++sequence.current
    setError('')
    if (pendingEnter.current !== key || !open) pendingEnter.current = null
    setResponse(null)
    if (!catalog || !open || !minorSearch) return
    const w = (worker.current ??= new Worker(new URL('./index.worker.ts', import.meta.url), {
      type: 'module',
    }))
    w.onmessage = ({ data }) => {
      if (sequence.current !== data.id) return
      if (data.error) {
        pendingEnter.current = null
        setError('Asteroid index unavailable. Reopen search to retry.')
      }
      setResponse({ key, items: data.matches ?? [] })
    }
    w.onerror = () => {
      pendingEnter.current = null
      setResponse({ key, items: [] })
      setError('Could not read the asteroid index.')
    }
    w.postMessage({
      query: query.replace(/[()]/g, ''),
      id,
      limit: limit + 30,
      count: catalog.minorCount,
      numbered: catalog.numbered,
    })
  }, [query, category, catalog, open, limit, minorSearch])
  const matches = useMemo(() => {
    if (!catalog) return []
    const { planets, comets, asteroids, moons, dwarfs } = catalog
    const pool =
      category === 'All'
        ? catalog.all
        : category === 'Planets'
          ? planets
          : category === 'Moons'
            ? moons
            : category === 'Dwarfs'
              ? dwarfs
              : category === 'Comets'
                ? comets
                : asteroids
    const q = query.replace(/[()]/g, '')
    const list: ObjectInfo[] = pool.filter(
      (o) =>
        !q ||
        (o.id === webb.id && matchesWebb(q)) ||
        (o.name + ' ' + (o.parent || '') + ' ' + o.kind + ' ' + (o.number || ''))
          .toLowerCase()
          .includes(q),
    )
    if (minorSearch && remote) for (const row of remote) if (!catalog.map.has(row.id)) list.push(row)
    if (!q && category === 'All')
      return [
        catalog.map.get('Sun')!,
        ...planets,
        webb,
        ...dwarfs,
        moons[0],
        ...comets.slice(0, 2),
        ...asteroids.slice(0, 8),
      ]
    const score = (o: ObjectInfo) =>
      o.id === webb.id && matchesWebb(q) && q.length >= 3
        ? -1
        : String(o.number) === q || o.name.toLowerCase() === q
          ? 0
          : o.name.toLowerCase().startsWith(q)
            ? 1
            : 2
    if (q) list.sort((a, b) => score(a) - score(b))
    return list
  }, [query, category, remote, catalog, minorSearch])
  async function pick(info: ObjectInfo) {
    if (!catalog) return
    const id = ++selected.current
    try {
      const obj = await resolveObject(catalog, info)
      if (id === selected.current) {
        select(obj)
        close()
      }
    } catch {
      setError('Orbit download failed. Select the object to retry.')
    }
  }
  useEffect(() => {
    if (!busy && pendingEnter.current === key) {
      pendingEnter.current = null
      if (matches[cursor]) pick(matches[cursor])
    }
  }, [matches, busy, cursor])
  return (
    <div className={'search pop solar-search ' + (open ? 'open' : '')} data-pop>
      <Search size={18} />
      <input
        ref={input}
        placeholder="Search the Solar System"
        aria-label="Search the Solar System"
        onFocus={show}
        onClick={show}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          if (e.key === 'Enter') {
            if (busy) pendingEnter.current = key
            else if (matches[cursor]) pick(matches[cursor])
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const n = Math.max(
              0,
              Math.min(limit - 1, matches.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1)),
            )
            setCursor(n)
            document.getElementById('solar-result' + n)?.scrollIntoView({ block: 'nearest' })
          }
        }}
      />
      {open ? (
        <button aria-label="Close search" onClick={close}>
          <X size={17} />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
      {open && (
        <section className="panel solar-pop">
          <div className="categories">
            {types.map((t) => (
              <button key={t} aria-pressed={t === category} onClick={() => setCategory(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className="solar-results menu">
            <h4>
              {!catalog
                ? 'Opening catalog…'
                : category === 'All' && !query
                  ? 'Explore ' + catalog.count.toLocaleString('en-US') + ' objects'
                  : busy
                    ? 'Searching catalog…'
                    : matches.length > limit
                      ? 'Showing first ' + limit + ' matches'
                      : matches.length + ' matches'}
            </h4>
            {error && <p role="alert">{error}</p>}
            {matches.slice(0, limit).map((o, i) => (
              <button
                key={o.id}
                id={'solar-result' + i}
                className={i === cursor ? 'hover' : ''}
                onClick={() => pick(o)}
              >
                {o.kind === 'Spacecraft' ? (
                  <img src="/solar/webb.svg" width={18} alt="" />
                ) : o.kind === 'Moon' ? (
                  <Moon />
                ) : o.kind === 'Star' ? (
                  <Sun />
                ) : o.kind === 'Comet' ? (
                  <Waypoints />
                ) : (
                  <Orbit />
                )}
                <b>{o.name}</b>
                <small>{o.parent ?? (o.number ? '#' + o.number + ' · ' : '') + o.kind}</small>
                <ChevronRight />
              </button>
            ))}
            {matches.length > limit && (
              <button className="load-more" onClick={() => setLimit(limit + 80)}>
                Show more
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
