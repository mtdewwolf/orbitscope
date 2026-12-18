import { useEffect, useState, useMemo, useRef, type CSSProperties, type RefObject } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  ArrowLeft,
  Gauge,
  Orbit,
  Clock3,
  MoveHorizontal,
  Info,
  Plus,
  List,
  Moon,
  Satellite,
  X,
} from 'lucide-react'
import type { Catalog } from './catalog'
import { days, day, elements, state, sun, type SolarObject, au } from './dynamics'
import { SolarScene, type SolarLayers, type SolarCamera } from './Scene'
import { FactButton } from '../history/Profile'
import { textureName } from './paint'
import { webb, webbState, type WebbTrack } from './webb'
import { WebbPanel } from './WebbPanel'
import {
  deepSpaceDefaultObjects,
  isDeepSpaceId,
  type DeepSpaceCatalog,
} from './deepspace'
import { DeepSpacePanel, NeaRadarPanel } from './DeepSpacePanel'
import type { NeaApproach, NeaCatalog } from './nea'
import { hasAnyEarthLayer, layerForSolarObject, type DataLayers } from '../layers'

const thumbnail = (obj: SolarObject) => ({
  backgroundImage:
    obj.kind === 'Spacecraft' ? 'url(/solar/webb.svg)' : 'url(/solar/' + textureName(obj) + '.jpg)',
})

type Props = {
  catalog: Catalog
  time: number
  active: SolarObject
  select: (o: SolarObject) => void
  layers: SolarLayers
  dataLayers: DataLayers
  webbFrame: boolean
  setWebbFrame: (v: boolean) => void
  added: SolarObject[]
  setAdded: (fn: (prev: SolarObject[]) => SolarObject[]) => void
  onEnterEarth: () => void
  onEnterCosmos?: () => void
  camera: RefObject<SolarCamera | null>
  search: () => void
  details: () => void
  webbTrack?: WebbTrack | null
  deepSpace?: DeepSpaceCatalog | null
  neaCatalog?: NeaCatalog | null
  neaFailed?: boolean
  initialSolarTab?: 'objects' | 'nea'
  onSelectNea?: (item: NeaApproach) => void
  imperial: boolean
}
function fmt(value: number) {
  return Number.isFinite(value)
    ? value >= 1000000
      ? value.toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 4 })
      : value.toLocaleString('en-US', {
          maximumFractionDigits: value >= 1000 ? 0 : value >= 10 ? 1 : 3,
        })
    : 'Open'
}
function model(obj: SolarObject, time: number, imperial: boolean) {
  const local = obj.kind === 'Moon'
  const el = elements(obj, days(time))
  const { speed, distance } = state(el)
  const scale = imperial ? 0.621371 : 1
  const unit = imperial ? 'mi' : 'km'
  const years = el.period > 730
  const period = fmt(el.period / (years ? 365.25 : 1))
  return {
    el,
    local,
    scale,
    unit,
    distance,
    speed: speed * scale,
    period,
    periodUnit: !Number.isFinite(el.period) ? '' : years ? 'yr' : 'days',
  }
}

