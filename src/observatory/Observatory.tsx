import { biosignatures } from './biosignatures'
import { fieldTable } from '../universe/search'
import { EncounterPanel, ReentryPanel } from './TrafficPanels'
import { encounterExample } from './encounterExample'
import { importReentries, nearEpoch } from './reentry'
import { Distribution } from './Distribution'
import { importEncounters } from './screen'
import { recordKey, mappable } from '../universe/fields'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  ChartNoAxesColumn,
  ChevronRight,
  Clock3,
  Compass,
  Orbit,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { archives, topics, groups, pretty, stamp, identity, iso, day, type Datum } from './catalog'
import { channels, requestBatch, table, type Batch } from './feeds'
import { fieldGuide, life, history, infrastructure, solarList, universe, lightAge } from './guides'
import { parseCadDate, type NeaApproach } from '../solar/nea'
import { Plot } from './Plot'
import { Sky } from './Sky'
import {
  backgroundAlerts,
  jobs,
  isAndroid,
  toggleReminder,
  reminders,
  activityLabels,
  subscriptions,
  type Activity,
} from './reminders'
import type { Catalog } from '../solar/catalog'
import type { DeepSpaceCatalog } from '../solar/deepspace'
import { complete, timed, type Feed } from '../launches/data'
import { type ObserverLocation, predictOverheadPasses, notablePassNoradIds } from '../passes'
import { body, type Entry } from '../orbits'
import './observatory.css'
type Props = {
  nea?: NeaApproach[]
  notice: string
  dismiss: () => void
  close: () => void
  open: (x: Datum, at?: number) => void
  system: Catalog | null
  deep: DeepSpaceCatalog | null
  launch?: Feed | null
  location: ObserverLocation
  setLocation: (x: ObserverLocation) => void
  time: number
  catalog: Map<number, Entry>
  tracked: number[]
}
function stored(name: string): Datum[] {
  try {
    return JSON.parse(localStorage.getItem('observatory.' + name) || '[]')
  } catch {
    return []
  }
}
const context: Record<string, string> = {
  biosignatures:
    'Curated target assessments plus automatically refreshed Europe PMC biosignature studies (peer-reviewed articles and non-peer-reviewed preprints). Filter by type or search by molecule, world or author. No entry establishes life.',
  feed: 'Upcoming events and recent reports. Times use UTC. Pass predictions use your saved observer.',
  weather: 'Select a reading for its history. Space weather conditions can change between updates.',
  conjunctions:
    'CelesTrak SOCRATES top conjunctions (worst-case maximum possible probability from GP data, not measured covariance), a local 15-minute SGP4 scan within 10 km, and CCSDS KVN CDM or JSON probability imports.',
  traffic:
    'CelesTrak impending decay estimates (SGP4 without official uncertainty windows), a 24 h screen of up to 10 tracked objects, and Space-Track TIP JSON imports for published reentry windows.',
  sent: 'JPL Sentry lists possible impact solutions. Probabilities change with new observations. A listing does not predict a confirmed impact.',
  calendar:
    'Calculated for the next 90 days, plus upcoming eclipses, transits and annual shower peaks. Local visibility varies.',
  targets: 'Published Webb visit schedule. Targets and times may change.',
  worlds:
    'Temperate flux is a broad filter of 0.35–1.1 times Earth’s irradiation. Atmospheres and surface conditions may be unknown.',
  launch:
    'GCAT includes orbital attempts, research flights and other historical records. Dates may be approximate.',
  decay:
    'Historical reentries and possible disposal orbits above geosynchronous altitude. Altitude alone cannot establish intent.',
  grace:
    'Public LIGO–Virgo–KAGRA candidate reports from GraceDB. Times show when each report was created. Candidates can be retracted. See Gravitational waves for the published GWOSC catalog.',
  notices:
    'GCN includes follow-ups and retractions. Mapped positions are unverified candidates extracted from circulars. Check the original report.',
  history:
    'Replay recorded milestones on the timeline. Historical positions outside the orbit data period are approximate.',
  crew: 'Crew roster reported by the People in Space project. Dates refer to launch. The roster may lag crew changes.',
  quasars:
    '100,000 brightest quasars, blazars and AGN from Milliquas v8. Distances are approximate comoving distances from redshift in a flat ΛCDM model (H₀ = 70 km/s/Mpc, Ωm = 0.3).',
  lensing:
    'Explore dark matter through gravitational lensing. Six Hubble cluster maps show total projected mass inferred from distorted background galaxies.',
  filaments:
    'Filaments inferred from galaxy positions in the SDSS DR8 survey. Select a midpoint to highlight its spine. Distances use h = 0.7. Gaps may reflect survey coverage.',
  voids:
    'SDSS DR7 underdense regions. Each marker locates the center of a maximal sphere. Select View in 3D to see its radius. Distances assume h = 0.7.',
  clusters:
    '1,743 MCXC X-ray-detected clusters plus unique Abell clusters with measured redshifts. Distances are approximate flat ΛCDM comoving distances from redshift.',
  seti: '698 sidereal targets from the Breakthrough Listen Exotica Catalog, spanning prototypes, superlatives, anomalies and controls. Listing a target does not mean a signal was detected.',
  links: 'Antenna activity comes from DSN Now. Signal delays use the selected simulation date.',
  saved:
    'Saved records are snapshots. Reopen the original section for measurements and schedule changes.',
}
const friendly: Record<string, string> = {
  kp: 'Kp',
  wind: 'wind',
  mag: 'magnetic field',
  sw: 'electrons',
  protons: 'protons',
  spots: 'sunspots',
  flare: 'CMEs',
  flares: 'flares',
  grace: 'GraceDB',
  gcn: 'GCN',
  dsn: 'DSN',
  people: 'crew',
  fire: 'fireballs',
  sent: 'Sentry',
  socrates: 'SOCRATES',
  decays: 'impending decays',
  biolit: 'Europe PMC',
}
const normalize = (s: string) => s.toLowerCase().replace(/[\s\-_]/g, '')
const blank: Batch = { rows: [], fallback: [], updated: 0 }
function Compare({ rows, remove }: { rows: Datum[]; remove: (r: Datum) => void }) {
  return (
    <div className="obs-compare">
      <p>Select Compare on up to four records. Diameter and distance appear where available.</p>
      {rows.map((r) => (
        <div className="obs-actions" key={identity(r)}>
          <b>{r.name}</b>
          <small>{r.kind}</small>
          <button onClick={() => remove(r)} aria-label={'Remove ' + r.name}>
            <X />
          </button>
        </div>
      ))}
      {(['km', 'ly'] as const).map((k) => {
        const set = rows.filter((x) => x[k] != null)
        const max = Math.max(...set.map((x) => x[k]!))
        return (
          set.length > 0 && (
            <div className="obs-block" key={k}>
              <h3>{k === 'km' ? 'Diameter · km' : 'Distance · light-years'}</h3>
              {set.map((r) => (
                <div key={identity(r)}>
                  <small>
                    {r.name} · {pretty(r[k]!)}
                  </small>
                  <div className="obs-bar" style={{ width: (100 * r[k]!) / (max || 1) + '%' }} />
                </div>
              ))}
            </div>
          )
        )
      })}
    </div>
  )
}
export default function Observatory(p: Props) {
  const [reports, receiveReports] = useState<Datum[]>([])
  const [imported, receiveEncounters] = useState<Datum[]>([])
  const [topic, change] = useState('feed')
  const [rows, setRows] = useState<Datum[]>([]),
    [batch, receive] = useState<Batch>(blank)
  const [busy, working] = useState(false),
    [issue, warn] = useState(''),
    [note, say] = useState('')
  const [kind, filter] = useState('All'),
    [query, search] = useState(''),
    [limit, more] = useState(50)
  const [selected, choose] = useState<Datum>(),
    [mobile, setMobile] = useState(false)
  const [watch, save] = useState(() => stored('watch')),
    [compare, add] = useState(() => stored('compare'))
  const [alerts, setAlerts] = useState(subscriptions)
  const [background, setBackground] = useState(
    () => isAndroid && localStorage.getItem('observatory.background') === 'true',
  )
  const [alertIssue, setAlertIssue] = useState('')
  const [jobStatus, setJobStatus] = useState('')
  useEffect(() => {
    if (!isAndroid || topic !== 'saved' || !background) return
    let active = true
    async function check() {
      if (document.hidden) return
      try {
        const { enabled, allowed, checked, failures } = await jobs.status()
        if (!active) return
        setJobStatus(
          !enabled
            ? 'Job missing. Turn background alerts off and on again.'
            : !allowed
              ? 'Notifications blocked in Android settings.'
              : !checked
                ? 'Waiting for first network check'
                : 'Last check ' +
                  new Date(checked).toLocaleString() +
                  (failures ? ' · ' + failures : ' · OK'),
        )
      } catch {
        if (active) setJobStatus('Could not read Android job status')
      }
    }
    check()
    const timer = window.setInterval(check, 15000)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [topic, background, alerts])
  async function configureBackground(keys: Activity[]) {
    try {
      await backgroundAlerts(keys)
      setBackground(keys.length > 0)
      setAlertIssue('')
      return true
    } catch (error) {
      setAlertIssue(String(error))
      return false
    }
  }
  async function toggleSource(key: Activity) {
    const next = alerts.includes(key) ? alerts.filter((x) => x !== key) : [...alerts, key]
    if (background && !(await configureBackground(next))) return
    localStorage.setItem('observatory.alerts', JSON.stringify(next))
    setAlerts(next)
    window.dispatchEvent(new Event('observatory-alerts'))
  }
  const [replaying, play] = useState(false)
  const [pinned, pin] = useState<Datum>()
  const [cycle, refresh] = useState(0),
    [checking, check] = useState(false)
  const [year, setYear] = useState(''),
    [clock, setClock] = useState(p.time)
  const dialog = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null),
    detail = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(Date.now)
  const min = Math.floor(now / 60000) * 60000
  const ids = p.tracked.join(',')
  useEffect(() => {
    dialog.current?.showModal()
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => {
      clearInterval(id)
    }
  }, [])
  function go(t: string) {
    if (topic !== t) {
      setRows([])
      receive(blank)
      warn('')
      refresh(0)
    }
    play(false)
    change(t)
    choose(undefined)
    say('')
    filter('All')
    search('')
    setYear('')
    more(50)
    setMobile(false)
    pin(undefined)
  }
  useEffect(() => {
    let active = true
    setRows([])
    warn('')
    working(false)
    if (archives[topic] && topic !== 'targets') {
      working(true)
      table(topic)
        .then((data) => {
          if (active) setRows(data)
        })
        .catch(() => {
          if (active) warn('Archive unavailable. Try reopening this section.')
        })
        .finally(() => {
          if (active) working(false)
        })
    }
    return () => {
      active = false
    }
  }, [topic])
  useEffect(() => {
    if (!['calendar', 'history', 'traffic', 'conjunctions', 'feed'].includes(topic)) return
    let active = true
    working(true)
    const worker = new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (!active) return
      working(false)
      if (data.error) warn('Calculation unavailable for this time.')
      else setRows(data.rows)
      worker.terminate()
    }
    worker.onerror = () => {
      if (active) {
        warn('Unable to load calculations.')
        working(false)
      }
    }
    worker.postMessage({
      topic,
      time: topic === 'feed' ? Date.now() : clock,
      observer: p.location,
      entries: topic === 'traffic' || topic === 'conjunctions' ? [...p.catalog.values()] : [],
      ids: p.tracked,
    })
    return () => {
      active = false
      worker.terminate()
    }
  }, [topic, clock, p.location, p.catalog, ids])
  useEffect(() => {
    let active = true
    check(false)
    if (!channels[topic]) return
    async function fetchData(force = false) {
      if (!active) return
      check(true)
      const result = await requestBatch(topic, force)
      if (active) {
        receive(result)
        check(false)
      }
    }
    let complete = false
    if (!cycle && topic !== 'notices')
      requestBatch(topic, false, true).then((result) => {
        if (active && !complete) receive(result)
      })
    fetchData(cycle > 0).finally(() => {
      complete = true
    })
    const id = setInterval(() => {
      if (!document.hidden) fetchData()
    }, 300000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [topic, cycle])
  const solar = useMemo(() => solarList(p.system, p.deep, clock), [p.system, p.deep, clock])
  const skyTracks = useMemo(
    () =>
      topic === 'sky'
        ? p.tracked.flatMap((id) => {
            const entry = p.catalog.get(id)
            return entry ? [body(entry)] : []
          })
        : [],
    [ids, topic, p.catalog],
  )
  const passes = useMemo(() => {
    if (topic !== 'feed') return []
    const targets = [...new Set([...p.tracked, ...notablePassNoradIds])]
      .slice(0, 16)
      .flatMap((id) => {
        const e = p.catalog.get(id)
        return e && !e.OBJECT_TYPE ? [{ body: body(e), color: '#fff' }] : []
      })
    return predictOverheadPasses(targets, p.location, min, 24, 10)
      .filter((x) => x.visibility === 'visible')
      .map((x) => ({
        id: 'pass' + x.id + '-' + Math.round(x.peakTime / 60000),
        name: x.name,
        kind: 'Visible pass',
        info:
          p.location.label +
          ' · peak ' +
          Math.round(x.maxElevationDeg) +
          '° · orbit epoch ' +
          p.catalog.get(x.id)?.EPOCH.slice(0, 10),
        at: iso(x.peakTime),
        target: 'sat:' + x.id,
        quality: 'Forecast' as const,
      }))
  }, [min, p.catalog, p.location, topic, ids])
  const records = useMemo<Datum[]>(() => {
    if (topic === 'feed') {
      const missions: Datum[] = (p.launch?.missions || [])
        .filter(
          (x) =>
            x.net > min - 2 * 3600000 &&
            !complete(x) &&
            timed(x) &&
            x.statusId !== 2 &&
            x.statusId !== 5,
        )
        .map((x) => ({
          name: x.name,
          id: x.id,
          kind: 'Launch',
          at: iso(x.net),
          quality: x.statusId === 6 ? 'Reported' : 'Scheduled',
          info: [x.rocket, x.statusName, x.place].join(' · '),
          target: 'launch:' + x.id,
        }))
      const approaches: Datum[] = (p.nea ?? []).flatMap((x) => {
        const t = parseCadDate(x.cd)
        if (!Number.isFinite(t) || t < min || t > min + 7 * day) return []
        return [
          {
            id: x.des + x.cd,
            name: x.fullname || x.des,
            at: iso(t),
            kind: 'Asteroid flyby',
            info:
              pretty(x.distLd) + ' lunar distances · ' + pretty(x.vRel) + ' km/s relative to Earth',
            km: x.diameterKm ?? undefined,
            quality: 'Forecast',
            url: 'https://cneos.jpl.nasa.gov/ca/',
          },
        ]
      })
      const scheduled = [...missions, ...passes, ...approaches, ...rows]
        .filter((x) => Date.parse(x.at!) > min - 7200000)
        .sort((a, b) => a.at!.localeCompare(b.at!))
      const recent = batch.rows.filter((x) => x.at).sort((a, b) => b.at!.localeCompare(a.at!))
      return [
        ...scheduled.slice(0, 3),
        ...recent.slice(0, 4),
        ...batch.rows.filter((x) => !x.at),
        ...scheduled.slice(3),
        ...recent.slice(4),
      ]
    }
    if (topic === 'traffic') return [...reports, ...batch.rows, ...rows]
    if (topic === 'conjunctions') return [...imported, ...batch.rows, ...rows]
    if (topic === 'weather') return [...batch.rows, ...fieldGuide]
    if (topic === 'links')
      return [...batch.rows, ...solar.filter((r) => r.kind === 'Spacecraft'), ...infrastructure]
    if (topic === 'history')
      return [
        ...history,
        ...(p.deep?.missions ?? []).map((m) => ({
          name: m.name + ' · trajectory',
          kind: 'Spacecraft replay',
          id: 'replay-' + m.id,
          at: iso(m.startDay * day),
          end: iso((m.startDay + m.rows.at(-1)![0]) * day),
          info:
            m.agency +
            ' · ' +
            m.target +
            ' · ' +
            m.rows.length +
            ' JPL Horizons samples including predictions where available',
          quality: 'Model' as const,
          target: 'deep:' + m.id,
          url: 'https://ssd.jpl.nasa.gov/horizons/',
        })),
        ...rows,
      ]
    if (topic === 'solar') return solar
    if (topic === 'biosignatures') return [...biosignatures, ...batch.rows]
    if (topic === 'life') return life
    if (topic === 'universe') return universe
    if (topic === 'saved') return watch
    if (topic === 'notices') {
      const ids = new Set(rows.map((x) => x.id))
      return [
        ...batch.rows.filter((x) => !ids.has(x.id)).map((x) => ({ ...x, source: 'notices' })),
        ...rows,
      ]
    }
    return batch.rows.length ? batch.rows : rows
  }, [topic, p.deep, batch, reports, imported, rows, watch, p.launch, p.nea, solar, min, passes])
  const kinds = useMemo(() => ['All', ...new Set(records.map((x) => x.kind))], [records])
  const matches = useMemo(() => {
    const q = normalize(query)
    return records.filter(
      (x) =>
        (kind === 'All' || x.kind === kind) &&
        (!year || x.at?.startsWith(year)) &&
        (!q ||
          normalize(
            [
              x.name,
              x.info,
              x.kind,
              x.id,
              x.studies?.map((s) => [s.year, s.instrument, s.result].join(' ')).join(' '),
            ].join(' '),
          ).includes(q)),
    )
  }, [records, kind, query, year])
  const row = (selected && matches.find((x) => identity(x) === identity(selected))) || matches[0]
  const source = row?.source ?? topic
  const meta = archives[source]
  const tagged = (x: Datum) => ({
    ...x,
    source: x.source || topic,
    key: topic === 'saved' ? x.key : topic,
  })
  const isSaved = row && watch.some((x) => identity(x) === identity(tagged(row)))
  const isCompared = row && compare.some((x) => identity(x) === identity(tagged(row)))
  useEffect(() => {
    list.current?.scrollTo(0, 0)
    more(50)
  }, [topic, query, kind, year])
  useEffect(() => {
    if (!replaying) detail.current?.scrollTo(0, 0)
    say('')
  }, [selected, topic])
  function keep(x: Datum, comparison = false) {
    const saved = comparison ? compare : watch
    const datum = tagged(x)
    const rest = saved.filter((s) => identity(s) !== identity(datum))
    if (rest.length === saved.length) {
      if (comparison && rest.length >= 4) {
        say('Remove a comparison before adding another.')
        return
      }
      rest.unshift({ ...datum, series: undefined, points: undefined })
    }
    try {
      localStorage.setItem('observatory.' + (comparison ? 'compare' : 'watch'), JSON.stringify(rest))
      if (comparison) add(rest)
      else save(rest)
    } catch {
      say('Device storage is full.')
    }
  }
  function pick(x: Datum) {
    play(false)
    choose(x)
    setMobile(true)
  }
  function highlight() {
    const best =
      records.find((x) => x.at && Date.parse(x.at) >= now && Date.parse(x.at) - now < 3600000) ??
      records.find((x) => x.at && Math.abs(Date.parse(x.at) - now) < day)
    if (!best) {
      warn('No events or reports within 24 hours.')
      return
    }
    warn('')
    if (best) {
      filter('All')
      search('')
      setYear('')
      pick(best)
      const n = records.indexOf(best)
      more(Math.max(50, n + 1))
      requestAnimationFrame(() =>
        list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }),
      )
    }
  }
  const timeline = useMemo(
    () =>
      ['history', 'launch', 'dock', 'eva', 'decay'].includes(topic)
        ? matches.filter((x) => x.at).sort((a, b) => a.at!.localeCompare(b.at!))
        : [],
    [topic, matches],
  )
  const position = timeline.indexOf(row)
  useEffect(() => {
    if (!replaying) return
    const timer = setTimeout(() => {
      if (position < 0 || position >= timeline.length - 1) {
        play(false)
        return
      }
      choose(timeline[position + 1])
    }, 2200)
    return () => clearTimeout(timer)
  }, [position, timeline, replaying])
  const alert = row && reminders().some((r) => r.key === identity(tagged(row)))
  const time = Date.parse(row?.at || '')
  return (
    <dialog
      className="obs"
      ref={dialog}
      onCancel={p.close}
      aria-label="Observatory"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="obs-top">
        <Compass size={23} />
        <strong>Observatory</strong>
        <span>OrbitScope</span>
        <button onClick={() => go('saved')}>
          <Bookmark /> <span>Watchlist</span> {watch.length}
        </button>
        <button onClick={() => go('compare')}>
          <ChartNoAxesColumn /> <span>Compare</span> {compare.length}
        </button>
        <button aria-label="Close observatory" onClick={p.close}>
          <X />
        </button>
      </div>
      {p.notice && (
        <button className="observatory-notice" onClick={p.dismiss}>
          {p.notice} <X />
        </button>
      )}
      <div className="obs-layout">
        <div className="obs-navigation">
          {groups.map(([label, keys]) => (
            <div key={label}>
              <h4>{label}</h4>
              {keys.map((key) => (
                <button key={key} aria-pressed={topic === key} onClick={() => go(key)}>
                  {topics[key]}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="obs-body">
          <div className="obs-mobile">
            <select
              aria-label="Observatory section"
              value={topic}
              onChange={(e) => go(e.target.value)}
            >
              {groups.map(([label, keys]) => (
                <optgroup label={label} key={label}>
                  {keys.map((k) => (
                    <option key={k} value={k}>
                      {topics[k]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="obs-heading">
            <h2>{topics[topic]}</h2>
            {topic === 'feed' && (
              <button className="obs-primary" onClick={highlight}>
                <Sparkles />
                Happening now
              </button>
            )}
            {channels[topic] && (
              <button
                aria-label="Refresh reports"
                title="Refresh reports"
                onClick={() => refresh((c) => c + 1)}
                disabled={checking}
              >
                <RefreshCw className={checking ? 'obs-spin' : ''} />
              </button>
            )}
          </div>
          {topic === 'sky' ? (
            <Sky
              location={p.location}
              time={min}
              setLocation={p.setLocation}
              selected={pinned}
              watch={watch}
              satellites={skyTracks}
            />
          ) : topic === 'compare' ? (
            <Compare rows={compare} remove={(r) => keep(r, true)} />
          ) : (
            <>
              {context[topic] && <div className="obs-description">{context[topic]}</div>}
              {channels[topic] && (
                <div className="obs-status">
                  {checking
                    ? batch.fallback.length
                      ? 'Showing saved data while checking sources…'
                      : 'Checking sources…'
                    : batch.fallback.length
                      ? 'Saved or unavailable • ' +
                        batch.fallback.map((k) => friendly[k] || k).join(', ')
                      : batch.updated
                        ? 'Checked ' + stamp(iso(batch.updated))
                        : ''}
                  {topic === 'feed' &&
                  p.launch &&
                  (p.launch.offline || now - p.launch.checked > 660000)
                    ? ' · Saved launch schedule'
                    : ''}
                </div>
              )}
              {(topic === 'conjunctions' || topic === 'traffic') && (
                <div className="obs-actions">
                  <label>
                    {topic === 'traffic' ? 'Import TIP reports ' : 'Import CDM or JSON '}
                    <input
                      aria-label={topic === 'traffic' ? 'Import reentries' : 'Import encounters'}
                      type="file"
                      accept={topic === 'traffic' ? '.json' : '.json,.cdm,.kvn,.txt'}
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        e.target.value = ''
                        try {
                          const data = await file.text()
                          const list =
                            topic === 'traffic' ? importReentries(data) : importEncounters(data)
                          if (!list.length) throw Error('No records found')
                          if (topic === 'traffic') receiveReports(list)
                          else receiveEncounters(list)
                          warn('')
                          filter('All')
                          search('')
                          setYear('')
                          pick(list[0])
                        } catch (error) {
                          warn(String(error))
                        }
                      }}
                    />
                  </label>
                  {topic === 'conjunctions' && (
                    <button
                      onClick={() => {
                        const sample = encounterExample()
                        receiveEncounters([sample, ...imported.filter((x) => x.id !== sample.id)])
                        filter('All')
                        search('')
                        warn('')
                        pick(sample)
                      }}
                    >
                      Try NASA example
                    </button>
                  )}
                  {(topic === 'traffic' ? reports : imported).length > 0 && (
                    <button
                      onClick={() => {
                        if (topic === 'traffic') receiveReports([])
                        else receiveEncounters([])
                        choose(undefined)
                        filter('All')
                        warn('')
                      }}
                    >
                      Clear imports
                    </button>
                  )}
                </div>
              )}
              {['calendar', 'traffic', 'conjunctions', 'solar', 'links'].includes(topic) && (
                <div className="obs-actions">
                  <small>Simulation UTC</small>
                  <input
                    aria-label="Simulation date"
                    type="date"
                    min="1600-01-01"
                    max="2500-12-31"
                    value={iso(clock).slice(0, 10)}
                    onChange={(e) => {
                      if (e.target.value && e.target.validity.valid)
                        setClock(Date.parse(e.target.value))
                    }}
                  />
                  <button onClick={() => setClock(Date.now())}>Now</button>
                </div>
              )}
              {topic === 'saved' && (
                <div className="obs-actions">
                  <small>
                    {background
                      ? 'Android checks about every 30 min. Delivery can be delayed.'
                      : 'Alert while open'}
                  </small>
                  {isAndroid && (
                    <button
                      aria-pressed={background}
                      disabled={!alerts.length && !background}
                      onClick={() => configureBackground(background ? [] : alerts)}
                    >
                      Background alerts
                    </button>
                  )}
                  {background && (
                    <>
                      <button
                        onClick={async () => {
                          try {
                            await jobs.testAlert()
                            setAlertIssue(
                              'Test queued. Leave the app and check your notifications in about 15 seconds.',
                            )
                          } catch (error) {
                            setAlertIssue(String(error))
                          }
                        }}
                      >
                        Send test alert
                      </button>
                      <small role="status">{jobStatus}</small>
                    </>
                  )}
                  {alertIssue && <span role="status">{alertIssue}</span>}
                  {(Object.keys(activityLabels) as Activity[]).map((key) => (
                    <button
                      key={key}
                      className="obs-toggle"
                      aria-pressed={alerts.includes(key)}
                      onClick={() => toggleSource(key)}
                    >
                      <Bell />
                      {activityLabels[key]}
                    </button>
                  ))}
                </div>
              )}
              <div className="obs-filters">
                <label>
                  <Search />
                  <input
                    aria-label="Filter records"
                    placeholder="Search this section"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {kinds.length > 2 && (
                  <select
                    aria-label="Filter category"
                    value={kind}
                    onChange={(e) => filter(e.target.value)}
                  >
                    {kinds.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                )}
                {[
                  'launch',
                  'notices',
                  'decay',
                  'history',
                  'eva',
                  'dock',
                  'landers',
                  'fire',
                  'waves',
                  'probes',
                ].includes(topic) && (
                  <input
                    type="text"
                    aria-label="Year"
                    inputMode="numeric"
                    placeholder="Year"
                    maxLength={4}
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                  />
                )}
              </div>
              <div className={'obs-columns ' + (mobile && row ? 'obs-selected' : '')}>
                <div ref={list} className="obs-list">
                  <small>
                    {issue ||
                      ((busy || checking) && !matches.length
                        ? 'Loading records…'
                        : matches.length.toLocaleString() + ' records')}
                  </small>
                  {!matches.length && !busy && !checking && (
                    <p>
                      {topic === 'saved'
                        ? 'Choose Save on a record to keep it here.'
                        : 'No matching records.'}
                    </p>
                  )}
                  {matches.slice(0, limit).map((x) => (
                    <button key={identity(x)} aria-pressed={row === x} onClick={() => pick(x)}>
                      <div>
                        <small>
                          {x.kind} {x.at && '· ' + stamp(x.at)}
                        </small>
                        <b>{x.name}</b>
                        <span>{x.info}</span>
                      </div>
                      <ChevronRight />
                    </button>
                  ))}
                  {limit < matches.length && (
                    <button onClick={() => more(limit + 100)}>Show more</button>
                  )}
                </div>
                {row && (
                  <div className="obs-detail" ref={detail}>
                    <button className="obs-back" onClick={() => setMobile(false)}>
                      ← All records
                    </button>
                    <div className="obs-caption">
                      <span>{row.quality ?? (source === 'targets' ? 'Scheduled' : 'Catalog')}</span>
                      {row.kind}
                    </div>
                    <h2>{row.name}</h2>
                    {row.at && (
                      <small>
                        {stamp(row.at)} {row.end ? ' → ' + stamp(row.end) : ''}
                      </small>
                    )}
                    <p>{row.info}</p>
                    {row.studies?.map((study) => (
                      <div className="obs-study" key={study.url}>
                        <a href={study.url} target="_blank" rel="noreferrer">
                          {study.year} · {study.instrument} <ArrowUpRight size={14} />
                        </a>
                        <p>{study.result}</p>
                      </div>
                    ))}
                    {row.encounter && (
                      <EncounterPanel
                        key={identity(row) + JSON.stringify(row.encounter)}
                        data={row.encounter}
                      />
                    )}
                    {row.reentry && (
                      <ReentryPanel
                        key={identity(row) + time + row.reentry.windowMinutes}
                        data={row.reentry}
                        center={time}
                        entry={p.catalog.get(row.reentry.norad)}
                        open={(at) =>
                          p.open({ ...tagged(row), target: 'sat:' + row.reentry!.norad }, at)
                        }
                      />
                    )}
                    {position >= 0 && timeline.length > 1 && (
                      <div className="obs-replay">
                        <div className="obs-actions">
                          <button
                            onClick={() => {
                              if (position === timeline.length - 1) choose(timeline[0])
                              play(!replaying)
                            }}
                          >
                            {replaying ? 'Pause' : 'Play timeline'}
                          </button>
                          <small>
                            {position + 1} / {timeline.length} milestones
                          </small>
                        </div>
                        <input
                          type="range"
                          aria-label="Historical milestone"
                          value={position}
                          max={timeline.length - 1}
                          onChange={(e) => {
                            play(false)
                            choose(timeline[+e.target.value])
                          }}
                        />
                      </div>
                    )}
                    {['ngc', 'notices', 'quasars', 'clusters'].includes(topic) && (
                      <Distribution
                        key={topic}
                        galaxies={topic !== 'notices'}
                        maxZ={topic === 'quasars' ? 7 : topic === 'clusters' ? 1 : 0.1}
                        initial={topic === 'quasars' ? 0.5 : topic === 'clusters' ? 0.2 : 0.05}
                        rows={matches}
                        selected={row}
                        pick={pick}
                      />
                    )}
                    <Plot key={identity(row)} row={tagged(row)} time={clock} />
                    {row.hz && (
                      <small>{pretty(1000 / row.hz)} ms per pulse · schematic profile</small>
                    )}
                    {row.kind === 'OVATION' && row.series && (
                      <p>
                        {p.location.label} · nearest grid value{' '}
                        {row.series.find(
                          ([lon, lat]) =>
                            lon === (Math.round(p.location.lon) + 360) % 360 &&
                            lat === Math.round(p.location.lat),
                        )?.[2] ?? 'unavailable'}
                      </p>
                    )}
                    {row.ra != null && row.dec != null && (
                      <p>
                        RA {row.ra.toFixed(3)}° · Dec {row.dec.toFixed(3)}°{' '}
                        {row.mag != null && ' · magnitude ' + row.mag}
                      </p>
                    )}
                    {row.lat != null && row.lon != null && (
                      <p>
                        {row.lat.toFixed(3)}° latitude · {row.lon.toFixed(3)}° longitude
                      </p>
                    )}
                    {row.ly != null && (
                      <p>
                        {pretty(row.ly)} ly · {lightAge(row.ly, clock)}
                      </p>
                    )}
                    {row.km != null && <p>Diameter · {pretty(row.km)} km</p>}
                    <div className="obs-actions">
                      {((recordKey(tagged(row)) && mappable(row)) ||
                        row.kind === 'Solar flare' ||
                        (row.kind === 'CME' && row.width != null) ||
                        row.kind === 'OVATION' ||
                        (row.kind === 'Mars traverse' && row.series) ||
                        (source === 'landers' &&
                          ['Mars', 'Moon'].includes(row.kind) &&
                          row.lat != null &&
                          row.lon != null) ||
                        (row.target &&
                          (!row.encounter ||
                            row.target
                              .split(':')
                              .slice(1)
                              .every((id) => nearEpoch(p.catalog.get(+id), time)))) ||
                        (row.lat != null && row.lon != null && source !== 'landers')) && (
                        <button
                          className="obs-primary"
                          onClick={async () => {
                            if (row.target?.startsWith('worlds:')) {
                              try {
                                const world = (await fieldTable('worlds')).find(
                                  (x) => x.id === row.target!.slice(7),
                                )
                                if (!world) throw Error()
                                p.open({ ...world, source: 'worlds' })
                              } catch {
                                say('Planet archive unavailable. Try again later.')
                              }
                              return
                            }
                            p.open(
                              {
                                ...tagged(row),
                                siblings:
                                  topic === 'worlds'
                                    ? records.filter((x) => x.host === row.host)
                                    : undefined,
                              },
                              row.kind === 'Spacecraft replay' ||
                                row.kind === 'Mission telemetry' ||
                                source === 'targets' ||
                                (row.target?.startsWith('sat:') && row.target.split(':').length === 3)
                                ? time
                                : undefined,
                            )
                          }}
                        >
                          <Orbit />
                          View in 3D
                        </button>
                      )}
                      {row.ra != null && row.dec != null && (
                        <button
                          onClick={() => {
                            go('sky')
                            pin(row)
                          }}
                        >
                          <Compass />
                          Sky position
                        </button>
                      )}
                      {Number.isFinite(time) && !row.encounter && !row.reentry && (
                        <button onClick={() => p.open(tagged(row), time)}>
                          <Clock3 />
                          Jump to time
                        </button>
                      )}
                      {Number.isFinite(time) && time > now && row.at?.length !== 10 && (
                        <button
                          onClick={() =>
                            toggleReminder(tagged(row))
                              .then(say)
                              .catch((e) => say(e.message))
                          }
                        >
                          <Bell />
                          {alert ? 'Cancel reminder' : 'Remind me'}
                        </button>
                      )}
                      <button onClick={() => keep(row)}>
                        <Bookmark />
                        {isSaved ? 'Remove saved' : 'Save'}
                      </button>
                      <button onClick={() => keep(row, true)}>
                        <ChartNoAxesColumn />
                        {isCompared ? 'Remove comparison' : 'Compare'}
                      </button>
                      {topic === 'saved' && topics[row.key || source] && (
                        <button
                          onClick={() => {
                            go(row.key || source)
                            search(row.name)
                          }}
                        >
                          Reopen source
                        </button>
                      )}
                    </div>
                    {note && <p role="status">{note}</p>}
                    {(row.url || meta) && (
                      <a href={row.url || meta[2]} target="_blank" rel="noreferrer">
                        {meta?.[1] || 'Data source'} <ArrowUpRight size={14} />
                      </a>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
