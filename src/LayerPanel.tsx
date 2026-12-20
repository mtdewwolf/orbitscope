import { ChevronDown, Layers3, Sparkles } from 'lucide-react'
import {
  activeLayerCount,
  allDataLayers,
  allLayersEnabled,
  cosmosLayerIds,
  cosmosOnlyLayers,
  earthLayerIds,
  earthOnlyLayers,
  layerCatalog,
  noDataLayers,
  solarLayerIds,
  solarOnlyLayers,
  type DataLayerId,
  type DataLayers,
  type DisplayLayers,
  type Frame,
} from './layers'

export type LayerCounts = Partial<Record<DataLayerId, string>>

type Props = {
  open: boolean
  toggleOpen: () => void
  frame: Frame
  dataLayers: DataLayers
  setDataLayers: (next: DataLayers) => void
  displayLayers: DisplayLayers
  setDisplayLayers: (next: DisplayLayers) => void
  counts: LayerCounts
}

function formatSwitchLabel(key: keyof DisplayLayers, frame: Frame) {
  if (key === 'realScale') return frame === 'solar' ? 'True distance scale' : 'True altitude scale'
  return {
    lightTime: 'Earth light delay',
    paths: 'Orbit paths',
    labels: 'Object labels',
    clouds: 'Cloud cover',
    lights: 'Night lights & sun',
    graticule: 'Lat/lon graticule',
    hdTiles: 'HD Earth imagery tiles',
    aurora: 'NOAA aurora forecast',
  }[key]
}

