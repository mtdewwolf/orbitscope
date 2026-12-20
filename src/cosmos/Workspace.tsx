import {LensingMap} from '../universe/LensingMap'
import { useMemo, useState, type CSSProperties, type RefObject } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Clock3,
  Compass,
  ExternalLink,
  Flame,
  Globe2,
  Info,
  List,
  MoveHorizontal,
  Orbit,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react'
import {
  cosmicCatalog,
  formatLightYears,
  formatSolarMass,
  matchesScale,
  type CosmicKind,
  type CosmicObject,
  type CosmicScale,
  type Exoplanet,
} from './catalog'
import { table } from '../observatory/feeds'
import { cosmicRecord } from '../universe/fields'
import { CosmosScene, type CosmosCamera, type CosmosViewMode } from './Scene'
import type { DataLayers } from '../layers'

type Props = {
  dataLayers: DataLayers
  active: CosmicObject
  activePlanet: Exoplanet | null
  mode: CosmosViewMode
  setMode: (mode: CosmosViewMode) => void
  selectObject: (obj: CosmicObject) => void
  selectPlanet: (planet: Exoplanet | null) => void
  onNavigate: (obj: CosmicObject) => void
  onEnterSolar: () => void
  time: number
  showPaths: boolean
  showLabels: boolean
  camera: RefObject<CosmosCamera | null>
  search: () => void
  details: () => void
}

function layerAllowsCosmic(obj: CosmicObject, layers: DataLayers): boolean {
  if(obj.archive)return layers[obj.archive]
  switch (obj.kind) {
    case 'Star system':
      return layers.systems
    case 'Nebula':
      return layers.nebulae
    case 'Black hole':
      return layers.blackholes
    case 'Cosmic filament': return layers.filaments
    case 'Cosmic void': return layers.voids
    case 'Active nucleus': return layers.quasars
    case 'Galaxy':
      return layers.galaxies
  }
}

export function CosmosDetails({ obj, planet }: { obj: CosmicObject; planet?: Exoplanet | null }) {
  if (planet) {
    return (
      <>
        <p>{planet.fact}</p>
        <dl>
          <div>
            <dt>Host system</dt>
            <dd>{obj.name}</dd>
          </div>
          <div>
            <dt>World type</dt>
            <dd>{planet.type}</dd>
          </div>
          <div>
            <dt>Habitable zone</dt>
            <dd>
              {obj.archive
                ? planet.habitableZone
                  ? 'Temperate flux candidate'
                  : 'Unknown'
                : planet.habitableZone
                  ? 'Yes (temperate zone)'
                  : 'Outside habitable zone'}
            </dd>
          </div>
          <div>
            <dt>Semi-major axis</dt>
            <dd>{planet.semiMajorAu} AU</dd>
          </div>
          <div>
            <dt>Orbital period</dt>
            <dd>{planet.periodDays.toLocaleString('en-US')} Earth days</dd>
          </div>
          <div>
            <dt>Radius</dt>
            <dd>{planet.radiusEarth} R⊕</dd>
          </div>
          {planet.massEarth !== undefined && (
            <div>
              <dt>Mass</dt>
              <dd>{planet.massEarth.toLocaleString('en-US')} M⊕</dd>
            </div>
          )}
          <div>
            <dt>Equilibrium temp</dt>
            <dd>
              {planet.eqTempK == null
                ? 'Unknown'
                : planet.eqTempK + ' K (' + Math.round(planet.eqTempK - 273.15) + ' °C)'}
            </dd>
          </div>
          <div>
            <dt>Discovered</dt>
            <dd>{planet.discovered}</dd>
          </div>
          <div>
            <dt>System distance</dt>
            <dd>{obj.directionOnly ? 'Direction only' : formatLightYears(obj.distanceLy)}</dd>
          </div>
        </dl>
        <a className="secondary" href={obj.sourceUrl} target="_blank" rel="noreferrer">
          View source <ExternalLink size={14} />
        </a>
      </>
    )
  }

  const parsecs = obj.distanceLy / 3.26156
  return (
    <>
      <p>{obj.summary}</p>
      {obj.lens && <LensingMap key={obj.id} lens={obj.lens}/> }
      <p className="cosmos-fact-box">
        <strong>Cosmic fact:</strong> {obj.fact}
      </p>
      <dl>
        <div>
          <dt>Category</dt>
          <dd>
            {obj.archive ? '' : obj.kind + ' · '}
            {obj.subtype}
          </dd>
        </div>
        {obj.designation && (
          <div>
            <dt>Designation</dt>
            <dd>{obj.designation}</dd>
          </div>
        )}
        <div>
          <dt>Distance</dt>
          <dd>
            {obj.directionOnly ? 'Direction only' : formatLightYears(obj.distanceLy)}
            {obj.distanceLy > 0
              ? ` (${parsecs >= 1e6 ? (parsecs / 1e6).toFixed(2) + ' Mpc' : parsecs >= 1e3 ? (parsecs / 1e3).toFixed(1) + ' kpc' : parsecs.toFixed(2) + ' pc'})`
              : ''}
          </dd>
        </div>
        <div>
          <dt>Sky coordinates (J2000)</dt>
          <dd>
            RA {obj.raDeg.toFixed(2)}° · Dec {obj.decDeg >= 0 ? '+' : ''}
            {obj.decDeg.toFixed(2)}°
          </dd>
        </div>
        {obj.constellation && (
          <div>
            <dt>Constellation</dt>
            <dd>{obj.constellation}</dd>
          </div>
        )}
        {obj.massSolar !== undefined && (
          <div>
            <dt>Estimated mass</dt>
            <dd>{formatSolarMass(obj.massSolar)}</dd>
          </div>
        )}
        {obj.radiusLy !== undefined && (
          <div>
            <dt>Physical radius</dt>
            <dd>{formatLightYears(obj.radiusLy)}</dd>
          </div>
        )}
        {obj.spectralType && (
          <div>
            <dt>Spectral class</dt>
            <dd>{obj.spectralType}</dd>
          </div>
        )}
        {obj.schwarzschildKm !== undefined && (
          <div>
            <dt>Event horizon radius</dt>
            <dd>
              {obj.schwarzschildKm >= 1e6
                ? `${(obj.schwarzschildKm / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 })}M km`
                : `${obj.schwarzschildKm.toLocaleString('en-US')} km`}
            </dd>
          </div>
        )}
        {obj.planets && (
          <div>
            <dt>Cataloged exoplanets</dt>
            <dd>{obj.planets.length}</dd>
          </div>
        )}
        {obj.discovered && (
          <div>
            <dt>Discovery / Milestone</dt>
            <dd>{obj.discovered}</dd>
          </div>
        )}
      </dl>
      <a className="secondary" href={obj.sourceUrl} target="_blank" rel="noreferrer">
        NASA / Observatory reference <ExternalLink size={14} />
      </a>
    </>
  )
}

