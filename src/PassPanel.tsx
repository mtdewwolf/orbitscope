import { useMemo, useState } from 'react'
import { Compass, Crosshair, Eye, LocateFixed, MapPin, Play } from 'lucide-react'
import {
  compassDirection,
  presetLocations,
  type ObserverLocation,
  type SatellitePass,
} from './passes'

function formatPassTime(ms: number) {
  return new Date(ms).toISOString().slice(11, 16) + ' UTC'
}

function formatPassDate(ms: number) {
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function formatCountdown(ms: number, now: number) {
  const diff = Math.round((ms - now) / 1000)
  if (diff <= 0) return 'In progress'
  const h = Math.floor(diff / 3600)
  const m = Math.floor((diff % 3600) / 60)
  if (h > 0) return `in ${h}h ${m}m`
  return `in ${m}m`
}

function SkyPlot({ pass, time }: { pass: SatellitePass; time: number }) {
  const size = 152
  const cx = size / 2
  const cy = size / 2
  const radius = 58

  const projectSky = (azDeg: number, elDeg: number) => {
    const r = radius * (1 - Math.max(0, Math.min(90, elDeg)) / 90)
    const rad = (azDeg * Math.PI) / 180
    return {
      x: cx + r * Math.sin(rad),
      y: cy - r * Math.cos(rad),
    }
  }

  const pathD = pass.samples
    .map((s, i) => {
      const p = projectSky(s.azimuthDeg, s.elevationDeg)
      return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`
    })
    .join(' ')

  const startPt = projectSky(pass.riseAzimuthDeg, 0)
  const peakPt = projectSky(pass.peakAzimuthDeg, pass.maxElevationDeg)
  const endPt = projectSky(pass.setAzimuthDeg, 0)

  // Interpolate live dot if simulation time is within pass
  let livePt: { x: number; y: number } | null = null
  if (time >= pass.startTime && time <= pass.endTime && pass.samples.length >= 2) {
    const frac = (time - pass.startTime) / Math.max(1, pass.endTime - pass.startTime)
    const idx = Math.min(
      pass.samples.length - 1,
      Math.max(0, Math.round(frac * (pass.samples.length - 1))),
    )
    const s = pass.samples[idx]
    livePt = projectSky(s.azimuthDeg, s.elevationDeg)
  }

  return (
    <div className="sky-plot-card">
      <svg
        className="sky-plot"
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        role="img"
        aria-label={`Sky track for ${pass.name}, peak ${pass.maxElevationDeg} degrees`}
      >
        <circle cx={cx} cy={cy} r={radius} className="sky-ring outer" />
        <circle cx={cx} cy={cy} r={(radius * 2) / 3} className="sky-ring" />
        <circle cx={cx} cy={cy} r={radius / 3} className="sky-ring" />
        <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} className="sky-axis" />
        <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} className="sky-axis" />
        <text x={cx} y={cy - radius - 5} textAnchor="middle" className="sky-dir">
          N
        </text>
        <text x={cx + radius + 8} y={cy + 3.5} textAnchor="middle" className="sky-dir">
          E
        </text>
        <text x={cx} y={cy + radius + 12} textAnchor="middle" className="sky-dir">
          S
        </text>
        <text x={cx - radius - 8} y={cy + 3.5} textAnchor="middle" className="sky-dir">
          W
        </text>
        <path d={pathD} fill="none" stroke={pass.color} strokeWidth={2.2} strokeLinecap="round" />
        <circle cx={startPt.x} cy={startPt.y} r={3} fill="#55e7b0" />
        <circle cx={endPt.x} cy={endPt.y} r={3} fill="#ff7597" />
        <circle cx={peakPt.x} cy={peakPt.y} r={4} fill={pass.color} stroke="#070c17" strokeWidth={1.5} />
        {livePt && (
          <circle
            cx={livePt.x}
            cy={livePt.y}
            r={5}
            fill="#ffffff"
            stroke={pass.color}
            strokeWidth={2}
          />
        )}
      </svg>
      <div className="sky-plot-info">
        <strong>{pass.name}</strong>
        <span className={`pass-vis ${pass.visibility}`}>
          {pass.visibility === 'visible'
            ? 'Visible pass'
            : pass.visibility === 'daylight'
              ? 'Daylight pass'
              : 'In shadow'}
        </span>
        <div className="sky-stats">
          <span>Max El: <b>{pass.maxElevationDeg.toFixed(0)}°</b></span>
          <span>
            Arc: <b>{compassDirection(pass.riseAzimuthDeg)} → {compassDirection(pass.setAzimuthDeg)}</b>
          </span>
          <span>Duration: <b>{Math.round(pass.durationSec / 60)}m {pass.durationSec % 60}s</b></span>
          <span>Range: <b>{pass.minRangeKm.toLocaleString('en-US')} km</b></span>
        </div>
      </div>
    </div>
  )
}

export function PassPanel({
  observer,
  setObserver,
  passes,
  time,
  selectedSatId,
  onWatchPass,
  onFocusObserver,
}: {
  observer: ObserverLocation
  setObserver: (loc: ObserverLocation) => void
  passes: SatellitePass[]
  time: number
  selectedSatId?: number
  onWatchPass: (pass: SatellitePass) => void
  onFocusObserver: () => void
}) {
  const [filter, setFilter] = useState<'all' | 'visible' | 'selected'>('all')
  const [locating, setLocating] = useState(false)
  const [geoError, setGeoError] = useState('')
  const [customOpen, setCustomOpen] = useState(false)
  const [latInput, setLatInput] = useState(String(observer.lat))
  const [lonInput, setLonInput] = useState(String(observer.lon))
  const [activeKey, setActiveKey] = useState('')

  const filtered = useMemo(() => {
    if (filter === 'visible') return passes.filter((p) => p.visibility === 'visible')
    if (filter === 'selected' && selectedSatId) return passes.filter((p) => p.id === selectedSatId)
    return passes
  }, [passes, filter, selectedSatId])

  const activePass =
    filtered.find((p) => `${p.id}-${p.startTime}` === activeKey) ?? filtered[0] ?? null

  function requestGps() {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is unavailable in this browser.')
      return
    }
    setLocating(true)
    setGeoError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 10000) / 10000
        const lon = Math.round(pos.coords.longitude * 10000) / 10000
        setObserver({ lat, lon, heightKm: (pos.coords.altitude ?? 10) / 1000, label: 'My Location (GPS)' })
        setLatInput(String(lat))
        setLonInput(String(lon))
        setLocating(false)
      },
      () => {
        setGeoError('Location permission denied — pick a city or enter lat/lon.')
        setLocating(false)
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }

  return (
    <div className="pass-panel">
      <div className="observer-bar">
        <div className="observer-loc">
          <MapPin size={14} />
          <select
            aria-label="Observer location"
            value={
              presetLocations.some((p) => p.label === observer.label) ? observer.label : '__custom__'
            }
            onChange={(e) => {
              const found = presetLocations.find((p) => p.label === e.target.value)
              if (found) {
                setObserver(found)
                setLatInput(String(found.lat))
                setLonInput(String(found.lon))
                setCustomOpen(false)
              } else {
                setCustomOpen(true)
              }
            }}
          >
            {presetLocations.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label}
              </option>
            ))}
            {!presetLocations.some((p) => p.label === observer.label) && (
              <option value="__custom__">{observer.label}</option>
            )}
            <option value="__edit__">Custom lat / lon…</option>
          </select>
        </div>
        <div className="observer-actions">
          <button
            type="button"
            className="pass-mini-btn"
            onClick={requestGps}
            disabled={locating}
            title="Use device GPS"
          >
            <LocateFixed size={13} />
            {locating ? '…' : 'GPS'}
          </button>
          <button
            type="button"
            className="pass-mini-btn"
            onClick={onFocusObserver}
            title="Focus globe on observer"
          >
            <Crosshair size={13} />
          </button>
        </div>
      </div>

      {customOpen && (
        <form
          className="observer-custom"
          onSubmit={(e) => {
            e.preventDefault()
            const lat = Math.max(-89, Math.min(89, Number(latInput)))
            const lon = Math.max(-180, Math.min(180, Number(lonInput)))
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
              setObserver({
                lat: Math.round(lat * 1000) / 1000,
                lon: Math.round(lon * 1000) / 1000,
                label: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
              })
              setCustomOpen(false)
            }
          }}
        >
          <input
            type="number"
            step="0.01"
            min="-89"
            max="89"
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            placeholder="Lat"
            aria-label="Observer latitude"
          />
          <input
            type="number"
            step="0.01"
            min="-180"
            max="180"
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            placeholder="Lon"
            aria-label="Observer longitude"
          />
          <button type="submit">Set</button>
        </form>
      )}
      {geoError && <p className="pass-note">{geoError}</p>}

      <div className="pass-filters">
        <button
          type="button"
          className={filter === 'all' ? 'chosen' : ''}
          onClick={() => setFilter('all')}
        >
          All ({passes.length})
        </button>
        <button
          type="button"
          className={filter === 'visible' ? 'chosen' : ''}
          onClick={() => setFilter('visible')}
        >
          <Eye size={12} /> Visible ({passes.filter((p) => p.visibility === 'visible').length})
        </button>
        {selectedSatId && (
          <button
            type="button"
            className={filter === 'selected' ? 'chosen' : ''}
            onClick={() => setFilter('selected')}
          >
            Selected
          </button>
        )}
      </div>

      {activePass && <SkyPlot pass={activePass} time={time} />}

      <div className="tracks pass-list">
        {filtered.slice(0, 24).map((pass) => {
          const key = `${pass.id}-${pass.startTime}`
          const selected = activePass && `${activePass.id}-${activePass.startTime}` === key
          return (
            <div key={key} className={`pass-row ${selected ? 'selected' : ''}`}>
              <button
                type="button"
                className="pass-choose"
                onClick={() => setActiveKey(key)}
              >
                <div className="pass-row-top">
                  <strong style={{ color: pass.color }}>{pass.name}</strong>
                  <span className={`pass-vis ${pass.visibility}`}>{pass.visibility}</span>
                </div>
                <div className="pass-row-meta">
                  <span>
                    {formatPassDate(pass.startTime)} · {formatPassTime(pass.startTime)}
                  </span>
                  <span>
                    <Compass size={11} /> {pass.maxElevationDeg.toFixed(0)}°
                  </span>
                  <span>{formatCountdown(pass.startTime, time)}</span>
                </div>
              </button>
              <button
                type="button"
                className="pass-watch"
                title="Jump timeline to pass and watch in 3D"
                aria-label={`Watch ${pass.name} pass in 3D`}
                onClick={() => {
                  setActiveKey(key)
                  onWatchPass(pass)
                }}
              >
                <Play size={13} />
              </button>
            </div>
          )
        })}
        {!filtered.length && (
          <div className="empty-note">
            No {filter === 'visible' ? 'visible ' : ''}passes above 10° in the next 24 hours for
            this location.
          </div>
        )}
      </div>
    </div>
  )
}
