import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Check,
  ChevronRight,
  CircleDot,
  Globe2,
  Moon,
  Orbit,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Sun,
  Waypoints,
  X,
} from 'lucide-react'
import {
  defaults,
  debrisDefaults,
  isSpaceX,
  isStarlink,
  kind,
  title,
  type Entry,
  type Track,
} from './orbits'
import { ObjectIcon } from './ObjectIcon'
import { releaseIdleIndex } from './solar/idleIndex'
import { resolveObject, type Catalog } from './solar/catalog'
import type { ObjectInfo, SolarObject } from './solar/dynamics'
import { matchesWebb, webb } from './solar/webb'
import { deepSpaceDefaultObjects, matchDeepSpace } from './solar/deepspace'
import {
  cosmicCatalog,
  formatLightYears,
  matchCosmic,
  totalExoplanetCount,
  type CosmicObject,
  type Exoplanet,
} from './cosmos/catalog'
import { schedule, type Launch } from './launches/data'
import type { Frame } from './layers'
import { queryCatalog } from './universe/workerClient'
import type { DeepSkyHit } from './universe/search'

export const searchCategories = [
  'All',
  'Cosmos',
  'Deep sky',
  'Planets',
  'Deep Space',
  'Moons',
  'Asteroids',
  'Comets',
  'Satellites',
  'Starlink',
  'SpaceX',
  'Debris',
  'Launches',
] as const
export type SearchCategory = (typeof searchCategories)[number]

type SearchItem =
  | { source: 'solar'; info: ObjectInfo; score: number }
  | { source: 'earth'; entry: Entry; score: number }
  | { source: 'launch'; mission: Launch; score: number }
  | { source: 'cosmos'; object: CosmicObject; planet?: Exoplanet; score: number }
  | { source: 'deep'; hit: DeepSkyHit; score: number }

type Props = {
  input: RefObject<HTMLInputElement | null>
  frame: Frame
  solarCatalog: Catalog | null
  earthCatalog: Map<number, Entry>
  tracks: Track[]
  launches: Launch[]
  category: SearchCategory
  setCategory: (category: SearchCategory) => void
  open: boolean
  show: () => void
  close: () => void
  onSelectSolar: (obj: SolarObject) => void
  onSelectEarth: (id: number) => void
  onSelectLaunch: (id: string) => void
  onSelectCosmic?: (obj: CosmicObject, planet?: Exoplanet) => void
}

const featuredEarth = [...defaults, ...debrisDefaults]
  .map((o) => o.id)
  .concat([44714, 39084, 49260, 27424, 54234])