export function CosmosWorkspace({
  dataLayers,
  active,
  activePlanet,
  mode,
  setMode,
  selectObject,
  selectPlanet,
  onNavigate,
  onEnterSolar,
  time,
  showPaths,
  showLabels,
  camera,
  search,
  details,
}: Props) {
  const [kindFilter, setKindFilter] = useState<'All' | CosmicKind>('All')
  const [scale, setScale] = useState<CosmicScale>('all')
  const [linkIssue, setLinkIssue]=useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileList, setMobileList] = useState(false)

  const visibleObjects = useMemo(
    () =>
      cosmicCatalog.filter(
        (obj) =>
          layerAllowsCosmic(obj, dataLayers) &&
          matchesScale(obj, scale) &&
          (kindFilter === 'All' || obj.kind === kindFilter),
      ),
    [dataLayers, scale, kindFilter],
  )

  const sceneObjects = useMemo(() => {
    if (visibleObjects.some((o) => o.id === active.id)) return visibleObjects
    return [active, ...visibleObjects]
  }, [visibleObjects, active])

  function chooseObject(obj: CosmicObject) {
    setMobileList(false)
    selectPlanet(null)
    if (mode !== 'map') setMode('map')
    selectObject(obj)
  }

  function enterSystem(obj: CosmicObject, planet?: Exoplanet) {
    selectObject(obj)
    selectPlanet(planet ?? obj.planets?.[0] ?? null)
    setMode('system')
    setMobileList(false)
  }

  function enterBlackHole(obj: CosmicObject) {
    selectObject(obj)
    selectPlanet(null)
    setMode('blackhole')
    setMobileList(false)
  }

  const showingPlanet = mode === 'system' && activePlanet

  return (
    <>
      <CosmosScene
        layers={dataLayers}
        scale={scale}
        objects={sceneObjects}
        active={active}
        activePlanet={activePlanet}
        mode={mode}
        time={time}
        showPaths={showPaths}
        showLabels={showLabels}
        selectObject={chooseObject}
        selectPlanet={(pl) => selectPlanet(pl)}
        onEnterSolar={onEnterSolar}
        camera={camera}
      />

      <button className="panel mobile-objects" onClick={() => setMobileList(!mobileList)}>
        <List size={18} />
        {mode === 'system'
          ? `${active.name.split(' (')[0]} worlds`
          : `Cosmos (${visibleObjects.length})`}
      </button>

      {mode !== 'map' && (
        <button
          className="panel solar-back"
          onClick={() => {
            setMode('map')
            selectPlanet(null)
          }}
        >
          <ArrowLeft size={16} />
          Back to Cosmos
        </button>
      )}

      <aside className={'solar-list cosmos-list ' + (mobileList ? 'show-list' : '')}>
        <section className="panel tracked">
          <div className="section-title">
            <button className="heading" onClick={() => setCollapsed(!collapsed)}>
              {mode === 'system' ? active.name.split(' (')[0] : 'Deep Cosmos'}{' '}
              <small>{mode === 'system' ? (active.planets?.length ?? 0) : visibleObjects.length}</small>
              {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            </button>
            <button
              className="add"
              data-pop
              title="Search entire universe"
              aria-label="Search entire universe"
              onClick={search}
            >
              <Plus size={18} />
            </button>
          </div>

          {!collapsed && mode === 'system' && active.planets && (
            <div className="tracks">
              {active.planets.map((pl) => (
                <div
                  key={pl.id}
                  className={'row ' + (activePlanet?.id === pl.id ? 'selected' : '')}
                  style={{ '--color': pl.color } as CSSProperties}
                >
                  <button
                    className="choose"
                    onClick={() => {
                      selectPlanet(pl)
                      setMobileList(false)
                    }}
                  >
                    <i />
                    <span>{pl.name}</span>
                    <small>
                      {pl.habitableZone ? 'HZ · ' : ''}
                      {pl.semiMajorAu} AU
                    </small>
                  </button>
                </div>
              ))}
            </div>
          )}

          {!collapsed && mode !== 'system' && (
            <>
              <div className="cosmos-filters" role="tablist" aria-label="Cosmic category">
                {(['All', 'Star system', 'Nebula', 'Black hole', 'Galaxy'] as const).map((k) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={kindFilter === k}
                    onClick={() => setKindFilter(k)}
                  >
                    {k === 'Star system'
                      ? 'Systems'
                      : k === 'Black hole'
                        ? 'Black holes'
                        : k === 'Nebula'
                          ? 'Nebulae'
                          : k === 'Galaxy'
                            ? 'Galaxies'
                            : 'All'}
                  </button>
                ))}
              </div>
              <div className="cosmos-scales" aria-label="Cosmic scale">
                {(
                  [
                    ['all', 'All scales'],
                    ['local', '≤ 2k ly'],
                    ['milkyway', 'Milky Way'],
                    ['extragalactic', 'Extragalactic'],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} className={scale === id ? 'chosen' : ''} onClick={() => setScale(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="tracks cosmos-tracks">
                {visibleObjects.map((obj) => (
                  <div
                    key={obj.id}
                    className={'row ' + (obj.id === active.id ? 'selected' : '')}
                    style={{ '--color': obj.color } as CSSProperties}
                  >
                    <button className="choose" onClick={() => chooseObject(obj)}>
                      <i />
                      <span>{obj.name.split(' (')[0]}</span>
                      <small>
                        {obj.directionOnly ? 'Direction only' : formatLightYears(obj.distanceLy)}
                      </small>
                    </button>
                  </div>
                ))}
                {!visibleObjects.length && (
                  <div className="empty-note">Enable cosmic layers or switch scale to view objects.</div>
                )}
              </div>
            </>
          )}
        </section>

        <section
          className="panel details expanded"
          style={{ '--color': showingPlanet ? activePlanet.color : active.color } as CSSProperties}
        >
          <div className="summary">
            <span
              className="sat cosmos-badge"
              style={{ color: showingPlanet ? activePlanet.color : active.color }}
            >
              {showingPlanet ? (
                <Globe2 size={22} />
              ) : active.kind === 'Black hole' ? (
                <CircleDot size={22} />
              ) : active.kind === 'Nebula' ? (
                <Sparkles size={22} />
              ) : active.kind === 'Galaxy' ? (
                <Orbit size={22} />
              ) : (
                <Sun size={22} />
              )}
            </span>
            <button className="name" onClick={details}>
              <strong>{showingPlanet ? activePlanet.name : active.name}</strong>
              <small>
                {showingPlanet
                  ? `${activePlanet.type}${activePlanet.habitableZone ? (active.archive ? ' · Temperate flux' : ' · Habitable Zone') : ''}`
                  : active.archive
                    ? active.subtype
                    : `${active.kind} · ${active.subtype}`}
              </small>
            </button>
            <button
              className="more"
              aria-label="Object details"
              title="Object details"
              onClick={details}
            >
              <Info size={18} />
            </button>
          </div>

          {showingPlanet ? (
            <div className="metrics">
              <div className="metric">
                <div>
                  <MoveHorizontal />
                  Orbit
                </div>
                <strong>{activePlanet.semiMajorAu}</strong> <small>AU</small>
              </div>
              <div className="metric">
                <div>
                  <Clock3 />
                  Year
                </div>
                <strong>
                  {activePlanet.periodDays < 10
                    ? activePlanet.periodDays.toFixed(2)
                    : Math.round(activePlanet.periodDays)}
                </strong>{' '}
                <small>days</small>
              </div>
              <div className="metric">
                <div>
                  <Globe2 />
                  Radius
                </div>
                <strong>{activePlanet.radiusEarth}</strong> <small>R⊕</small>
              </div>
              <div className="metric">
                <div>
                  <Flame />
                  Eq. Temp
                </div>
                <strong>{activePlanet.eqTempK ?? '—'}</strong> <small>K</small>
              </div>
            </div>
          ) : (
            <div className="metrics">
              <div className="metric">
                <div>
                  <MoveHorizontal />
                  Distance
                </div>
                <strong className="metric-text">
                  {active.directionOnly ? 'Sky only' : formatLightYears(active.distanceLy)}
                </strong>
              </div>
              <div className="metric">
                <div>
                  <Orbit />
                  {active.massSolar ? 'Mass' : active.radiusLy ? 'Radius' : 'Type'}
                </div>
                <strong className="metric-text">
                  {active.massSolar
                    ? formatSolarMass(active.massSolar)
                    : active.radiusLy
                      ? formatLightYears(active.radiusLy)
                      : active.archive
                        ? active.subtype
                        : active.kind}
                </strong>
              </div>
              <div className="metric">
                <div>
                  <Compass />
                  {active.spectralType ? 'Class' : active.constellation ? 'Sky' : 'Structure'}
                </div>
                <strong className="metric-text">
                  {active.spectralType?.split(' ')[0] ??
                    active.constellation?.split(' ')[0] ??
                    active.subtype.split(' ')[0]}
                </strong>
              </div>
              <div className="metric">
                <div>
                  <Sparkles />
                  {active.planets ? 'Exoplanets' : active.hasJets ? 'Jets' : 'Discovered'}
                </div>
                <strong className="metric-text">
                  {active.planets
                    ? `${active.planets.length} modeled`
                    : active.hasJets
                      ? 'Relativistic'
                      : (active.discovered?.split(' ')[0] ?? 'Cataloged')}
                </strong>
              </div>
            </div>
          )}

          <button className="fact-teaser" onClick={details}>
            <span className="fact-head">
              <Sparkles size={13} />
              <strong>Cosmic fact &amp; details</strong>
            </span>
            <p>{showingPlanet ? activePlanet.fact : active.fact}</p>
          </button>

          {active.id === 'neb-hand' && (
            <button className="focus" onClick={async()=>{
              try{
                const row=(await table('pulsars')).find(x=>x.id==='J1513-5908')
                if(!row)throw Error()
                setLinkIssue(false)
                onNavigate(cosmicRecord({...row,source:'pulsars'}))
              }catch{setLinkIssue(true)}
            }}><Orbit size={16}/>{linkIssue?'Retry pulsar lookup':'View pulsar PSR B1509-58'}</button>
          )}
          {active.id==='pulsars/J1513-5908' && <button className="focus" onClick={()=>onNavigate(cosmicCatalog.find(o=>o.id==='neb-hand')!)}><Sparkles size={16}/>View Hand of God</button>}
          {active.id === 'sys-sol' && (
            <button className="focus" onClick={onEnterSolar}>
              <Sun size={16} />
              Enter Solar System 3D
            </button>
          )}
          {active.planets && active.planets.length > 0 && mode !== 'system' && (
            <button
              className="focus"
              onClick={() =>
                enterSystem(
                  active,
                  active.planets?.find((p) => p.name === active.name),
                )
              }
            >
              <Globe2 size={16} />
              Explore {active.planets.length} {active.planets.length === 1 ? 'exoplanet' : 'exoplanets'}{' '}
              in 3D
            </button>
          )}
          {active.kind === 'Black hole' && mode !== 'blackhole' && (
            <button className="focus" onClick={() => enterBlackHole(active)}>
              <CircleDot size={16} />
              Inspect black hole in 3D
            </button>
          )}
        </section>
      </aside>
    </>
  )
}
