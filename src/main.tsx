import { FlightPanel } from './universe/FlightPanel'
import {useFlight} from './universe/useFlight'
import {siteFor,type Site} from './universe/surface'
import {recordKey,cosmicRecord,mappable} from './universe/fields'
import { Navigation, ScaleRail, useScale } from './universe/Navigation'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Satellite,
  Telescope,
  Rocket,
  Sun,
  ArrowUpFromLine,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Clock3,
  Crosshair,
  Ellipsis,
  Eye,
  EyeOff,
  Gauge,
  Maximize,
  Minimize,
  Minus,
  MoveHorizontal,
  Orbit,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
  Info,
  List,
  Sparkles,
} from 'lucide-react'
import {
  body,
  calendar,
  clock,
  defaults,
  loadCatalog,
  palette,
  telemetry,
  kind,
  isStarlink,
  isSpaceX,
  debrisDefaults,
  type Entry,
  type Track,
} from './orbits'
import { ObjectIcon } from './ObjectIcon'
import { Globe, type CameraControls, type SceneObject } from './Globe'
import { Timeline, realtime, type Player } from './Timeline'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import { webb, webbState } from './solar/webb'
import { useWebbTrack, WebbPanel } from './solar/WebbPanel'
import type { Datum } from './observatory/catalog'
import { monitor, activityMonitor } from './observatory/reminders'
import { deepSpaceSolarObject, deepSpaceIds, isDeepSpaceId, useDeepSpace } from './solar/deepspace'
import { DeepSpacePanel } from './solar/DeepSpacePanel'
import { parseCadDate, useNeaRadar, type NeaApproach } from './solar/nea'
import { loadSolar, type Catalog } from './solar/catalog'
import {
  defaultObserver,
  notablePassNoradIds,
  predictOverheadPasses,
  type ObserverLocation,
  type SatellitePass,
} from './passes'
import { PassPanel } from './PassPanel'
import {
  cosmicById,
  cosmicCatalog,
  type CosmicObject,
  type Exoplanet,
} from './cosmos/catalog'
import type { CosmosCamera, CosmosViewMode } from './cosmos/Scene'
import { CosmosDetails, CosmosWorkspace } from './cosmos/Workspace'
import { type SolarCamera } from './solar/Scene'
import { SolarWorkspace, SolarDetails } from './solar/Workspace'
import { days, elements, state, type SolarObject } from './solar/dynamics'
import {
  allDataLayers,
  defaultDisplayLayers,
  hasAnySolarLayer,
  layerForEarthEntry,
  layerForSolarObject,
  parseHashPreset,
  sanitizeDataLayers,
  type DataLayers,
  type DisplayLayers,
  type Frame,
} from './layers'
import { LayerPanel, type LayerCounts } from './LayerPanel'
import { UnifiedSearch, type SearchCategory } from './UnifiedSearch'
import { useLaunchFeed } from './launches/feed'
import { complete } from './launches/data'
import {
  groupLaunchPins,
  LaunchDetailsBody,
  LaunchListPanel,
  LaunchSelectedCard,
  LaunchWebcastDialog,
  type WebcastPlayback,
} from './launches/LaunchDrawer'
import { FactButton, Profile } from './history/Profile'
import './styles.css'
import './solar.css'
import './launches.css'
import './history/profile.css'
import './layers.css'
import './universe/universe.css'

type Pop = 'search' | 'layers' | 'speed' | 'more' | 'details' | 'settings' | 'help' | 'date' | null
type EarthSelection =
  | { type: 'orbit'; id: number }
  | { type: 'launch'; id: string }
  | { type: 'solar'; obj: SolarObject }

const defaultUnifiedTracks: Track[] = [
  ...defaults,
  { id: 44714, color: palette[5], hidden: false },
  { id: debrisDefaults[0].id, color: palette[6], hidden: false },
]

function saved<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Private sessions can still track objects. */
  }
}
function Metric({
  icon,
  label,
  value,
  unit,
}: {
  icon: ReactNode
  label: string
  value: string
  unit: string
}) {
  return (
    <div className="metric">
      <div>
        {icon}
        {label}
      </div>
      <strong>{value}</strong> <small>{unit}</small>
    </div>
  )
}
function Toggle({ value, onChange, label }: { value: boolean; onChange: () => void; label: string }) {
  return (
    <button className="toggle" role="switch" aria-checked={value} onClick={onChange}>
      {label}
      <i />
    </button>
  )
}
function useCatalog(path: '/catalog.gz' | '/debris.gz', enabled: boolean) {
  const [data, setData] = useState(new Map<number, Entry>())
  const [failed, setFailed] = useState(false)
  const [status, setStatus] = useState('loading')
  const [epoch, setEpoch] = useState('')
  useEffect(() => {
    if (!enabled) return
    let active = true
    const refresh = () =>
      loadCatalog(path)
        .then((items) => {
          if (active) {
            setData(items.data)
            setStatus(items.state)
            setEpoch(items.epoch)
            setFailed(false)
          }
        })
        .catch(() => {
          if (active) setFailed(true)
        })
    refresh()
    const handle = setInterval(refresh, (path === '/catalog.gz' ? 4 : 12) * 3600000)
    return () => {
      active = false
      clearInterval(handle)
    }
  }, [path, enabled])
  return { data, failed, paused: status === 'paused', status, epoch }
}

function formatCompact(value: number) {
  return Number.isFinite(value)
    ? value >= 1000000
      ? value.toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 4 })
      : value.toLocaleString('en-US', {
          maximumFractionDigits: value >= 1000 ? 0 : value >= 10 ? 1 : 3,
        })
    : 'Open'
}

const Observatory = lazy(() => import('./observatory/Observatory'))

