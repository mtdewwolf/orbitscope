import { Clock3, Gauge, MoveHorizontal, Radio, Sparkles, Compass } from 'lucide-react'
import { deepSpaceState, formatLightTime, type DeepSpaceMission } from './deepspace'
import { au, type Point3 } from './dynamics'
import { formatDiameter, neaDangerTier, parseCadDate, type NeaApproach, type NeaCatalog } from './nea'

function fmtNum(v: number) {
  return v >= 1000
    ? v.toLocaleString('en-US', { maximumFractionDigits: 0 })
    : v >= 10
      ? v.toLocaleString('en-US', { maximumFractionDigits: 1 })
      : v.toLocaleString('en-US', { maximumFractionDigits: 3 })
}

export function DeepSpacePanel({
  mission,
  time,
  earthHelio,
  imperial,
  details,
}: {
  mission: DeepSpaceMission | null
  time: number
  earthHelio: Point3
  imperial: boolean
  details?: boolean
}) {
  if (!mission) return <p>Loading JPL Horizons deep-space ephemeris…</p>
  const st = deepSpaceState(mission, time, earthHelio)
  if (!st) return <p>Trajectory unavailable at this date.</p>
  const speedScale = imperial ? 0.621371 : 1
  const speedUnit = imperial ? 'mi/s' : 'km/s'
  const earthKm = st.earthAu * au * (imperial ? 0.621371 : 1)
  const earthLabel =
    st.earthAu >= 0.5
      ? `${fmtNum(st.earthAu)} AU`
      : `${(earthKm / 1e6).toFixed(2)}M ${imperial ? 'mi' : 'km'}`

  if (details) {
    return (
      <>
        <dl>
          <div>
            <dt>Agency</dt>
            <dd>{mission.agency}</dd>
          </div>
          <div>
            <dt>Launched</dt>
            <dd>{mission.launched}</dd>
          </div>
          <div>
            <dt>Destination</dt>
            <dd>{mission.target}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{mission.status}</dd>
          </div>
          <div>
            <dt>From Sun</dt>
            <dd>{fmtNum(st.sunAu)} AU</dd>
          </div>
          <div>
            <dt>From Earth</dt>
            <dd>{earthLabel}</dd>
          </div>
          <div>
            <dt>One-way light time</dt>
            <dd>{formatLightTime(st.lightTimeSec)}</dd>
          </div>
          <div>
            <dt>Heliocentric speed</dt>
            <dd>
              {fmtNum(st.speedKms * speedScale)} {speedUnit}
            </dd>
          </div>
          <div>
            <dt>Data source</dt>
            <dd>JPL Horizons Ecliptic J2000</dd>
          </div>
        </dl>
        {!st.inRange && (
          <p className="warning">
            Selected date is outside the bundled Horizons ephemeris window; displaying nearest endpoint.
          </p>
        )}
      </>
    )
  }

  if (!st.inRange)
    return (
      <p>Outside this mission’s saved path. Select the mission again to replay from its first sample.</p>
    )
  return (
    <div className="metrics">
      <div className="metric">
        <div>
          <MoveHorizontal />
          From Sun
        </div>
        <strong>{fmtNum(st.sunAu)}</strong> <small>AU</small>
      </div>
      <div className="metric">
        <div>
          <Radio />
          Light time
        </div>
        <strong>{formatLightTime(st.lightTimeSec)}</strong> <small />
      </div>
      <div className="metric">
        <div>
          <Gauge />
          Speed
        </div>
        <strong>{fmtNum(st.speedKms * speedScale)}</strong> <small>{speedUnit}</small>
      </div>
      <div className="metric">
        <div>
          <Compass />
          Target
        </div>
        <strong className="metric-text">{mission.target.split(' ')[0]}</strong> <small />
      </div>
    </div>
  )
}

export function NeaRadarPanel({
  catalog,
  failed,
  time,
  onSelectApproach,
}: {
  catalog: NeaCatalog | null
  failed: boolean
  time: number
  onSelectApproach: (item: NeaApproach) => void
}) {
  if (failed) {
    return <div className="empty-note">Could not load JPL Close-Approach radar data.</div>
  }
  if (!catalog) {
    return <div className="empty-note">Loading JPL Close-Approach radar…</div>
  }

  // Sort upcoming approaches from simulation clock first, then recent past approaches
  const annotated = catalog.items.map((item) => ({
    item,
    ts: parseCadDate(item.cd),
  }))
  const upcoming = annotated.filter((a) => a.ts >= time - 86400000).sort((a, b) => a.ts - b.ts)
  const past = annotated.filter((a) => a.ts < time - 86400000).sort((a, b) => b.ts - a.ts)
  const list = [...upcoming, ...past].slice(0, 60)

  return (
    <div className="nea-radar">
      <div className="nea-head">
        <span>
          <Sparkles size={13} /> {upcoming.length} upcoming within 0.05 AU
        </span>
        <small>{catalog.live ? 'JPL Live' : 'JPL Snapshot'}</small>
      </div>
      <div className="tracks nea-list">
        {list.map(({ item, ts }) => {
          const tier = neaDangerTier(item)
          const isPast = ts < time - 3600000
          const dateLabel = item.cd.slice(0, 11)
          return (
            <button
              key={item.des + item.cd}
              className={`nea-row ${tier} ${isPast ? 'past' : ''}`}
              onClick={() => onSelectApproach(item)}
              title={`Inspect ${item.fullname} (${item.distLd} Lunar Distances)`}
            >
              <div className="nea-row-top">
                <strong>{item.des}</strong>
                <span className={`nea-badge ${tier}`}>{item.distLd.toFixed(2)} LD</span>
              </div>
              <div className="nea-row-meta">
                <span>
                  <Clock3 size={11} /> {dateLabel}
                </span>
                <span>{formatDiameter(item)}</span>
                <span>{item.vRel.toFixed(1)} km/s</span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