export function UnifiedSearch({
  input,
  frame,
  solarCatalog,
  earthCatalog,
  tracks,
  launches,
  category,
  setCategory,
  open,
  show,
  close,
  onSelectSolar,
  onSelectEarth,
  onSelectLaunch,
  onSelectCosmic,
}: Props) {
  const [text, setText] = useState('')
  const [cursor, setCursor] = useState(0)
  const [limit, setLimit] = useState(50)
  const [response, setResponse] = useState<{ key: string; items: ObjectInfo[] } | null>(null)
  const [deepResult,setDeepResult]=useState<{query:string;hits:DeepSkyHit[];failed:string[]}>()
  const [error, setError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const worker = useRef<Worker | null>(null)
  const sequence = useRef(0)
  const pendingEnter = useRef<string | null>(null)
  const selectedRef = useRef(0)

  const rawQuery = text.trim()
  const query = rawQuery
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/^norad\s*/, '')
    .replace(/space x/g, 'spacex')
    .replace(/starlink[ -]?(?=\d)/g, 'starlink-')

  const minorSearch = category === 'Asteroids' || (category === 'All' && query.length >= 2)
  const key = JSON.stringify([category, query, limit])
  const searchDeep=open&&query.length>=3&&(category==='All'||category==='Deep sky')
  const deep=searchDeep&&deepResult?.query===query?deepResult:undefined
  const deepHits=deep?.hits
  const busy = (searchDeep&&!deep)||(open && !!solarCatalog && minorSearch && response?.key !== key)
  const remote = response?.key === key ? response.items : undefined

  useEffect(() => {
    if(!searchDeep){setDeepResult(undefined);return}
    let cancel: (()=>void)|undefined
    const timer=window.setTimeout(()=>{
      cancel=queryCatalog(query,result=>setDeepResult({...result,query}))
    },180)
    return ()=>{window.clearTimeout(timer); cancel?.()}
  },[searchDeep,query])

  const usingIndex = !!solarCatalog && open && minorSearch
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
      selectedRef.current++
    }
  }, [open])
  useEffect(() => {
    selectedRef.current++
    setCursor(0)
    setLimit(50)
    list.current?.scrollTo(0, 0)
  }, [category, text, open])

  useEffect(() => {
    const id = ++sequence.current
    setError('')
    if (pendingEnter.current !== key || !open) pendingEnter.current = null
    setResponse(null)
    if (!solarCatalog || !open || !minorSearch) return
    const w = (worker.current ??= new Worker(
      new URL('./solar/index.worker.ts', import.meta.url),
      { type: 'module' },
    ))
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
      count: solarCatalog.minorCount,
      numbered: solarCatalog.numbered,
    })
  }, [query, category, solarCatalog, open, limit, minorSearch, key])

  const results = useMemo<SearchItem[]>(() => {
    if (!open) return []
    const q = query.replace(/[()]/g, '')
    const items: SearchItem[] = []

    const wantSolar =
      category === 'All' ||
      category === 'Planets' ||
      category === 'Deep Space' ||
      category === 'Moons' ||
      category === 'Asteroids' ||
      category === 'Comets'
    const wantEarth =
      category === 'All' ||
      category === 'Satellites' ||
      category === 'Starlink' ||
      category === 'SpaceX' ||
      category === 'Debris'
    const wantLaunches = category === 'All' || category === 'Launches' || category === 'SpaceX'
    const wantCosmos =
      category === 'All' || category === 'Cosmos' || category === 'Deep sky'

    // Empty query curated starter view
    if (!q && category === 'All') {
      if (frame === 'cosmos') {
        for (const obj of cosmicCatalog) {
          items.push({ source: 'cosmos', object: obj, score: 0 })
        }
        return items
      }
      if (frame === 'earth') {
        for (const id of featuredEarth) {
          const entry = earthCatalog.get(id)
          if (entry) items.push({ source: 'earth', entry, score: 0 })
        }
        if (launches[0]) items.push({ source: 'launch', mission: launches[0], score: 1 })
        if (solarCatalog) {
          items.push({ source: 'solar', info: webb, score: 1 })
          for (const ds of deepSpaceDefaultObjects().slice(0, 3))
            items.push({ source: 'solar', info: ds, score: 1 })
          const moon = solarCatalog.moons[0]
          if (moon) items.push({ source: 'solar', info: moon, score: 1 })
          for (const p of solarCatalog.planets) items.push({ source: 'solar', info: p, score: 2 })
        }
      } else {
        if (solarCatalog) {
          items.push({ source: 'solar', info: solarCatalog.map.get('Sun')!, score: 0 })
          for (const p of solarCatalog.planets) items.push({ source: 'solar', info: p, score: 0 })
          items.push({ source: 'solar', info: webb, score: 0 })
          for (const ds of deepSpaceDefaultObjects())
            items.push({ source: 'solar', info: ds, score: 0 })
          for (const d of solarCatalog.dwarfs) items.push({ source: 'solar', info: d, score: 1 })
          if (solarCatalog.moons[0])
            items.push({ source: 'solar', info: solarCatalog.moons[0], score: 1 })
          for (const c of solarCatalog.comets.slice(0, 2))
            items.push({ source: 'solar', info: c, score: 1 })
        }
        for (const id of [25544, 20580, 44714, 29750]) {
          const entry = earthCatalog.get(id)
          if (entry) items.push({ source: 'earth', entry, score: 2 })
        }
        if (launches[0]) items.push({ source: 'launch', mission: launches[0], score: 2 })
        for (const id of ['sys-trappist1', 'bh-sgra', 'bh-m87', 'neb-orion', 'gal-andromeda']) {
          const cObj = cosmicCatalog.find((c) => c.id === id)
          if (cObj) items.push({ source: 'cosmos', object: cObj, score: 2 })
        }
      }
      return items
    }

    if (wantCosmos) {
      if (!q && category === 'Cosmos') {
        for (const obj of cosmicCatalog) {
          items.push({ source: 'cosmos', object: obj, score: 0 })
          for (const pl of obj.planets ?? []) {
            items.push({ source: 'cosmos', object: obj, planet: pl, score: 1 })
          }
        }
      } else if (q) {
        for (const hit of matchCosmic(q)) {
          items.push({
            source: 'cosmos',
            object: hit.object,
            planet: hit.planet,
            score: hit.score,
          })
        }
      }
    }

    if (wantSolar && solarCatalog) {
      const deepSpacePool = [webb, ...deepSpaceDefaultObjects()]
      const pool: ObjectInfo[] =
        category === 'All'
          ? [...solarCatalog.all, ...deepSpaceDefaultObjects()]
          : category === 'Deep Space'
            ? deepSpacePool
            : category === 'Planets'
              ? [solarCatalog.map.get('Sun')!, ...solarCatalog.planets, ...solarCatalog.dwarfs]
              : category === 'Moons'
                ? solarCatalog.moons
                : category === 'Comets'
                  ? solarCatalog.comets
                  : solarCatalog.asteroids
      const seen = new Set<string>()
      const deepHits = q.length >= 2 ? new Set(matchDeepSpace(q).map((m) => m.id)) : new Set<string>()
      for (const o of pool) {
        if (!o || seen.has(o.id)) continue
        const webbHit = o.id === webb.id && q.length >= 2 && matchesWebb(q)
        const deepHit = deepHits.has(o.id)
        const textHit =
          !q ||
          (o.name + ' ' + (o.parent || '') + ' ' + o.kind + ' ' + (o.number || ''))
            .toLowerCase()
            .includes(q)
        if (!webbHit && !deepHit && !textHit) continue
        seen.add(o.id)
        const score = (webbHit || deepHit) && q.length >= 3
          ? -1
          : String(o.number) === q || o.name.toLowerCase() === q
            ? 0
            : o.name.toLowerCase().startsWith(q)
              ? 1
              : 3
        items.push({ source: 'solar', info: o, score })
      }
      if (minorSearch && remote) {
        for (const row of remote) {
          if (seen.has(row.id)) continue
          const score =
            String(row.number) === q || row.name.toLowerCase() === q
              ? 0
              : row.name.toLowerCase().startsWith(q)
                ? 2
                : 4
          items.push({ source: 'solar', info: row, score })
        }
      }
    }

    if (wantEarth) {
      const top = new Set(q ? [+q] : featuredEarth)
      let added = 0
      const maxScanMatches = q ? 260 : 120
      for (const entry of earthCatalog.values()) {
        const isDebris = Boolean(entry.OBJECT_TYPE)
        if (category === 'Satellites' && isDebris) continue
        if (category === 'Starlink' && !isStarlink(entry)) continue
        if (category === 'SpaceX' && !isSpaceX(entry)) continue
        if (category === 'Debris' && !isDebris) continue

        if (q) {
          const group =
            entry.OBJECT_TYPE === 'R/B'
              ? 'rocket bodies'
              : entry.OBJECT_TYPE
                ? 'fragments space debris space trash space junk'
                : 'satellite'
          const hit = [
            entry.OBJECT_NAME,
            title(entry),
            entry.OBJECT_ID,
            String(entry.NORAD_CAT_ID),
            kind(entry),
            group,
            isSpaceX(entry) ? 'spacex ' + entry.OBJECT_NAME : '',
          ].some((s) => s?.toLowerCase().includes(q))
          if (!hit) continue
        }

        const exact =
          String(entry.NORAD_CAT_ID) === q ||
          title(entry).toLowerCase() === q ||
          entry.OBJECT_NAME.toLowerCase() === q
        const starts =
          title(entry).toLowerCase().startsWith(q) || entry.OBJECT_NAME.toLowerCase().startsWith(q)
        const score = exact
          ? 0
          : top.has(entry.NORAD_CAT_ID)
            ? 0.5
            : category === 'SpaceX' && !isStarlink(entry)
              ? 1
              : starts
                ? 1.5
                : 3.5
        items.push({ source: 'earth', entry, score })
        added++
        if (!q && added >= maxScanMatches && !top.has(entry.NORAD_CAT_ID)) continue
      }
    }

    if (wantLaunches) {
      for (const mission of launches) {
        if (category === 'SpaceX' && mission.provider !== 'SpaceX') continue
        const hay = [
          mission.name,
          mission.provider,
          mission.rocket,
          mission.pad,
          mission.place,
          'launch',
        ]
          .join(' ')
          .toLowerCase()
        if (q && !hay.includes(q)) continue
        const score = mission.name.toLowerCase().startsWith(q) && q ? 1 : 2.5
        items.push({ source: 'launch', mission, score })
      }
    }

    if (q && (category === 'All' || category === 'Deep sky'))
      for (const hit of deepHits??[])
        items.push({ source: 'deep', hit, score: hit.score + 0.25 })

    if (q) {
      items.sort((a, b) => a.score - b.score)
    } else if (category === 'SpaceX') {
      items.sort((a, b) => {
        const rank = (x: SearchItem) =>
          x.source === 'launch' ? 0 : x.source === 'earth' && !isStarlink(x.entry) ? 1 : 2
        return rank(a) - rank(b)
      })
    } else if (category === 'Satellites' || category === 'Debris') {
      const feat = new Set(featuredEarth)
      items.sort((a, b) => {
        const af = a.source === 'earth' && feat.has(a.entry.NORAD_CAT_ID) ? 0 : 1
        const bf = b.source === 'earth' && feat.has(b.entry.NORAD_CAT_ID) ? 0 : 1
        return af - bf
      })
    }
    return items
  }, [open, query, category, frame, solarCatalog, earthCatalog, launches, remote, minorSearch, deepHits])

  async function pick(item: SearchItem) {
    if (item.source === 'earth') {
      onSelectEarth(item.entry.NORAD_CAT_ID)
      close()
      return
    }
    if (item.source === 'launch') {
      onSelectLaunch(item.mission.id)
      close()
      return
    }
    if (item.source === 'cosmos') {
      onSelectCosmic?.(item.object, item.planet)
      close()
      return
    }
    if (item.source === 'deep') {
      onSelectCosmic?.(item.hit.object)
      close()
      return
    }
    if (!solarCatalog) return
    const id = ++selectedRef.current
    try {
      const obj = await resolveObject(solarCatalog, item.info)
      if (id === selectedRef.current) {
        onSelectSolar(obj)
        close()
      }
    } catch {
      setError('Orbit download failed. Select the object to retry.')
    }
  }

  useEffect(() => {
    if (!busy && pendingEnter.current === key) {
      pendingEnter.current = null
      if (results[cursor]) pick(results[cursor])
    }
  }, [results, busy, cursor, key])

  const totalUniverse =
    (solarCatalog?.count ?? 0) +
    earthCatalog.size +
    launches.length +
    cosmicCatalog.length +
    totalExoplanetCount() + 2558653 + 1021800

  return (
    <div className={'search pop solar-search ' + (open ? 'open' : '')} data-pop>
      <Search size={18} />
      <input
        ref={input}
        placeholder="Search galaxies, quasars, stars, exoplanets, satellites…"
        aria-label="Search galaxies, black holes, nebulae, exoplanets, Solar System, satellites, and launches"
        value={text}
        onFocus={show}
        onClick={show}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          if (e.key === 'Enter') {
            if (busy && (!results[cursor] || results[cursor].score>0)) pendingEnter.current = key
            else if (results[cursor]) pick(results[cursor])
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const next = Math.max(
              0,
              Math.min(results.length - 1, cursor + (e.key === 'ArrowUp' ? -1 : 1)),
            )
            if (next >= limit) setLimit(limit + 50)
            setCursor(next)
            requestAnimationFrame(() =>
              document.getElementById('uni-result-' + next)?.scrollIntoView({ block: 'nearest' }),
            )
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
        <section className="panel solar-pop unified-pop">
          <div className="categories satellite-categories">
            {searchCategories.map((c) => (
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
              {busy
                ? 'Searching catalog…'
                : !query && category === 'All' && totalUniverse > 0
                  ? 'Explore ' + totalUniverse.toLocaleString('en-US') + ' tracked objects & launches'
                  : results.length > limit
                    ? 'Showing first ' +
                      limit +
                      ' of ' +
                      results.length.toLocaleString('en-US') +
                      ' matches'
                    : results.length
                      ? results.length.toLocaleString('en-US') + ' matches'
                      : 'No matching objects'}
            </h4>
            {error && <p role="alert">{error}</p>}
            {!!deep?.failed.length && <p role="alert">Unavailable catalogs · {deep.failed.join(', ')}</p>}
            {results.slice(0, limit).map((item, i) => {
              if (item.source === 'solar') {
                const o = item.info
                return (
                  <button
                    key={'s-' + o.id}
                    id={'uni-result-' + i}
                    className={i === cursor ? 'hover' : ''}
                    onClick={() => pick(item)}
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
                    <small>
                      {o.parent ?? (o.number ? '#' + o.number + ' · ' : '') + o.kind}
                    </small>
                    <ChevronRight />
                  </button>
                )
              }
              if (item.source === 'cosmos') {
                const c = item.object
                const pl = item.planet
                return (
                  <button
                    key={'c-' + c.id + (pl ? '-' + pl.id : '')}
                    id={'uni-result-' + i}
                    className={i === cursor ? 'hover' : ''}
                    onClick={() => pick(item)}
                  >
                    {pl ? (
                      <Globe2 style={{ color: pl.color }} />
                    ) : c.kind === 'Black hole' ? (
                      <CircleDot style={{ color: c.color }} />
                    ) : c.kind === 'Nebula' ? (
                      <Sparkles style={{ color: c.color }} />
                    ) : c.kind === 'Galaxy' ? (
                      <Orbit style={{ color: c.color }} />
                    ) : (
                      <Sun style={{ color: c.color }} />
                    )}
                    <b>{pl ? pl.name : c.name}</b>
                    <small>
                      {pl
                        ? `${pl.type} · ${c.name.split(' (')[0]}`
                        : `${c.kind} · ${formatLightYears(c.distanceLy)}`}
                    </small>
                    <ChevronRight />
                  </button>
                )
              }
              if (item.source === 'deep') {
                const object = item.hit.object
                return (
                  <button
                    key={'d-' + item.hit.key + '-' + object.id}
                    id={'uni-result-' + i}
                    className={i === cursor ? 'hover' : ''}
                    onClick={() => pick(item)}
                  >
                    {item.hit.key === 'quasars' ? (
                      <Sparkles style={{ color: object.color }} />
                    ) : item.hit.key === 'clusters' ? (
                      <Orbit style={{ color: object.color }} />
                    ) : item.hit.key === 'seti' ? (
                      <CircleDot style={{ color: object.color }} />
                    ) : (
                      <Sun style={{ color: object.color }} />
                    )}
                    <b>{object.name}</b>
                    <small>
                      {object.subtype} ·{' '}
                      {object.directionOnly ? 'sky direction' : formatLightYears(object.distanceLy)}
                    </small>
                    <ChevronRight />
                  </button>
                )
              }
              if (item.source === 'launch') {
                const m = item.mission
                return (
                  <button
                    key={'l-' + m.id}
                    id={'uni-result-' + i}
                    className={i === cursor ? 'hover' : ''}
                    onClick={() => pick(item)}
                  >
                    <Rocket style={{ color: '#55e7b0' }} />
                    <b>{m.name}</b>
                    <small>
                      {m.provider} · {schedule(m)}
                    </small>
                    <ChevronRight />
                  </button>
                )
              }
              const o = item.entry
              return (
                <button
                  key={'e-' + o.NORAD_CAT_ID}
                  id={'uni-result-' + i}
                  title={kind(o) + ' · ' + o.OBJECT_ID}
                  data-type={o.OBJECT_TYPE}
                  className={i === cursor ? 'hover' : ''}
                  onClick={() => pick(item)}
                >
                  <ObjectIcon entry={o} size={17} />
                  <b>{title(o)}</b>
                  <small>
                    {kind(o)} · {o.NORAD_CAT_ID}
                  </small>
                  {tracks.some((t) => t.id === o.NORAD_CAT_ID) ? <Check /> : <Plus />}
                </button>
              )
            })}
            {limit < results.length && (
              <button className="load-more" onClick={() => setLimit(limit + 60)}>
                Show more
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