export function SolarDetails({
  obj,
  time,
  imperial,
  webbTrack,
  deepSpace,
  catalog,
}: {
  obj: SolarObject
  time: number
  webbTrack?: WebbTrack | null
  deepSpace?: DeepSpaceCatalog | null
  catalog?: Catalog | null
  imperial: boolean
}) {
  if (obj.kind === 'Spacecraft') {
    if (isDeepSpaceId(obj.id)) {
      const mission = deepSpace?.missions.find((m) => m.id === obj.id) ?? null
      const earthObj = catalog?.map.get('Earth')
      const earthHelio = earthObj ? state(elements(earthObj, days(time))).point : { x: 1, y: 0, z: 0 }
      return (
        <DeepSpacePanel
          mission={mission}
          time={time}
          earthHelio={earthHelio}
          imperial={imperial}
          details
        />
      )
    }
    return <WebbPanel track={webbTrack} time={time} imperial={imperial} details />
  }
  if (obj.kind === 'Star')
    return (
      <p>
        The Sun is the origin of this heliocentric view. Select an orbiting body to inspect its path.
      </p>
    )
  const { el, local, scale, unit, distance, speed, period, periodUnit } = model(obj, time, imperial)
  const length = (v: number) => fmt(v * (local ? scale : 1)) + (local ? ' ' + unit : ' AU')
  const date = (days: number) => new Date((10957.5 + days) * day).toISOString().split('T')[0]
  const details = {
    'Object type': obj.kind,
    ...(obj.number ? { 'Minor planet number': obj.number } : {}),
    'Orbit center': obj.parent ?? 'Sun',
    Distance: fmt(distance * scale * (local ? 1 : au)) + ' ' + unit,
    'Orbital speed': fmt(speed) + ' ' + unit + '/s',
    'Orbital period': period + ' ' + periodUnit,
    'Closest distance': length(el.q),
    'Farthest distance': el.e < 1 ? length((el.q * (1 + el.e)) / (1 - el.e)) : 'Unbound',
    Inclination: fmt(Math.abs(el.i)) + '°',
    Eccentricity: el.e.toFixed(7),
    'Ascending node': fmt(el.node) + '°',
    'Reference plane': obj.frame ?? 'J2000 ecliptic',
    ...(obj.dataEpoch !== undefined ? { 'Element epoch': date(obj.dataEpoch) } : {}),
    ...(obj.kind === 'Comet' ? { 'Perihelion reference': date(obj.elements![5]) } : {}),
  }
  return (
    <>
      <dl>
        {Object.entries(details).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        {local
          ? 'Mean orbit in the local reference plane. Moon positions are illustrative and can differ substantially from ephemerides.'
          : 'Estimated from JPL elements. Gravitational encounters and outgassing can change the trajectory.'}
      </p>
      {obj.kind !== 'Planet' && !local && (
        <a
          className="secondary"
          target="_blank"
          rel="noreferrer"
          href={
            'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=' +
            encodeURIComponent(String(obj.number ?? obj.name.split(' · ')[0].split(' (')[0]))
          }
        >
          Look up at JPL
        </a>
      )}
    </>
  )
}

export function SolarWorkspace({
  catalog,
  time,
  active,
  select,
  layers,
  dataLayers,
  webbFrame,
  setWebbFrame,
  added,
  setAdded,
  onEnterEarth,
  onEnterCosmos,
  camera,
  search,
  details,
  imperial,
  webbTrack,
  deepSpace,
  neaCatalog,
  neaFailed,
  initialSolarTab,
  onSelectNea,
}: Props) {
  const [focus, setFocus] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileList, setMobileList] = useState(false)
  const [hidden, setHidden] = useState<string[]>([])
  const [solarTab, setSolarTab] = useState<'objects' | 'nea'>(initialSolarTab ?? 'objects')
  useEffect(() => {
    if (initialSolarTab) setSolarTab(initialSolarTab)
  }, [initialSolarTab])
  const trackingWebb = active.id === 'JWST'
  const trackingDeepSpace = isDeepSpaceId(active.id)
  const activeDeepMission = trackingDeepSpace
    ? (deepSpace?.missions.find((m) => m.id === active.id) ?? null)
    : null
  const earthObj = catalog.map.get('Earth')
  const earthHelio = earthObj ? state(elements(earthObj, days(time))).point : { x: 1, y: 0, z: 0 }
  const inWebbFrame = trackingWebb && webbFrame
  const position = trackingWebb && webbTrack ? webbState(webbTrack, time) : null
  const local = active.kind === 'Moon'
  const primary = inWebbFrame
    ? catalog.map.get('Earth')!
    : local
      ? catalog.all.find((b) => b.name === active.parent)!
      : sun
  const satellites = useMemo(
    () => catalog.moons.filter((o) => o.parent === (active.parent ?? active.name)),
    [catalog, active],
  )
  const standard = useMemo(() => {
    const out: SolarObject[] = []
    const earth = catalog.map.get('Earth')
    if (dataLayers.planets) {
      out.push(...catalog.planets.slice(0, 3))
      if (dataLayers.jwst) out.push(webb)
      out.push(...catalog.planets.slice(3))
    } else {
      if (hasAnyEarthLayer(dataLayers) && earth) out.push(earth)
      if (dataLayers.jwst) out.push(webb)
    }
    if (dataLayers.dwarfs) out.push(...catalog.dwarfs)
    if (dataLayers.deepspace) out.push(...deepSpaceDefaultObjects())
    if (dataLayers.asteroids) {
      for (const id of ['a4', 'a101955', 'a99942']) {
        const a = catalog.map.get(id)
        if (a) out.push(a)
      }
    }
    if (dataLayers.comets) {
      const c12 = catalog.comets.find((o) => o.name.startsWith('12P/'))
      const c1 = catalog.comets.find((o) => o.name.startsWith('1P/'))
      if (c12) out.push(c12)
      if (c1) out.push(c1)
    }
    return out
  }, [catalog, dataLayers])

  useEffect(() => {
    setMobileList(false)
    setFocus(false)
    setHidden((ids) => ids.filter((id) => id !== active.id))
    if (
      !local &&
      active !== sun &&
      active.kind !== 'Spacecraft' &&
      !catalog.planets.some((b) => b.id === active.id) &&
      !catalog.dwarfs.some((b) => b.id === active.id) &&
      !standard.some((b) => b.id === active.id)
    )
      setAdded((prev) => [active, ...prev.filter((b) => b.id !== active.id)])
  }, [active, standard, local, catalog, setAdded])

  const visibleAdded = useMemo(
    () =>
      added.filter((o) => {
        const lid = layerForSolarObject(o)
        return !lid || dataLayers[lid]
      }),
    [added, dataLayers],
  )

  const rows = useMemo(() => {
    if (local) return satellites
    const dedup = new Map<string, SolarObject>()
    for (const o of [...visibleAdded, ...standard]) dedup.set(o.id, o)
    return [...dedup.values()]
  }, [local, satellites, visibleAdded, standard])

  const objects = useMemo(() => {
    if (inWebbFrame) return [primary, active]
    const show = local
      ? [
          active,
          ...satellites
            .filter(
              (o) =>
                o !== active &&
                o.elements![1] < active.elements![1] * 3 &&
                o.elements![1] > active.elements![1] * 0.15,
            )
            .slice(0, 6),
        ]
      : rows
    const list = [primary, ...show.filter((o) => !hidden.includes(o.id))]
    // Keep Earth present if JWST is shown in heliocentric overview so connector has an anchor.
    if (!local && dataLayers.jwst && !list.some((o) => o.name === 'Earth')) {
      const earth = catalog.map.get('Earth')
      if (earth) list.push(earth)
    }
    return list
  }, [inWebbFrame, rows, local, active, satellites, primary, hidden, dataLayers.jwst, catalog])

  useEffect(() => {
    document.querySelector('.solar-list .selected')?.scrollIntoView({ block: 'nearest' })
  }, [active, rows, mobileList])

  const data =
    trackingWebb || trackingDeepSpace || active.kind === 'Star' ? null : model(active, time, imperial)
  function choose(o: SolarObject) {
    setHidden((ids) => ids.filter((id) => id !== o.id))
    setMobileList(false)
    setFocus(false)
    if (o.id !== 'JWST') setWebbFrame(false)
    select(o)
  }
  const sceneCamera = useRef<SolarCamera>(null)
  useEffect(() => {
    camera.current = {
      zoom: (n) => sceneCamera.current?.zoom(n),
      reset: () => {
        setFocus(false)
        sceneCamera.current?.reset()
      },
    }
    return () => {
      camera.current = null
    }
  }, [camera, sceneCamera])
  const color = { '--color': active.color } as CSSProperties

  return (
    <>
      <SolarScene
        catalog={catalog}
        webbTrack={webbTrack}
        deepSpace={deepSpace}
        webbPosition={position}
        webbFrame={inWebbFrame}
        dataLayers={dataLayers}
        objects={objects}
        active={active}
        time={time}
        layers={layers}
        select={choose}
        onEnterEarth={onEnterEarth}
        onEnterCosmos={onEnterCosmos}
        camera={sceneCamera}
        focus={focus}
      />
      <button className="panel mobile-objects" onClick={() => setMobileList(!mobileList)}>
        <List size={18} />
        {local ? primary.name + ' moons' : 'Objects'}
      </button>
      {(focus || local || inWebbFrame) && (
        <button
          className="panel solar-back"
          onClick={() => {
            if (focus) setFocus(false)
            else if (inWebbFrame) setWebbFrame(false)
            else choose(primary)
          }}
        >
          <ArrowLeft size={16} />
          {focus ? 'Overview' : 'Solar System'}
        </button>
      )}
      <aside className={'solar-list ' + (mobileList ? 'show-list' : '')}>
        <section className="panel tracked">
          <div className="section-title">
            <button className="heading" onClick={() => setCollapsed(!collapsed)}>
              {local
                ? primary.name + ' moons'
                : solarTab === 'nea'
                  ? 'NEA Radar'
                  : 'Solar System'}{' '}
              <small>
                {solarTab === 'nea' && !local ? (neaCatalog?.count ?? 0) : rows.length}
              </small>
              {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            </button>
            <div className="sidebar-head-actions">
              {!local && (
                <div className="sidebar-tabs" role="tablist" aria-label="Solar panel">
                  <button
                    role="tab"
                    aria-selected={solarTab === 'objects'}
                    onClick={() => {
                      setCollapsed(false)
                      setSolarTab('objects')
                    }}
                  >
                    Objects
                  </button>
                  <button
                    role="tab"
                    aria-selected={solarTab === 'nea'}
                    onClick={() => {
                      setCollapsed(false)
                      setSolarTab('nea')
                    }}
                  >
                    NEAs
                  </button>
                </div>
              )}
              <button
                className="add"
                data-pop
                title="Browse catalog"
                aria-label="Browse catalog"
                onClick={search}
              >
                <Plus size={18} />
              </button>
            </div>
          </div>
          {!collapsed && !local && solarTab === 'nea' && (
            <NeaRadarPanel
              catalog={neaCatalog ?? null}
              failed={Boolean(neaFailed)}
              time={time}
              onSelectApproach={(item) => {
                setMobileList(false)
                onSelectNea?.(item)
              }}
            />
          )}
          {!collapsed && (local || solarTab === 'objects') && (
            <div className="tracks">
              {rows.map((o) => (
                <div
                  className={
                    'row ' +
                    (o.id === active.id ? 'selected ' : '') +
                    (hidden.includes(o.id) ? 'hidden' : '')
                  }
                  key={o.id}
                  style={{ '--color': o.color } as CSSProperties}
                >
                  <button className="choose" onClick={() => choose(o)}>
                    <i className={'thumb ' + o.kind.toLowerCase()} style={thumbnail(o)} />
                    <span>
                      {o.id === 'JWST' ? 'JWST · James Webb' : o.name.split(' · ')[0]}
                    </span>
                  </button>
                  {!local && (
                    <button
                      className="eye"
                      aria-label={(hidden.includes(o.id) ? 'Show ' : 'Hide ') + o.name}
                      onClick={() =>
                        setHidden((ids) =>
                          ids.includes(o.id) ? ids.filter((id) => id !== o.id) : [...ids, o.id],
                        )
                      }
                    >
                      {hidden.includes(o.id) ? <EyeOff /> : <Eye />}
                    </button>
                  )}
                  {added.some((a) => a.id === o.id) && (
                    <button
                      className="eye"
                      title="Remove from tracking"
                      aria-label={'Remove ' + o.name}
                      onClick={() => {
                        if (active.id === o.id) choose(catalog.planets[2] ?? sun)
                        setAdded((list) => list.filter((b) => b.id !== o.id))
                      }}
                    >
                      <X />
                    </button>
                  )}
                </div>
              ))}
              {!rows.length && (
                <button data-pop className="empty" onClick={search}>
                  Enable a Solar System layer or search objects
                </button>
              )}
            </div>
          )}
          <button className="browse" data-pop onClick={search}>
            Browse {catalog.count.toLocaleString('en-US')} objects <Orbit size={16} />
          </button>
        </section>
        <section className="panel details expanded" style={color}>
          <div className="summary">
            <span
              className={'thumb large ' + active.kind.toLowerCase()}
              style={thumbnail(active)}
            />
            <button className="name" onClick={details}>
              <strong>{trackingWebb ? 'JWST · James Webb' : active.name.split(' · ')[0]}</strong>
              <small>
                {trackingWebb
                  ? position
                    ? 'L2 · JPL ' + (position.predicted ? 'prediction' : 'reconstruction')
                    : 'Spacecraft · L2'
                  : trackingDeepSpace
                    ? activeDeepMission?.status ?? 'Deep Space · JPL Horizons'
                    : active.kind}
                {local ? ' · ' + primary.name : active.number ? ' · #' + active.number : ''}
              </small>
            </button>
            <button
              className="more"
              aria-label="Orbital details"
              title="Orbital details"
              onClick={details}
            >
              <Info size={18} />
            </button>
          </div>
          {trackingWebb ? (
            <WebbPanel track={webbTrack} time={time} imperial={imperial} />
          ) : trackingDeepSpace ? (
            <DeepSpacePanel
              mission={activeDeepMission}
              time={time}
              earthHelio={earthHelio}
              imperial={imperial}
            />
          ) : data ? (
            <div className="metrics">
              <div className="metric">
                <div>
                  <MoveHorizontal />
                  {local ? 'Distance' : 'From Sun'}
                </div>
                <strong>{fmt(data.distance * (local ? data.scale : 1))}</strong>{' '}
                <small>{local ? data.unit : 'AU'}</small>
              </div>
              <div className="metric">
                <div>
                  <Gauge />
                  Speed
                </div>
                <strong>{fmt(data.speed)}</strong> <small>{data.unit}/s</small>
              </div>
              <div className="metric">
                <div>
                  <Orbit />
                  Inclination
                </div>
                <strong>{fmt(Math.abs(data.el.i))}°</strong>
              </div>
              <div className="metric">
                <div>
                  <Clock3 />
                  Period
                </div>
                <strong>{data.period}</strong> <small>{data.periodUnit}</small>
              </div>
            </div>
          ) : (
            <p>Center of the Solar System view</p>
          )}
          <FactButton object={active} open={details} />
          <div className="solar-actions">
            {trackingWebb ? (
              <button
                className="focus"
                disabled={!position}
                title={inWebbFrame ? 'Solar overview' : 'L2 halo view'}
                aria-label={inWebbFrame ? 'Solar overview' : 'L2 halo view'}
                onClick={() => setWebbFrame(!inWebbFrame)}
              >
                <Crosshair size={16} />
                {inWebbFrame ? 'Solar overview' : 'L2 halo view'}
              </button>
            ) : (
              <button
                className="focus"
                title={focus ? 'Overview' : 'Focus object'}
                aria-label={focus ? 'Overview' : 'Focus object'}
                onClick={() => {
                  setHidden((ids) => ids.filter((id) => id !== active.id))
                  setFocus(!focus)
                }}
              >
                <Crosshair size={16} />
                {focus ? 'Overview' : active.name === 'Earth' ? 'Focus' : 'Focus object'}
              </button>
            )}
            {!local && active.name === 'Earth' && (
              <button
                className="moons"
                title="Switch to Earth orbit view"
                onClick={onEnterEarth}
              >
                <Satellite size={15} />
                Orbits
              </button>
            )}
            {!local && satellites.length > 0 && (
              <button
                className="moons"
                title={'Explore ' + active.name + ' moons'}
                onClick={() => choose(satellites[0])}
              >
                <Moon size={15} />
                {satellites.length === 1 ? 'Moon' : 'Moons'}
              </button>
            )}
          </div>
        </section>
      </aside>
    </>
  )
}