function App() {
  const initialHash = useMemo(() => parseHashPreset(location.hash), [])
  const [observatory, setObservatory] = useState(location.hash === '#observatory')
  const [notice, setNotice] = useState('')
  useEffect(() => monitor(setNotice), [])
  useEffect(() => activityMonitor(setNotice), [])
  const [frame, setFrame] = useState<Frame>(initialHash.frame)
  const [dataLayers, setDataLayers] = useState<DataLayers>(() => {
    const base = sanitizeDataLayers(saved('dataLayers', allDataLayers))
    if (initialHash.replace) return { ...initialHash.replace }
    if (initialHash.patch) return { ...base, ...initialHash.patch }
    return base
  })
  const [displayLayers, setDisplayLayers] = useState<DisplayLayers>(() => ({
    ...defaultDisplayLayers,
    ...saved<Partial<DisplayLayers>>('displayLayers', {}),
  }))
  const [sidebarTab, setSidebarTab] = useState<'tracked' | 'passes' | 'launches'>(
    initialHash.openLaunches ? 'launches' : initialHash.openPasses ? 'passes' : 'tracked',
  )
  const [solarTabHint, setSolarTabHint] = useState<'objects' | 'nea' | undefined>(
    initialHash.openNea ? 'nea' : undefined,
  )
  const [observer, setObserver] = useState<ObserverLocation>(() =>
    saved('observerLocation', defaultObserver),
  )
  const [webbFrame, setWebbFrame] = useState(Boolean(initialHash.focusWebb))

  const [system, setSystem] = useState<Catalog | null>(null)
  const [landing,setLanding]=useState<{body:string;site:Site}>()
  const [target, setTarget] = useState<SolarObject | null>(initialHash.focusWebb ? webb : null)
  const [solarAdded, setSolarAdded] = useState<SolarObject[]>(() => saved('solarTracked', []))
  const [solarFailed, setSolarFailed] = useState(false)

  const [activeCosmic, setActiveCosmic] = useState<CosmicObject>(() => {
    if (initialHash.presetKey === 'blackholes') return cosmicById.get('bh-sgra') ?? cosmicCatalog[0]
    if (initialHash.presetKey === 'galaxies') return cosmicById.get('gal-andromeda') ?? cosmicCatalog[0]
    if (initialHash.presetKey === 'nebulae') return cosmicById.get('neb-orion') ?? cosmicCatalog[0]
    if (initialHash.presetKey === 'exoplanets') return cosmicById.get('sys-trappist1') ?? cosmicCatalog[0]
    return cosmicById.get('sys-sol') ?? cosmicCatalog[0]
  })
  const [activeExoplanet, setActiveExoplanet] = useState<Exoplanet | null>(null)
  const [cosmosMode, setCosmosMode] = useState<CosmosViewMode>(() =>
    initialHash.presetKey === 'exoplanets'
      ? 'system'
      : initialHash.presetKey === 'blackholes'
        ? 'blackhole'
        : 'map',
  )

  const [tracks, setTracks] = useState<Track[]>(() => saved('unifiedTracks', defaultUnifiedTracks))
  const [earthSelection, setEarthSelection] = useState<EarthSelection>(() => ({
    type: 'orbit',
    id: saved('selected', 25544),
  }))

  const [followingLaunches, setFollowingLaunches] = useState<string[]>(() =>
    saved('followLaunches', []),
  )
  const [webcastPlayback, setWebcastPlayback] = useState<WebcastPlayback | null>(null)

  const [category, setCategory] = useState<SearchCategory>('All')
  const [imperial, setImperial] = useState(() => saved('imperial', false))
  const [panel, setPanel] = useState<Pop>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileList, setMobileList] = useState(false)
  const [mobileDetails, setMobileDetails] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [player, setPlayer] = useState<Player>(realtime)
  const [realNow, setRealNow] = useState(Date.now)

  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<CameraControls>(null)
  const sunCamera = useRef<SolarCamera>(null)
  const cosmosCamera = useRef<CosmosCamera>(null)
  const controls = frame === 'cosmos' ? cosmosCamera : frame === 'solar' ? sunCamera : camera
  const {link, gestures, scale} = useScale(frame, (next) => {
    if (next === 'solar') {
      setTarget(system?.map.get('Earth') ?? null)
      setWebbFrame(false)
    } else if (next === 'cosmos') {
      setActiveCosmic(cosmicById.get('sys-sol')!)
      setActiveExoplanet(null)
      setCosmosMode('map')
    }
    switchFrame(next)
  }, controls)
  const last = useRef(performance.now())
  const dialog = useRef<HTMLDialogElement>(null)
  const { time, live, playing } = player

  const toggle = (name: Pop) => setPanel(panel === name ? null : name)
  const update = (p: Player) => {
    last.current = performance.now()
    setPlayer(p)
  }

  // Load catalogs cleanly based on active layers or open search
  const needSolar = observatory || frame === 'solar' || hasAnySolarLayer(dataLayers) || panel === 'search'
  const needSatellites =
    observatory || frame === 'earth' || dataLayers.starlink || dataLayers.satellites || panel === 'search'
  const needDebris =
    observatory || frame === 'earth' || dataLayers.fragments || dataLayers.rockets || panel === 'search'
  const needWebb = dataLayers.jwst || target?.id === 'JWST'
  const needDeepSpace =
    observatory || dataLayers.deepspace || (!!target && isDeepSpaceId(target.id)) || panel === 'search'

  useEffect(() => {
    if (needSolar && !system) {
      loadSolar()
        .then(setSystem)
        .catch(() => setSolarFailed(true))
    }
  }, [needSolar, system])

  const satellites = useCatalog('/catalog.gz', needSatellites || panel === 'settings')
  const debrisCatalog = useCatalog('/debris.gz', needDebris || panel === 'settings')
  const webbTrack = useWebbTrack(needWebb)
  const deepSpace = useDeepSpace(needDeepSpace)
  const neaRadar = useNeaRadar(frame === 'solar' || observatory)
  const { feed: launchFeed, failed: launchFailed } = useLaunchFeed()
  const launchOffline = !!launchFeed && (!!launchFeed.offline || realNow - launchFeed.checked > 660000)

  // Live 1-second tick for launch countdowns
  useEffect(() => {
    const needTick =
      dataLayers.launches ||
      sidebarTab === 'launches' ||
      earthSelection.type === 'launch' ||
      !!webcastPlayback
    if (!needTick) return
    const timer = setInterval(() => setRealNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [dataLayers.launches, sidebarTab, earthSelection.type, webcastPlayback])

  // Persist user preferences
  useEffect(() => store('dataLayers', dataLayers), [dataLayers])
  useEffect(() => store('displayLayers', displayLayers), [displayLayers])
  useEffect(() => store('solarTracked', solarAdded), [solarAdded])
  useEffect(() => store('unifiedTracks', tracks), [tracks])
  useEffect(() => {
    if (earthSelection.type === 'orbit') store('selected', earthSelection.id)
  }, [earthSelection])
  useEffect(() => store('imperial', imperial), [imperial])
  useEffect(() => store('followLaunches', followingLaunches), [followingLaunches])
  useEffect(() => store('observerLocation', observer), [observer])

  // Sync URL hash presets cleanly while preserving composable layers
  useEffect(() => {
    function onHashChange() {
      setObservatory(location.hash === '#observatory')
      if (location.hash === '#observatory') return
      const preset = parseHashPreset(location.hash)
      setFrame(preset.frame)
      if (preset.replace) setDataLayers({ ...preset.replace })
      else if (preset.patch) setDataLayers((prev) => ({ ...prev, ...preset.patch }))
      if (preset.openLaunches) setSidebarTab('launches')
      else if (preset.openPasses) setSidebarTab('passes')
      else if (preset.frame === 'earth') setSidebarTab('tracked')
      if (preset.openNea) setSolarTabHint('nea')
      else if (preset.frame === 'solar') setSolarTabHint('objects')
      if (preset.presetKey === 'blackholes') {
        setActiveCosmic(cosmicById.get('bh-sgra') ?? cosmicCatalog[0])
        setActiveExoplanet(null)
        setCosmosMode('blackhole')
      } else if (preset.presetKey === 'galaxies') {
        setActiveCosmic(cosmicById.get('gal-andromeda') ?? cosmicCatalog[0])
        setActiveExoplanet(null)
        setCosmosMode('map')
      } else if (preset.presetKey === 'nebulae') {
        setActiveCosmic(cosmicById.get('neb-orion') ?? cosmicCatalog[0])
        setActiveExoplanet(null)
        setCosmosMode('map')
      } else if (preset.presetKey === 'exoplanets') {
        const trap = cosmicById.get('sys-trappist1') ?? cosmicCatalog[0]
        setActiveCosmic(trap)
        setActiveExoplanet(trap.planets?.[3] ?? trap.planets?.[0] ?? null)
        setCosmosMode('system')
      } else if (preset.presetKey === 'cosmos') {
        setCosmosMode('map')
      }
      if (preset.focusWebb) {
        setTarget(webb)
        setWebbFrame(true)
      } else {
        setWebbFrame(false)
      }
      if (preset.presetKey === 'debris') {
        setEarthSelection({ type: 'orbit', id: debrisDefaults[0].id })
        setTracks((prev) =>
          prev.some((t) => t.id === debrisDefaults[0].id)
            ? prev
            : [...prev, debrisDefaults[0]],
        )
      } else if (preset.presetKey === 'starlink') {
        setEarthSelection({ type: 'orbit', id: 44714 })
        setTracks((prev) =>
          prev.some((t) => t.id === 44714)
            ? prev
            : [...prev, { id: 44714, color: palette[5], hidden: false }],
        )
      }
      setCollapsed(false)
      setMobileDetails(true)
      setPanel(null)
      setMobileList(false)
      last.current = performance.now()
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Auto-select the next upcoming launch when opening the Launches tab without a selected launch
  useEffect(() => {
    if (
      frame === 'earth' &&
      sidebarTab === 'launches' &&
      earthSelection.type !== 'launch' &&
      launchFeed?.missions.length
    ) {
      const next =
        launchFeed.missions
          .filter((m) => !complete(m))
          .sort(
            (a, b) =>
              Number(b.live || b.statusId === 6) - Number(a.live || a.statusId === 6) ||
              a.net - b.net,
          )[0] ?? launchFeed.missions[0]
      if (next) setEarthSelection({ type: 'launch', id: next.id })
    }
  }, [frame, sidebarTab, earthSelection.type, launchFeed])

  const showSearch = () => {
    if (panel !== 'search') setCategory('All')
    setPanel('search')
    requestAnimationFrame(() => input.current?.focus())
  }

  useEffect(() => {
    const changed = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  useEffect(() => {
    if (!playing) return
    const handle = setInterval(
      () => {
        const now = performance.now(),
          elapsed = now - last.current
        last.current = now
        setPlayer((p) =>
          p.playing ? { ...p, time: p.live ? Date.now() : p.time + p.speed * elapsed } : p,
        )
      },
      player.speed >= 10 ? 50 : 250,
    )
    return () => clearInterval(handle)
  }, [playing, player.speed])

  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest('[data-pop], dialog')) setPanel(null)
    }
    function key(e: KeyboardEvent) {
      if (observatory) return
      if (e.key === 'Escape') {
        setPanel(null)
        setMobileList(false)
        input.current?.blur()
      }
      if (e.target instanceof HTMLInputElement || dialog.current?.open) return
      if (e.key === '/') {
        e.preventDefault()
        showSearch()
      }
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        update({ ...player, playing: !player.playing, live: false })
      }
      if (e.key === '+' || e.key === '=') controls.current?.zoom(1.2)
      if (e.key === '-') controls.current?.zoom(1 / 1.2)
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', key)
    }
  })

  const modal = panel === 'settings' || panel === 'help' || panel === 'details' || panel === 'date'
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal()
      dialog.current?.scrollTo(0, 0)
    } else dialog.current?.close()
    if (panel !== 'search') input.current?.blur()
  }, [modal, panel])

  // Combined Earth catalog for unified search & tracking
  const earthCatalog = useMemo(
    () => new Map([...satellites.data, ...debrisCatalog.data]),
    [satellites.data, debrisCatalog.data],
  )

  // Parallel orbital fields (Satellites worker + Debris worker)
  const satFieldData = useMemo(() => {
    const entries = [...satellites.data.values()]
    const groups = Uint8Array.from(entries, (o) => Number(!isStarlink(o)))
    let otherCount = 0
    for (let i = 0; i < groups.length; i++) otherCount += groups[i]
    return { entries, groups, starlinkCount: entries.length - otherCount, otherCount }
  }, [satellites.data])

  const debrisFieldData = useMemo(() => {
    const entries = [...debrisCatalog.data.values()]
    const groups = Uint8Array.from(entries, (o) => Number(o.OBJECT_TYPE === 'R/B'))
    let rocketCount = 0
    for (let i = 0; i < groups.length; i++) rocketCount += groups[i]
    return { entries, groups, fragmentCount: entries.length - rocketCount, rocketCount }
  }, [debrisCatalog.data])

  const earthFields = useMemo(
    () => [
      {
        entries: satFieldData.entries,
        groups: satFieldData.groups,
        layers: [
          {
            color: '#53e5ff',
            enabled: dataLayers.starlink,
            size: 1.65,
            opacity: 0.66,
          },
          {
            color: '#bd98ff',
            enabled: dataLayers.satellites,
            size: 2.05,
            opacity: 0.84,
          },
        ] as const,
      },
      {
        entries: debrisFieldData.entries,
        groups: debrisFieldData.groups,
        layers: [
          {
            color: '#ffb65e',
            enabled: dataLayers.fragments,
            size: 1.5,
            opacity: 0.68,
          },
          {
            color: '#ff7597',
            enabled: dataLayers.rockets,
            size: 2.25,
            opacity: 0.88,
          },
        ] as const,
      },
    ],
    [
      satFieldData,
      debrisFieldData,
      dataLayers.starlink,
      dataLayers.satellites,
      dataLayers.fragments,
      dataLayers.rockets,
    ],
  )

  const launchPins = useMemo(
    () =>
      dataLayers.launches && launchFeed?.missions
        ? groupLaunchPins(
            launchFeed.missions,
            earthSelection.type === 'launch' ? earthSelection.id : '',
            launchOffline,
          )
        : [],
    [dataLayers.launches, launchFeed, earthSelection, launchOffline],
  )

  const solarOverlay = useMemo(
    () => ({
      catalog: system,
      dataLayers,
      webbTrack,
      deepSpace,
      extraSolar: solarAdded,
    }),
    [system, dataLayers, webbTrack, deepSpace, solarAdded],
  )

  // Tracked Earth objects filtered by active layers so layer switches cleanly show/hide their orbits
  const allTrackedItems = useMemo(
    () =>
      tracks.flatMap((track) => {
        const entry = earthCatalog.get(track.id)
        return entry ? [{ ...body(entry), ...track }] : []
      }),
    [tracks, earthCatalog],
  )
  const visibleEarthItems = useMemo(
    () => allTrackedItems.filter((item) => dataLayers[layerForEarthEntry(item.entry)]),
    [allTrackedItems, dataLayers],
  )

  const activeEarthOrbit =
    earthSelection.type === 'orbit'
      ? (visibleEarthItems.find((o) => o.id === earthSelection.id) ??
        allTrackedItems.find((o) => o.id === earthSelection.id) ??
        visibleEarthItems[0])
      : undefined

  const activeLaunch =
    earthSelection.type === 'launch'
      ? launchFeed?.missions.find((m) => m.id === earthSelection.id)
      : undefined

  const {flight,load:setImported,connection}=useFlight(frame==='earth'&&dataLayers.launches?activeLaunch:undefined)
  const activeEarthSolar = earthSelection.type === 'solar' ? earthSelection.obj : undefined
  const activeEarthData = activeEarthOrbit && telemetry(activeEarthOrbit, time)

  const currentSolar = target ?? system?.planets[2] ?? system?.planets[0] ?? null

  const layerCounts: LayerCounts = useMemo(
    () => ({
      stars:'2.56M',worlds:'6,488',ngc:'12,271',pulsars:'4,503',quasars:'1.02M',clusters:'2,358',voids:'1,159',filaments:'15,421',lensing:'6',seti:'698',frbs:'536',notices:'720',
      starlink: satFieldData.starlinkCount
        ? satFieldData.starlinkCount.toLocaleString('en-US')
        : '11.2K',
      satellites: satFieldData.otherCount
        ? satFieldData.otherCount.toLocaleString('en-US')
        : '5.8K',
      fragments: debrisFieldData.fragmentCount
        ? debrisFieldData.fragmentCount.toLocaleString('en-US')
        : '10.3K',
      rockets: debrisFieldData.rocketCount
        ? debrisFieldData.rocketCount.toLocaleString('en-US')
        : '2.2K',
      launches: launchFeed?.missions.length
        ? String(launchFeed.missions.filter((m) => !complete(m)).length)
        : undefined,
      planets: '8',
      dwarfs: '5',
      moons: system ? String(system.moons.length) : '460',
      asteroids: system
        ? system.minorCount.toLocaleString('en-US', {
            notation: 'compact',
            maximumSignificantDigits: 3,
          })
        : '1.6M',
      comets: system ? system.comets.length.toLocaleString('en-US') : '4,095',
      jwst: '1',
      deepspace: String(deepSpace?.missions.length ?? deepSpaceIds.size),
      systems: String(cosmicCatalog.filter((c) => c.kind === 'Star system').length),
      nebulae: String(cosmicCatalog.filter((c) => c.kind === 'Nebula').length),
      blackholes: String(cosmicCatalog.filter((c) => c.kind === 'Black hole').length),
      galaxies: String(cosmicCatalog.filter((c) => c.kind === 'Galaxy').length),
    }),
    [satFieldData, debrisFieldData, launchFeed, system, deepSpace],
  )

  // Overhead pass prediction (computed in 5-minute buckets when Passes tab is open)
  const passEpochBucket = Math.floor(time / 300000) * 300000
  const overheadPasses = useMemo(() => {
    if (frame !== 'earth' || sidebarTab !== 'passes' || !satellites.data.size) return []
    const seen = new Set<number>()
    const targets: Array<{ body: ReturnType<typeof body>; color: string }> = []
    const pushId = (id: number, color: string) => {
      if (seen.has(id)) return
      const entry = earthCatalog.get(id)
      if (!entry) return
      seen.add(id)
      targets.push({ body: body(entry), color })
    }
    if (activeEarthOrbit) pushId(activeEarthOrbit.id, activeEarthOrbit.color)
    for (const item of allTrackedItems) pushId(item.id, item.color)
    for (let i = 0; i < notablePassNoradIds.length; i++) {
      pushId(notablePassNoradIds[i], palette[i % palette.length])
    }
    return predictOverheadPasses(targets, observer, passEpochBucket, 24, 10)
  }, [frame, sidebarTab, satellites.data, earthCatalog, activeEarthOrbit, allTrackedItems, observer, passEpochBucket])

  function handleWatchPass(pass: SatellitePass) {
    const entry = earthCatalog.get(pass.id)
    if (entry) {
      const layerId = layerForEarthEntry(entry)
      if (!dataLayers[layerId]) setDataLayers((prev) => ({ ...prev, [layerId]: true }))
    }
    setEarthSelection({ type: 'orbit', id: pass.id })
    setTracks((prev) =>
      prev.some((t) => t.id === pass.id)
        ? prev.map((t) => (t.id === pass.id ? { ...t, hidden: false } : t))
        : [...prev, { id: pass.id, color: pass.color, hidden: false }],
    )
    update({ time: pass.startTime + 15000, speed: 10, playing: true, live: false })
    setMobileList(false)
    requestAnimationFrame(() => camera.current?.focusSite(observer.lat, observer.lon, 6.4e6))
  }

  function handleSelectNea(item: NeaApproach) {
    const approachMs = parseCadDate(item.cd)
    if (Number.isFinite(approachMs)) {
      update({ time: approachMs, speed: 1, playing: false, live: false })
    }
    if (!dataLayers.asteroids) setDataLayers((prev) => ({ ...prev, asteroids: true }))
    const match =
      system?.asteroids.find(
        (a) =>
          a.name.toLowerCase().includes(item.des.toLowerCase()) ||
          item.fullname.toLowerCase().includes(a.name.toLowerCase()),
      ) ?? system?.map.get('Earth')
    if (match) {
      setTarget(match)
      setWebbFrame(false)
    }
  }

  // Unified selection handlers (auto-enable the object's layer if currently off!)
  function selectEarthOrbit(id: number, focus = false) {
    const entry = earthCatalog.get(id)
    if (entry) {
      const layerId = layerForEarthEntry(entry)
      if (!dataLayers[layerId]) setDataLayers((prev) => ({ ...prev, [layerId]: true }))
    }
    setFrame('earth')
    setSidebarTab('tracked')
    setEarthSelection({ type: 'orbit', id })
    setTracks((prev) =>
      prev.some((t) => t.id === id)
        ? prev.map((t) => (t.id === id ? { ...t, hidden: false } : t))
        : [
            ...prev,
            {
              id,
              color:
                palette.find((c) => !prev.some((t) => t.color === c)) ||
                palette[prev.length % palette.length],
              hidden: false,
            },
          ],
    )
    setPanel(null)
    setMobileList(false)
    setMobileDetails(true)
    if (focus) requestAnimationFrame(() => camera.current?.focus(id))
  }

  function selectLaunchById(id: string, focusPad = true) {
    if (!dataLayers.launches) setDataLayers((prev) => ({ ...prev, launches: true }))
    setFrame('earth')
    setEarthSelection({ type: 'launch', id })
    setPanel(null)
    setMobileList(false)
    setMobileDetails(true)
    const mission = launchFeed?.missions.find((m) => m.id === id)
    if (focusPad && mission?.point) {
      requestAnimationFrame(() => camera.current?.focusSite(mission.point!.lat, mission.point!.lon))
    }
  }

  function selectSolarObject(obj: SolarObject, stayInEarth = false) {
    const mission=deepSpace?.missions.find(m=>m.id===obj.id)
    if(mission){
      const start=mission.startDay*86400000,end=start+mission.rows.at(-1)![0]*86400000
      if(time<start||time>end)update({time:start,playing:false,live:false,speed:1})
    }
    const layerId = layerForSolarObject(obj)
    if (layerId && !dataLayers[layerId]) setDataLayers((prev) => ({ ...prev, [layerId]: true }))
    setPanel(null)
    setMobileList(false)
    setMobileDetails(true)
    if (stayInEarth && frame === 'earth') {
      setEarthSelection({ type: 'solar', obj })
      requestAnimationFrame(() => camera.current?.focusSolar(obj.id))
      return
    }
    setFrame('solar')
    setLanding(undefined)
    setTarget(obj)
    setWebbFrame(obj.id === 'JWST')
  }

  function removeEarthTrack(obj: SceneObject) {
    const nextTracks = tracks.filter((t) => t.id !== obj.id)
    setTracks(nextTracks)
    const fallback = visibleEarthItems.find((item) => item.id !== obj.id)
    if (fallback) setEarthSelection({ type: 'orbit', id: fallback.id })
    setPanel(null)
  }

  function toggleFollowLaunch(id: string) {
    setFollowingLaunches((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  function selectCosmicObject(obj: CosmicObject, planet?: Exoplanet) {
    const layerId =
      obj.archive ?? (obj.kind === 'Star system'
        ? 'systems'
        : obj.kind === 'Nebula'
          ? 'nebulae'
          : obj.kind === 'Black hole'
            ? 'blackholes'
            : 'galaxies')
    if (!dataLayers[layerId]) setDataLayers((prev) => ({ ...prev, [layerId]: true }))
    setFrame('cosmos')
    setActiveCosmic(obj)
    if (planet) {
      setActiveExoplanet(planet)
      setCosmosMode('system')
    } else {
      setActiveExoplanet(null)
      setCosmosMode('map')
    }
    setPanel(null)
    setMobileList(false)
    setMobileDetails(true)
    if (location.hash !== '#cosmos') history.replaceState(null, '', '#cosmos')
  }

  function closeObservatory() {
    setObservatory(false)
    if (location.hash === '#observatory') history.replaceState(null, '', '#' + frame)
  }

  function openRecord(row: Datum, at?: number) {
    closeObservatory()
    if (at != null) update({ time: at, speed: 1, playing: false, live: false })
    const [kind, id, planet] = row.target?.split(':') ?? []
    if((row.source==='landers'||row.kind==='Mars traverse')&&system){
      const body=row.kind==='Mars traverse'?'Mars':row.kind
      const site=siteFor(row)
      const object=system.all.find(x=>x.name===body)
      if(object&&site){
        switchFrame('solar')
        selectSolarObject(object)
        setLanding({body,site})
        setDataLayers(prev=>({...prev,landings:true,rovers:prev.rovers||!!site.path}))
        return
      }
    }
    const field=recordKey(row)
    if(field&&mappable(row)){
      setDataLayers(prev=>({...prev,[field]:true}))
      selectCosmicObject(cosmicRecord(row,row.source==='worlds'?row.siblings:undefined))
    } else if ((row.kind==='Solar flare'||row.kind==='CME')&&system&&row.at) {
      switchFrame('solar')
      selectSolarObject(system.all.find(o=>o.kind==='Star')!)
      setDataLayers(prev=>({...prev,solarStorms:true}))
      update({time:at??(Date.parse(row.at)+(row.kind==='CME'?21600000:0)),speed:1,playing:false,live:false})
    } else if (row.kind === 'OVATION') {
      switchFrame('earth')
      setDisplayLayers(prev => ({ ...prev, aurora: true }))
      requestAnimationFrame(() => camera.current?.focusSite(observer.lat < 0 ? -67 : 67, observer.lon, 1.35e7))
    } else if (kind === 'sat') {
      switchFrame('earth')
      if(planet&&earthCatalog.has(Number(planet)))selectEarthOrbit(Number(planet))
      if(earthCatalog.has(Number(id)))selectEarthOrbit(Number(id), true)
      if(!earthCatalog.has(Number(id))||(planet&&!earthCatalog.has(Number(planet))))setNotice('One or more objects are missing from this catalog.')
    } else if (kind === 'launch') {
      switchFrame('earth', true)
      selectLaunchById(id)
    } else if (kind === 'cosmos') {
      const object = cosmicById.get(id)
      if (object) selectCosmicObject(object, object.planets?.find(x => x.id === planet))
    } else if (kind === 'deep') {
      const mission = deepSpace?.missions.find(x => x.id === id)
      if (mission) {
        switchFrame('solar')
        selectSolarObject(deepSpaceSolarObject(mission))
        if(at!=null)update({time:at,speed:1,playing:false,live:false})
      }
    } else if (kind) {
      const object = system?.all.find(x => x.name === row.target || x.name.startsWith(kind + ' · '))
      if (object) {
        switchFrame('solar')
        selectSolarObject(object)
      }
    } else if (row.source !== 'landers' && row.lat != null && row.lon != null) {
      switchFrame('earth')
      if(row.source==='dsn'||row.source==='fire')setDataLayers(prev=>({...prev,[row.source==='dsn'?'groundLinks':'showers']:true}))
      requestAnimationFrame(() => camera.current?.focusSite(row.lat!, row.lon!))
    }
  }

  function switchFrame(next: Frame, openLaunches = false) {
    setFrame(next)
    setPanel(null)
    setMobileList(false)
    if (openLaunches) {
      setDataLayers((prev) => ({ ...prev, launches: true }))
      setSidebarTab('launches')
      if (location.hash !== '#launches') history.replaceState(null, '', '#launches')
    } else if (next === 'earth') {
      setEarthSelection(prev=>prev.type==='launch'?{type:'orbit',id:tracks[0]?.id??25544}:prev)
      setSidebarTab('tracked')
      if (location.hash !== '#earth') history.replaceState(null, '', '#earth')
    } else if (next === 'cosmos') {
      if (location.hash !== '#cosmos') history.replaceState(null, '', '#cosmos')
    } else {
      setWebbFrame(false)
      if (location.hash !== '#solar') history.replaceState(null, '', '#solar')
    }
    last.current = performance.now()
  }

  const unit = imperial ? 'mi' : 'km'
  const multiplier = imperial ? 0.621371 : 1
  const stale =
    activeEarthOrbit &&
    Math.abs(time - Date.parse(activeEarthOrbit.entry.EPOCH + 'Z')) > 7 * 86400000

  const dialogSubject =
    frame === 'cosmos'
      ? null
      : frame === 'solar'
        ? currentSolar
        : earthSelection.type === 'solar'
          ? activeEarthSolar
          : earthSelection.type === 'orbit'
            ? activeEarthOrbit
            : null

  const dialogTitle =
    panel === 'settings'
      ? 'Settings'
      : panel === 'help'
        ? 'Using OrbitScope'
        : panel === 'date'
          ? 'Set time (UTC)'
          : frame === 'cosmos'
            ? activeExoplanet && cosmosMode === 'system'
              ? activeExoplanet.name
              : activeCosmic.name
            : frame === 'earth' && earthSelection.type === 'launch' && activeLaunch
              ? activeLaunch.name
              : dialogSubject?.name ?? 'Details'

  const earthSolarModel = useMemo(() => {
    if (!activeEarthSolar || activeEarthSolar.kind === 'Star' || activeEarthSolar.kind === 'Spacecraft')
      return null
    const local = activeEarthSolar.kind === 'Moon'
    const el = elements(activeEarthSolar, days(time))
    const st = state(el)
    const years = el.period > 730
    return {
      el,
      local,
      distance: st.distance * (local ? multiplier : 1),
      distanceUnit: local ? unit : 'AU',
      speed: st.speed * multiplier,
      period: formatCompact(el.period / (years ? 365.25 : 1)),
      periodUnit: !Number.isFinite(el.period) ? '' : years ? 'yr' : 'days',
    }
  }, [activeEarthSolar, time, multiplier, unit])

  const earthLoading =
    frame === 'earth' &&
    (dataLayers.starlink || dataLayers.satellites) &&
    satellites.data.size === 0 &&
    debrisCatalog.data.size === 0

  const earthFailed =
    frame === 'earth' &&
    satellites.failed &&
    debrisCatalog.failed &&
    satellites.data.size === 0 &&
    debrisCatalog.data.size === 0

  const quickEarthPills: {
    id: 'starlink' | 'satellites' | 'fragments' | 'rockets' | 'launches'
    label: string
    color: string
    count: string | undefined
  }[] = [
    { id: 'starlink', label: 'Starlink', color: '#53e5ff', count: layerCounts.starlink },
    { id: 'satellites', label: 'Satellites', color: '#bd98ff', count: layerCounts.satellites },
    { id: 'fragments', label: 'Debris', color: '#ffb65e', count: layerCounts.fragments },
    { id: 'rockets', label: 'Rockets', color: '#ff7597', count: layerCounts.rockets },
    { id: 'launches', label: 'Launches', color: '#55e7b0', count: layerCounts.launches },
  ]

  return (
    <>
      {notice && !observatory && <button role="status" className="observatory-notice" onClick={() => setNotice('')}>{notice} <X size={16} /></button>}
      {observatory && (
        <Suspense fallback={<div className="observatory-notice">Opening observatory…</div>}>
          <Observatory close={closeObservatory} open={openRecord} notice={notice} dismiss={() => setNotice('')}
            time={time} system={system} deep={deepSpace} nea={neaRadar.data?.items} launch={launchFeed} catalog={earthCatalog}
            location={observer} setLocation={setObserver} tracked={tracks.filter(x => !x.hidden).map(x => x.id)} />
        </Suspense>
      )}
      <header>
        <div className="brand">
          <img src="/orbit.svg" alt="" />
          OrbitScope
        </div>
        <nav className="modes" aria-label="Camera frame">
          <button
            type="button"
            aria-current={frame === 'solar' ? 'page' : undefined}
            aria-label="Solar System frame"
            title="Solar System frame"
            onClick={() => switchFrame('solar')}
          >
            <Sun size={16} />
            <span>Solar System</span>
          </button>
          <button
            type="button"
            aria-current={frame === 'earth' && sidebarTab !== 'launches' ? 'page' : undefined}
            aria-label="Earth orbit frame"
            title="Earth orbit frame"
            onClick={() => switchFrame('earth')}
          >
            <Satellite size={16} />
            <span>Earth</span>
          </button>
          <button
            type="button"
            aria-current={frame === 'earth' && sidebarTab === 'launches' ? 'page' : undefined}
            aria-label="Live launches"
            title="Live launches on 3D globe"
            onClick={() => switchFrame('earth', true)}
          >
            <Rocket size={16} />
            <span>Launches</span>
          </button>
          <button
            type="button"
            aria-current={frame === 'cosmos' ? 'page' : undefined}
            aria-label="Deep Cosmos frame"
            title="Star systems, exoplanets, nebulae, black holes & galaxies"
            onClick={() => switchFrame('cosmos')}
          >
            <Sparkles size={16} />
            <span>Cosmos</span>
          </button>
          <button type="button" aria-label="Observatory" title="Observatory · events, archives and sky"
            onClick={() => { setPanel(null); setObservatory(true) }}>
            <Telescope size={16} /><span>Observatory</span>
          </button>
        </nav>
        <button aria-label="Search objects" className="mobile-search" data-pop onClick={showSearch}>
          <Search size={20} />
        </button>
        <UnifiedSearch
          input={input}
          frame={frame}
          solarCatalog={system}
          earthCatalog={earthCatalog}
          tracks={tracks}
          launches={launchFeed?.missions ?? []}
          category={category}
          setCategory={setCategory}
          open={panel === 'search'}
          show={showSearch}
          close={() => setPanel(null)}
          onSelectSolar={(obj) => selectSolarObject(obj, false)}
          onSelectEarth={(id) => selectEarthOrbit(id, true)}
          onSelectLaunch={(id) => {
            setSidebarTab('launches')
            selectLaunchById(id, true)
          }}
          onSelectCosmic={selectCosmicObject}
        />
        <div className="utilities">
          <button
            className={'status ' + (live ? 'live' : '')}
            onClick={() => (live ? setPanel('date') : update(realtime()))}
            title={live ? 'Set simulation time' : 'Return to live tracking'}
          >
            <i />
            {live ? 'Live' : playing ? 'Sim' : 'Paused'}
          </button>
          <button className="clock" onClick={() => setPanel('date')} title="Set date and time">
            <span>
              {clock(time)} <em>UTC</em>
            </span>
            <small>{calendar(time)}</small>
          </button>
          <div className="divider" />
          <button aria-label="Settings" title="Settings" onClick={() => setPanel('settings')}>
            <Settings2 />
          </button>
          <button className="help" title="Help" aria-label="Help" onClick={() => setPanel('help')}>
            <CircleHelp />
          </button>
        </div>
      </header>

      <Navigation.Provider value={link}>
      <main {...gestures} className={frame === 'solar' || frame === 'cosmos' ? 'solar' : ''}>
        {frame === 'cosmos' ? (
          <CosmosWorkspace
            dataLayers={dataLayers}
            active={activeCosmic}
            activePlanet={activeExoplanet}
            mode={cosmosMode}
            setMode={setCosmosMode}
            selectObject={setActiveCosmic}
            onNavigate={obj=>selectCosmicObject(obj)}
            selectPlanet={setActiveExoplanet}
            onEnterSolar={() => switchFrame('solar')}
            time={time}
            showPaths={displayLayers.paths}
            showLabels={displayLayers.labels}
            camera={cosmosCamera}
            search={showSearch}
            details={() => setPanel('details')}
          />
        ) : frame === 'solar' ? (
          system && currentSolar ? (
            <SolarWorkspace
              seek={time=>update({time,playing:false,speed:1,live:false})}
              landing={landing?.body===currentSolar.name?landing.site:undefined}
              catalog={system}
              time={time}
              active={currentSolar}
              webbTrack={webbTrack}
              deepSpace={deepSpace}
              neaCatalog={neaRadar.data}
              neaFailed={neaRadar.failed}
              initialSolarTab={solarTabHint}
              onSelectNea={handleSelectNea}
              webbFrame={webbFrame}
              setWebbFrame={setWebbFrame}
              added={solarAdded}
              setAdded={setSolarAdded}
              select={(obj) => selectSolarObject(obj, false)}
              onEnterEarth={() => switchFrame('earth')}
              layers={{
                paths: displayLayers.paths,
                labels: displayLayers.labels,
                belt: dataLayers.asteroids,
                linear: displayLayers.realScale,lightTime:displayLayers.lightTime,
              }}
              dataLayers={dataLayers}
              camera={sunCamera}
              search={showSearch}
              details={() => setPanel('details')}
              imperial={imperial}
            />
          ) : (
            <div className="loading">
              {solarFailed ? 'Could not load Solar System data.' : 'Loading the Solar System…'}
              {solarFailed && <button onClick={() => location.reload()}>Retry</button>}
            </div>
          )
        ) : (
          <>
            {!earthLoading && !earthFailed ? (
              <Globe
                observer={observer}
                showObserver={sidebarTab === 'passes'}
                fields={earthFields}
                launchPins={launchPins}
                flight={flight} launchEpoch={activeLaunch?.net}
                selectedLaunchId={earthSelection.type === 'launch' ? earthSelection.id : undefined}
                selectLaunch={(id) => selectLaunchById(id, true)}
                solarOverlay={solarOverlay}
                selectedSolarId={
                  earthSelection.type === 'solar' ? earthSelection.obj.id : undefined
                }
                selectSolar={(obj) => selectSolarObject(obj, true)}
                items={visibleEarthItems}
                selected={activeEarthOrbit?.id ?? 0}
                layers={displayLayers}
                camera={camera}
                time={time}
                select={(id) => selectEarthOrbit(id, false)}
              />
            ) : (
              <div className="loading">
                {earthFailed ? 'Could not load orbital data.' : 'Loading orbital layers…'}
                {earthFailed && <button onClick={() => location.reload()}>Retry</button>}
              </div>
            )}

            <button
              className="panel mobile-objects"
              onClick={() => setMobileList(!mobileList)}
            >
              <List size={18} />
              {sidebarTab === 'launches'
                ? 'Launches'
                : sidebarTab === 'passes'
                  ? 'Passes'
                  : 'Objects (' + visibleEarthItems.length + ')'}
            </button>

            <aside className={mobileList ? 'show-list' : ''}>
              <section className="panel tracked">
                <div className="section-title">
                  <button className="heading" onClick={() => setCollapsed(!collapsed)}>
                    {sidebarTab === 'launches'
                      ? 'Launches'
                      : sidebarTab === 'passes'
                        ? 'Passes'
                        : 'Earth'}{' '}
                    <small>
                      {sidebarTab === 'launches'
                        ? launchFeed?.missions.length ?? 0
                        : sidebarTab === 'passes'
                          ? overheadPasses.length
                          : visibleEarthItems.length}
                    </small>
                    {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                  </button>
                  <div className="sidebar-head-actions">
                    <div className="sidebar-tabs" role="tablist" aria-label="Sidebar panel">
                      <button
                        role="tab"
                        aria-selected={sidebarTab === 'tracked'}
                        onClick={() => {
                          setCollapsed(false)
                          switchFrame('earth')
                        }}
                      >
                        Orbits
                      </button>
                      <button
                        role="tab"
                        aria-selected={sidebarTab === 'passes'}
                        onClick={() => {
                          setCollapsed(false)
                          switchFrame('earth')
                          setSidebarTab('passes')
                        }}
                      >
                        Passes
                      </button>
                      <button
                        role="tab"
                        aria-selected={sidebarTab === 'launches'}
                        onClick={() => {
                          setCollapsed(false)
                          if (!dataLayers.launches)
                            setDataLayers((prev) => ({ ...prev, launches: true }))
                          setSidebarTab('launches')
                        }}
                      >
                        Launches
                      </button>
                    </div>
                    {sidebarTab === 'tracked' && (
                      <button
                        className="add"
                        data-pop
                        aria-label="Add object"
                        title="Search all objects"
                        onClick={showSearch}
                      >
                        <Plus size={18} />
                      </button>
                    )}
                  </div>
                </div>

                {!collapsed && sidebarTab === 'tracked' && (
                  <>
                    <div className="quick-layers" aria-label="Earth layer toggles">
                      {quickEarthPills.map((pill) => (
                        <button
                          key={pill.id}
                          aria-pressed={dataLayers[pill.id]}
                          title={'Toggle ' + pill.label.toLowerCase() + ' layer'}
                          onClick={() =>
                            setDataLayers((prev) => ({ ...prev, [pill.id]: !prev[pill.id] }))
                          }
                        >
                          <i
                            style={{
                              background: dataLayers[pill.id] ? pill.color : 'transparent',
                              borderColor: pill.color,
                            }}
                          />
                          <span>{pill.label}</span>
                          {pill.count && <b>{pill.count}</b>}
                        </button>
                      ))}
                    </div>

                    <div className="tracks">
                      {visibleEarthItems.map((o) => (
                        <div
                          className={
                            'row ' +
                            (earthSelection.type === 'orbit' && activeEarthOrbit?.id === o.id
                              ? 'selected '
                              : '') +
                            (o.hidden ? 'hidden' : '')
                          }
                          key={o.id}
                          style={{ '--color': o.color } as CSSProperties}
                        >
                          <button className="choose" onClick={() => selectEarthOrbit(o.id, true)}>
                            <i />
                            <span>{o.name}</span>
                            <small>{o.id}</small>
                          </button>
                          <button
                            aria-label={(o.hidden ? 'Show ' : 'Hide ') + o.name}
                            title={o.hidden ? 'Show object' : 'Hide object'}
                            className="eye"
                            onClick={() =>
                              setTracks(
                                tracks.map((t) =>
                                  t.id === o.id ? { ...t, hidden: !t.hidden } : t,
                                ),
                              )
                            }
                          >
                            {o.hidden ? <EyeOff /> : <Eye />}
                          </button>
                        </div>
                      ))}
                      {dataLayers.moons && system?.moons.find((m) => m.parent === 'Earth') && (
                        <div
                          className={
                            'row ' +
                            (earthSelection.type === 'solar' &&
                            earthSelection.obj.name === 'Moon'
                              ? 'selected'
                              : '')
                          }
                          style={{ '--color': '#bfd7fc' } as CSSProperties}
                        >
                          <button
                            className="choose"
                            onClick={() =>
                              selectSolarObject(
                                system.moons.find((m) => m.parent === 'Earth')!,
                                true,
                              )
                            }
                          >
                            <i />
                            <span>Moon</span>
                            <small>384k km</small>
                          </button>
                        </div>
                      )}
                      {dataLayers.jwst && (
                        <div
                          className={
                            'row ' +
                            (earthSelection.type === 'solar' && earthSelection.obj.id === webb.id
                              ? 'selected'
                              : '')
                          }
                          style={{ '--color': webb.color } as CSSProperties}
                        >
                          <button
                            className="choose"
                            onClick={() => selectSolarObject(webb, true)}
                          >
                            <i />
                            <span>JWST · James Webb</span>
                            <small>L2</small>
                          </button>
                        </div>
                      )}
                      {!visibleEarthItems.length && !dataLayers.moons && !dataLayers.jwst && (
                        <button data-pop className="empty" onClick={showSearch}>
                          Enable a layer or search for an object
                        </button>
                      )}
                    </div>

                    <div className="sat-browse">
                      {(['Starlink', 'SpaceX', 'Debris'] as const).map((c) => (
                        <button
                          key={c}
                          data-pop
                          onClick={() => {
                            showSearch()
                            setCategory(c)
                          }}
                        >
                          <Search size={13} />
                          {c}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {!collapsed && sidebarTab === 'passes' && (
                  <PassPanel
                    observer={observer}
                    setObserver={setObserver}
                    passes={overheadPasses}
                    time={time}
                    selectedSatId={activeEarthOrbit?.id}
                    onWatchPass={handleWatchPass}
                    onFocusObserver={() =>
                      camera.current?.focusSite(observer.lat, observer.lon, 4.5e6)
                    }
                  />
                )}

                {!collapsed && sidebarTab === 'launches' && (
                  <LaunchListPanel
                    feed={launchFeed}
                    failed={launchFailed}
                    offline={launchOffline}
                    selectedId={earthSelection.type === 'launch' ? earthSelection.id : ''}
                    following={followingLaunches}
                    onSelect={(m) => selectLaunchById(m.id, true)}
                  />
                )}
              </section>

              {earthSelection.type === 'launch' && activeLaunch ? (
                <LaunchSelectedCard
                  mission={activeLaunch}
                  now={realNow}
                  offline={launchOffline}
                  follow={followingLaunches.includes(activeLaunch.id)}
                  onToggleFollow={() => toggleFollowLaunch(activeLaunch.id)}
                  onWatch={(videoId) => setWebcastPlayback({ mission: activeLaunch, videoId })}
                  onDetails={() => setPanel('details')}
                  onFocus={() => {
                    if (activeLaunch.point)
                      camera.current?.focusSite(activeLaunch.point.lat, activeLaunch.point.lon)
                  }}
                  mobileExpanded={mobileDetails}
                  onToggleMobile={() => setMobileDetails(!mobileDetails)}
                />
              ) : earthSelection.type === 'solar' && activeEarthSolar ? (
                <section
                  className={'panel details ' + (mobileDetails ? 'expanded' : '')}
                  style={{ '--color': activeEarthSolar.color } as CSSProperties}
                >
                  <div className="summary">
                    <span className="sat">
                      {activeEarthSolar.kind === 'Spacecraft' ? (
                        <img src="/solar/webb.svg" width={24} alt="" />
                      ) : (
                        <Orbit size={22} />
                      )}
                    </span>
                    <button
                      className="name"
                      onClick={() =>
                        window.innerWidth <= 760 && window.innerHeight > 610
                          ? setMobileDetails(!mobileDetails)
                          : setPanel('details')
                      }
                    >
                      <strong>
                        {activeEarthSolar.id === 'JWST'
                          ? 'JWST · James Webb'
                          : activeEarthSolar.name.split(' · ')[0]}
                      </strong>
                      <small>
                        {activeEarthSolar.id === 'JWST'
                          ? webbTrack && webbState(webbTrack, time)
                            ? 'Sun–Earth L2 · Active'
                            : 'Spacecraft · L2'
                          : isDeepSpaceId(activeEarthSolar.id)
                            ? deepSpace?.missions.find((m) => m.id === activeEarthSolar.id)?.status ??
                              'Deep Space · JPL Horizons'
                            : activeEarthSolar.kind}
                      </small>
                    </button>
                    <button
                      className="more"
                      aria-label="Object details"
                      title="Object details"
                      onClick={() => setPanel('details')}
                    >
                      <Info size={18} />
                    </button>
                  </div>
                  {activeEarthSolar.id === 'JWST' ? (
                    <WebbPanel track={webbTrack} time={time} imperial={imperial} />
                  ) : isDeepSpaceId(activeEarthSolar.id) ? (
                    <DeepSpacePanel
                      mission={
                        deepSpace?.missions.find((m) => m.id === activeEarthSolar.id) ?? null
                      }
                      time={time}
                      earthHelio={
                        system?.map.get('Earth')
                          ? state(elements(system.map.get('Earth')!, days(time))).point
                          : { x: 1, y: 0, z: 0 }
                      }
                      imperial={imperial}
                    />
                  ) : earthSolarModel ? (
                    <div className="metrics">
                      <Metric
                        icon={<MoveHorizontal />}
                        label={earthSolarModel.local ? 'From Earth' : 'From Sun'}
                        value={formatCompact(earthSolarModel.distance)}
                        unit={earthSolarModel.distanceUnit}
                      />
                      <Metric
                        icon={<Gauge />}
                        label="Speed"
                        value={formatCompact(earthSolarModel.speed)}
                        unit={unit + '/s'}
                      />
                      <Metric
                        icon={<Orbit />}
                        label="Inclination"
                        value={formatCompact(Math.abs(earthSolarModel.el.i)) + '°'}
                        unit=""
                      />
                      <Metric
                        icon={<Clock3 />}
                        label="Period"
                        value={earthSolarModel.period}
                        unit={earthSolarModel.periodUnit}
                      />
                    </div>
                  ) : (
                    <p>Solar System center visible in geocentric sky.</p>
                  )}
                  <FactButton object={activeEarthSolar} open={() => setPanel('details')} />
                  <div className="solar-actions">
                    <button
                      className="focus"
                      onClick={() => camera.current?.focusSolar(activeEarthSolar.id)}
                    >
                      <Crosshair size={16} />
                      Focus object
                    </button>
                    <button
                      className="moons"
                      onClick={() => selectSolarObject(activeEarthSolar, false)}
                    >
                      <Sun size={15} />
                      {activeEarthSolar.id === 'JWST' ? 'L2 view' : 'Solar view'}
                    </button>
                  </div>
                </section>
              ) : (
                activeEarthOrbit && (
                  <section
                    className={'panel details ' + (mobileDetails ? 'expanded' : '')}
                    style={{ '--color': activeEarthOrbit.color } as CSSProperties}
                  >
                    <div className="summary">
                      <span className="sat">
                        <ObjectIcon entry={activeEarthOrbit.entry} size={24} />
                      </span>
                      <button
                        className="name"
                        onClick={() =>
                          window.innerWidth <= 760 && window.innerHeight > 610
                            ? setMobileDetails(!mobileDetails)
                            : setPanel('details')
                        }
                      >
                        <strong>{activeEarthOrbit.name}</strong>
                        <small>
                          NORAD {activeEarthOrbit.id} <span>·</span>{' '}
                          {activeEarthOrbit.entry.OBJECT_TYPE
                            ? kind(activeEarthOrbit.entry)
                            : activeEarthOrbit.period < 7680000
                              ? 'LEO'
                              : activeEarthOrbit.period < 80000000
                                ? 'MEO'
                                : activeEarthOrbit.period < 90000000
                                  ? 'GEO'
                                  : 'HEO'}
                        </small>
                      </button>
                      <div data-pop className="pop">
                        <button
                          className="more"
                          aria-label="Object options"
                          onClick={() => toggle('more')}
                        >
                          <Ellipsis size={20} />
                        </button>
                        {panel === 'more' && (
                          <div className="panel menu more-menu">
                            <button onClick={() => setPanel('details')}>
                              <Info size={16} />
                              Orbital details
                            </button>
                            <button onClick={() => removeEarthTrack(activeEarthOrbit)}>
                              <Trash2 size={16} />
                              Remove object
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    {activeEarthData ? (
                      <div className="metrics">
                        <Metric
                          icon={<ArrowUpFromLine />}
                          label="Altitude"
                          value={(activeEarthData.altitude * multiplier).toFixed(1)}
                          unit={unit}
                        />
                        <Metric
                          icon={<Gauge />}
                          label="Velocity"
                          value={(activeEarthData.speed * multiplier).toFixed(2)}
                          unit={unit + '/s'}
                        />
                        <Metric
                          icon={<Orbit />}
                          label="Inclination"
                          value={(+activeEarthOrbit.entry.INCLINATION).toFixed(2) + '°'}
                          unit=""
                        />
                        <Metric
                          icon={<Clock3 />}
                          label="Period"
                          value={(activeEarthOrbit.period / 60000).toFixed(1)}
                          unit="min"
                        />
                      </div>
                    ) : (
                      <p>Position unavailable at this time.</p>
                    )}
                    {stale && (
                      <button className="warning" onClick={() => setPanel('details')}>
                        Orbit estimate · Check data epoch
                      </button>
                    )}
                    <FactButton object={activeEarthOrbit} open={() => setPanel('details')} />
                    <button
                      className="focus"
                      onClick={() => selectEarthOrbit(activeEarthOrbit.id, true)}
                    >
                      <Crosshair size={17} />
                      Focus object
                    </button>
                  </section>
                )
              )}
            </aside>
            {dataLayers.launches && launchOffline && launchFeed && (
              <div className="offline earth-offline" role="status">
                Launch updates unavailable · Saved {calendar(launchFeed.checked)} at{' '}
                {clock(launchFeed.checked).slice(0, 5)} UTC
              </div>
            )}
          </>
        )}

        <LayerPanel
          open={panel === 'layers'}
          toggleOpen={() => toggle('layers')}
          frame={frame}
          dataLayers={dataLayers}
          setDataLayers={setDataLayers}
          displayLayers={displayLayers}
          setDisplayLayers={setDisplayLayers}
          counts={layerCounts}
        />

        {((frame==='earth' && !flight) ||
          (frame==='solar' && currentSolar?.name==='Earth') ||
          (frame==='cosmos' && cosmosMode==='map' && activeCosmic.id==='sys-sol')) &&
          <ScaleRail scale={scale}/>}
        {frame==='earth'&&dataLayers.launches&&activeLaunch&&<FlightPanel key={activeLaunch.id} mission={activeLaunch} time={time}
        flight={flight} connection={connection} now={realNow} load={f=>{
          setImported(f)
          if(f)camera.current?.focusSite(f.points[0].lat,f.points[0].lon,5e6)
        }} seek={(seconds,play)=>{
          update({time:activeLaunch.net+seconds*1000,playing:play,speed:play?10:1,live:false})
          if(play&&flight)camera.current?.focusSite(flight.points[0].lat,flight.points[0].lon+(flight.model?5:0),4.9e6)
        }}/>}
        <section className="controls">
          <div className="panel">
            <button title="Zoom in" aria-label="Zoom in" onClick={() => controls.current?.zoom(1.2)}>
              <Plus />
            </button>
            <button
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => controls.current?.zoom(1 / 1.2)}
            >
              <Minus />
            </button>
          </div>
          <div className="panel">
            <button
              title="Reset view"
              aria-label="Reset view"
              onClick={() => controls.current?.reset()}
            >
              <RotateCcw />
            </button>
            {document.fullscreenEnabled && (
              <button
                title="Fullscreen"
                aria-label="Fullscreen"
                onClick={() =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                }
              >
                {fullscreen ? <Minimize /> : <Maximize />}
              </button>
            )}
          </div>
        </section>
      </main>
      </Navigation.Provider>

      <Timeline
        solar={frame === 'solar'}
        player={player}
        update={update}
        speeds={panel === 'speed'}
        toggle={() => toggle('speed')}
      />

      {webcastPlayback && (
        <LaunchWebcastDialog
          playback={webcastPlayback}
          mission={launchFeed?.missions.find((o) => o.id === webcastPlayback.mission.id)}
          now={realNow}
          offline={launchOffline}
          close={() => setWebcastPlayback(null)}
        />
      )}

      <dialog
        ref={dialog}
        aria-labelledby="dialog-title"
        className={panel === 'details' ? 'panel profile-dialog' : 'panel'}
        onCancel={() => setPanel(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setPanel(null)
        }}
      >
        <article>
          <div className="section-title">
            <h2 id="dialog-title">{dialogTitle}</h2>
            <button aria-label="Close dialog" onClick={() => setPanel(null)}>
              <X size={20} />
            </button>
          </div>
          {panel === 'settings' && (
            <>
              <Toggle
                value={imperial}
                onChange={() => setImperial(!imperial)}
                label="Imperial units"
              />
              <Toggle
                value={displayLayers.paths}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, paths: !displayLayers.paths })
                }
                label="Orbit paths"
              />
              <Toggle
                value={displayLayers.labels}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, labels: !displayLayers.labels })
                }
                label="Object labels"
              />
              <Toggle
                value={displayLayers.clouds}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, clouds: !displayLayers.clouds })
                }
                label="Cloud cover (Earth)"
              />
              <Toggle
                value={displayLayers.lights}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, lights: !displayLayers.lights })
                }
                label="Night lights & sun (Earth)"
              />
              <Toggle
                value={displayLayers.graticule}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, graticule: !displayLayers.graticule })
                }
                label="Lat/lon graticule (CesiumRS)"
              />
              <Toggle
                value={displayLayers.hdTiles}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, hdTiles: !displayLayers.hdTiles })
                }
                label="HD Earth imagery tiles (zoomable)"
              />
              <Toggle
                value={displayLayers.realScale}
                onChange={() =>
                  setDisplayLayers({ ...displayLayers, realScale: !displayLayers.realScale })
                }
                label="True distance / altitude scale"
              />
              <button
                className="secondary"
                onClick={() => {
                  setDataLayers({ ...allDataLayers })
                  setDisplayLayers({ ...defaultDisplayLayers })
                  setImperial(false)
                }}
              >
                Reset all layers &amp; display settings
              </button>
              <section className="catalog-status" aria-label="Earth catalog updates">
                <strong>Earth catalogs</strong>
                {[satellites, debrisCatalog].map(({ data, failed, status, epoch }, i) => (
                  <div key={i}>
                    {i ? 'Debris & rocket bodies' : 'Satellites'} · {data.size.toLocaleString()} · {
                      failed ? 'Update failed' : status === 'paused' ? 'Refresh paused'
                      : status === 'enabled' ? 'Auto updates' : status === 'snapshot' ? 'Saved snapshot'
                      : status === 'stale' ? 'Update overdue' : 'Loading'}
                    {epoch && <small>Median epoch {epoch.slice(0,16).replace('T',' ')} UTC</small>}
                  </div>
                ))}
              </section>
              <button className="secondary" onClick={() => setPanel('help')}>
                Help and data sources
              </button>
            </>
          )}
          {panel === 'help' && (
            <>
              <p>
                OrbitScope uses a composable <strong>Layer System</strong> so you can combine any or
                all orbital datasets at once. Open <strong>Layers</strong> at the top-right to toggle
                Starlink, other satellites, debris fragments, rocket bodies, live launch sites,
                planets, dwarf planets, moons, the asteroid belt, comets, and JWST—or click{' '}
                <strong>All on</strong> to view everything together.
              </p>
              <p>
                Switch between the <strong>Solar System</strong> (heliocentric) and{' '}
                <strong>Earth</strong> (geocentric) camera frames at any time without losing your
                active layers. Press <kbd>/</kbd> to search across all 1.63+ million cataloged
                objects and launches.
              </p>
              <p>
                Drag to rotate, right-drag or Shift-drag on the CesiumRS Earth globe to tilt the
                horizon, scroll or pinch to zoom, and use the timeline to explore past or future
                dates. Press Space to pause playback or click Now to return to live UTC.
              </p>
              <h3>Engine &amp; data sources</h3>
              <p>
                The 3D Earth view is powered by{' '}
                <a href="https://github.com/mtdewwolf/CesiumRS" target="_blank" rel="noreferrer">
                  CesiumRS
                </a>{' '}
                (Rust compiled to WebAssembly) and WebGL, providing WGS84 ellipsoid geometry,
                perspective camera matrices, lat/lon graticule, and real-time astronomical solar
                lighting.
              </p>
              <p>
                Solar System positions use{' '}
                <a
                  href="https://ssd.jpl.nasa.gov/planets/approx_pos.html"
                  target="_blank"
                  rel="noreferrer"
                >
                  JPL planetary approximations
                </a>
                ,{' '}
                <a
                  href="https://ssd.jpl.nasa.gov/sb/elem_tables.html"
                  target="_blank"
                  rel="noreferrer"
                >
                  small-body elements
                </a>
                ,{' '}
                <a href="https://ssd.jpl.nasa.gov/sats/elem/" target="_blank" rel="noreferrer">
                  mean satellite orbits
                </a>
                , and JPL Horizons vectors for JWST.
              </p>
              <p>
                Earth satellites and debris use SGP4 propagation from{' '}
                <a href="https://celestrak.org/NORAD/elements/" target="_blank" rel="noreferrer">
                  CelesTrak
                </a>{' '}
                orbital elements. Launch schedules and webcasts come from{' '}
                <a href="https://ll.thespacedevs.com/docs" target="_blank" rel="noreferrer">
                  Launch Library 2
                </a>
                .
              </p>
              <p>
                Planet, Sun, Moon and sky textures adapted from{' '}
                <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">
                  Solar System Scope
                </a>{' '}
                under{' '}
                <a
                  href="https://creativecommons.org/licenses/by/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC BY 4.0
                </a>
                .
              </p>
            </>
          )}
          {panel === 'details' && frame === 'cosmos' && (
            <CosmosDetails
              obj={activeCosmic}
              planet={cosmosMode === 'system' ? activeExoplanet : null}
            />
          )}
          {panel === 'details' && frame === 'earth' && earthSelection.type === 'launch' && activeLaunch && (
            <LaunchDetailsBody
              mission={activeLaunch}
              now={realNow}
              offline={launchOffline}
              follow={followingLaunches.includes(activeLaunch.id)}
              onToggleFollow={() => toggleFollowLaunch(activeLaunch.id)}
              onWatch={(videoId) => {
                setPanel(null)
                setWebcastPlayback({ mission: activeLaunch, videoId })
              }}
            />
          )}
          {panel === 'details' && dialogSubject && (
            <Profile key={String(dialogSubject.id)} object={dialogSubject} />
          )}
          {panel === 'details' &&
            dialogSubject &&
            ('kind' in dialogSubject ? (
              <SolarDetails
                webbTrack={webbTrack}
                deepSpace={deepSpace}
                catalog={system}
                obj={dialogSubject}
                time={time}
                imperial={imperial}
              />
            ) : (
              <>
                <dl>
                  {Object.entries({
                    'Catalog name': dialogSubject.entry.OBJECT_NAME,
                    'Object type': kind(dialogSubject.entry),
                    ...(isSpaceX(dialogSubject.entry)
                      ? {
                          Program: isStarlink(dialogSubject.entry)
                            ? 'SpaceX · Starlink'
                            : 'SpaceX',
                        }
                      : {}),
                    ...(dialogSubject.entry.LAUNCH_DATE
                      ? {
                          [dialogSubject.entry.OBJECT_TYPE === 'DEB'
                            ? 'Parent launch date'
                            : 'Launch date']: dialogSubject.entry.LAUNCH_DATE,
                        }
                      : {}),
                    'NORAD ID': dialogSubject.id,
                    'International ID': dialogSubject.entry.OBJECT_ID,
                    Latitude: activeEarthData
                      ? Math.abs(activeEarthData.lat).toFixed(3) +
                        '° ' +
                        (activeEarthData.lat < 0 ? 'S' : 'N')
                      : '—',
                    Longitude: activeEarthData
                      ? Math.abs(activeEarthData.lon).toFixed(3) +
                        '° ' +
                        (activeEarthData.lon < 0 ? 'W' : 'E')
                      : '—',
                    Eccentricity: (+dialogSubject.entry.ECCENTRICITY).toFixed(6),
                    'Ascending node': (+dialogSubject.entry.RA_OF_ASC_NODE).toFixed(3) + '°',
                    'Data epoch (UTC)': dialogSubject.entry.EPOCH.slice(0, 19).replace('T', ' '),
                  }).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <p>
                  {stale
                    ? 'The displayed time is more than a week from the data epoch. Positions may be inaccurate.'
                    : 'Predictions use CelesTrak orbital elements and SGP4.'}
                </p>
                {(dialogSubject.entry.OBJECT_TYPE
                  ? debrisCatalog.paused
                  : satellites.paused) && (
                  <p>
                    Automatic updates are paused. Positions use the saved catalog and the data epoch
                    shown above.
                  </p>
                )}
                <button
                  className="secondary"
                  onClick={() => removeEarthTrack(dialogSubject)}
                >
                  Remove from tracking
                </button>
              </>
            ))}
          {panel === 'date' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const value = new FormData(e.currentTarget).get('utc')
                update({ ...player, time: Date.parse(value + 'Z'), live: false, playing: false })
                setPanel(null)
              }}
            >
              <input
                type="datetime-local"
                name="utc"
                required
                step="1"
                min={frame === 'solar' ? '1600-01-01T00:00' : '1957-01-01T00:00'}
                max={frame === 'solar' ? '2500-01-01T00:00' : '2100-01-01T00:00'}
                defaultValue={new Date(time).toISOString().slice(0, 19)}
              />
              <button className="secondary" type="submit">
                Set simulation time
              </button>
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  update(realtime())
                  setPanel(null)
                }}
              >
                Return to live
              </button>
            </form>
          )}
        </article>
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