export function LayerPanel({
  open,
  toggleOpen,
  frame,
  dataLayers,
  setDataLayers,
  displayLayers,
  setDisplayLayers,
  counts,
}: Props) {
  const count = activeLayerCount(dataLayers)
  const total = layerCatalog.length
  const isAll = allLayersEnabled(dataLayers)
  const earthGroupOn = earthLayerIds.every((id) => dataLayers[id])
  const solarGroupOn = solarLayerIds.every((id) => dataLayers[id])
  const cosmosGroupOn = cosmosLayerIds.every((id) => dataLayers[id])

  function toggleData(id: DataLayerId) {
    setDataLayers({ ...dataLayers, [id]: !dataLayers[id] })
  }
  function toggleGroup(ids: readonly DataLayerId[], allOn: boolean) {
    const next = { ...dataLayers }
    for (const id of ids) next[id] = !allOn
    setDataLayers(next)
  }

  const displayKeys: (keyof DisplayLayers)[] =
    frame === 'earth'
      ? ['paths', 'labels', 'hdTiles', 'clouds', 'lights', 'aurora', 'graticule', 'realScale']
      : frame === 'cosmos'
        ? ['paths', 'labels']
        : ['paths', 'labels', 'realScale', 'lightTime']

  return (
    <div className="layers pop" data-pop>
      <button
        className={'panel layer-button ' + (isAll ? 'all-on' : '')}
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <Layers3 size={17} />
        <span>Layers</span>
        <b className="layer-badge">{isAll ? 'All' : `${count}/${total}`}</b>
        <ChevronDown size={14} />
      </button>
      {open && (
        <section className="panel menu layer-menu layer-drawer" aria-label="Scene layers">
          <div className="layer-presets">
            <button
              className={isAll ? 'chosen' : ''}
              onClick={() => setDataLayers({ ...allDataLayers })}
              title="Enable every layer at once"
            >
              <Sparkles size={13} />
              All on
            </button>
            <button
              onClick={() => setDataLayers({ ...earthOnlyLayers })}
              title="Earth satellites, debris, launches, Moon and JWST"
            >
              Earth
            </button>
            <button
              onClick={() => setDataLayers({ ...solarOnlyLayers })}
              title="Planets, dwarfs, moons, asteroids, comets and JWST"
            >
              Solar
            </button>
            <button
              onClick={() => setDataLayers({ ...cosmosOnlyLayers })}
              title="Star systems, exoplanets, nebulae, black holes and galaxies"
            >
              Cosmos
            </button>
            <button onClick={() => setDataLayers({ ...noDataLayers })} title="Hide all object layers">
              Clear
            </button>
          </div>

          <div className="layer-scroll">
            <div className="layer-group">
              <div className="layer-group-head">
                <span>Earth orbit &amp; launches</span>
                <button
                  className="group-toggle"
                  onClick={() => toggleGroup(earthLayerIds, earthGroupOn)}
                >
                  {earthGroupOn ? 'Hide all' : 'Show all'}
                </button>
              </div>
              {layerCatalog
                .filter((m) => m.group === 'earth')
                .map((meta) => (
                  <button
                    key={meta.id}
                    className="toggle layer-row"
                    role="switch"
                    aria-checked={dataLayers[meta.id]}
                    title={meta.summary}
                    onClick={() => toggleData(meta.id)}
                  >
                    <span className="layer-name">
                      <em
                        className="swatch"
                        style={{
                          background: dataLayers[meta.id] ? meta.color : 'transparent',
                          borderColor: meta.color,
                        }}
                      />
                      <span>{meta.label}</span>
                      {counts[meta.id] && <small>{counts[meta.id]}</small>}
                    </span>
                    <i />
                  </button>
                ))}
            </div>

            <div className="layer-group">
              <div className="layer-group-head">
                <span>Solar System</span>
                <button
                  className="group-toggle"
                  onClick={() => toggleGroup(solarLayerIds, solarGroupOn)}
                >
                  {solarGroupOn ? 'Hide all' : 'Show all'}
                </button>
              </div>
              {layerCatalog
                .filter((m) => m.group === 'solar')
                .map((meta) => (
                  <button
                    key={meta.id}
                    className="toggle layer-row"
                    role="switch"
                    aria-checked={dataLayers[meta.id]}
                    title={meta.summary}
                    onClick={() => toggleData(meta.id)}
                  >
                    <span className="layer-name">
                      <em
                        className="swatch"
                        style={{
                          background: dataLayers[meta.id] ? meta.color : 'transparent',
                          borderColor: meta.color,
                        }}
                      />
                      <span>{meta.label}</span>
                      {counts[meta.id] && <small>{counts[meta.id]}</small>}
                    </span>
                    <i />
                  </button>
                ))}
            </div>

            <div className="layer-group">
              <div className="layer-group-head">
                <span>Deep Cosmos</span>
                <button
                  className="group-toggle"
                  onClick={() => toggleGroup(cosmosLayerIds, cosmosGroupOn)}
                >
                  {cosmosGroupOn ? 'Hide all' : 'Show all'}
                </button>
              </div>
              {layerCatalog
                .filter((m) => m.group === 'cosmos')
                .map((meta) => (
                  <button
                    key={meta.id}
                    className="toggle layer-row"
                    role="switch"
                    aria-checked={dataLayers[meta.id]}
                    title={meta.summary}
                    onClick={() => toggleData(meta.id)}
                  >
                    <span className="layer-name">
                      <em
                        className="swatch"
                        style={{
                          background: dataLayers[meta.id] ? meta.color : 'transparent',
                          borderColor: meta.color,
                        }}
                      />
                      <span>{meta.label}</span>
                      {counts[meta.id] && <small>{counts[meta.id]}</small>}
                    </span>
                    <i />
                  </button>
                ))}
            </div>

            <div className="layer-group">
              <div className="layer-group-head">
                <span>Display</span>
              </div>
              {displayKeys.map((key) => (
                <button
                  key={key}
                  className="toggle"
                  role="switch"
                  aria-checked={displayLayers[key]}
                  onClick={() => setDisplayLayers({ ...displayLayers, [key]: !displayLayers[key] })}
                >
                  {formatSwitchLabel(key, frame)}
                  <i />
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
