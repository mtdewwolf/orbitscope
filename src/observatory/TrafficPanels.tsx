import { useMemo, useState } from 'react'
import { collisionProbability, type Encounter } from './conjunction'
import { groundTrack, type Reentry } from './reentry'
import { iso, pretty } from './catalog'
import type { Entry } from '../orbits'

const percent = (p: number) => (p === 0 ? '0%' : (100 * p).toPrecision(4) + '%')
export function EncounterPanel({ data: e }: { data: Encounter }) {
  const [input, change] = useState(String(e.radius ?? ''))
  const r = Number(input)
  const result = useMemo(() => {
    if (!Number.isFinite(r) || r <= 0) return 'Enter a positive radius'
    try {
      const p = collisionProbability(e, r)
      return p < 1e-20 ? '< 10⁻²⁰' : percent(p)
    } catch {
      return 'Outside numerical range'
    }
  }, [r, e])
  const radius = r > 0 && Number.isFinite(r) ? r : 0
  const scale = Math.min(
    175 / Math.max(radius, Math.abs(e.y) + 2 * e.sigmaY),
    87 / Math.max(radius, Math.abs(e.x) + 2 * e.sigmaX),
  )
  return (
    <div className="obs-model">
      <label>
        Combined hard-body radius (m){' '}
        <input
          type="number"
          min="0"
          step="any"
          placeholder="Required"
          value={input}
          onChange={(ev) => change(ev.target.value)}
        />
      </label>
      <div className="obs-risk-values">
        <span>
          2D estimate <strong aria-live="polite">{result}</strong>
        </span>
        <span>
          Source probability{' '}
          <strong>{e.reported != null ? percent(e.reported) : 'Unreported'}</strong>
        </span>
      </div>
      <svg
        viewBox="-190 -100 380 200"
        role="img"
        aria-label="Encounter plane with one and two standard deviation ellipses and collision disk"
      >
        <path d="M-190 0H190 M0 -100V100" stroke="#49647a" strokeDasharray="3 5" />
        <g transform={`translate(${e.y * scale} ${-e.x * scale})`}>
          {[2, 1].map((n) => (
            <ellipse
              key={n}
              rx={n * e.sigmaY * scale}
              ry={n * e.sigmaX * scale}
              fill="#52dcef18"
              stroke="#52dcef"
              strokeOpacity={1 / n}
            />
          ))}
          <circle r="2.8" fill="#52dcef" />
        </g>
        <circle r={radius * scale} fill="#ffa95038" stroke="#ffa950" />
        <circle r="2" fill="#ffa950" />
      </svg>
      <small>
        <b className="obs-blue">1σ / 2σ ellipses</b> · {pretty(e.sigmaY)} × {pretty(e.sigmaX)} m at 1σ
        · <b className="obs-orange">Collision disk</b>
      </small>
      <p>
        Assumes a short, straight-line encounter and independent Gaussian position errors. Slow
        encounters and correlated errors can invalidate the estimate. For exploration only.
      </p>
    </div>
  )
}

const time = (ms: number) => iso(ms).slice(0, 19).replace('T', ' ') + ' UTC'
export function ReentryPanel({
  data,
  entry,
  center,
  open,
}: {
  data: Reentry
  entry?: Entry
  center: number
  open: (t: number) => void
}) {
  const [span, setSpan] = useState(15)
  const [offset, setOffset] = useState(0)
  const minutes = data.windowMinutes ?? span
  const samples = useMemo(() => groundTrack(entry, center, minutes), [entry, center, minutes])
  const mid = (samples.length - 1) / 2
  const selected = samples[mid + offset]
  const location = data.location
  const track = useMemo(() => {
    const paths = ['', '']
    let count = 0
    for (let i = 0; i < samples.length; i++) {
      const { point: p } = samples[i]
      if (!p) continue
      count++
      const prev = samples[i - 1]?.point
      const part = i <= mid ? 0 : 1
      const xy = (lon: number, lat: number) =>
        (360 + 2 * lon).toFixed(2) + ' ' + (180 - 2 * lat).toFixed(2)
      const join = prev && Math.abs(prev.lon - p.lon) < 180
      if (join && i === mid + 1) paths[1] = 'M' + xy(prev.lon, prev.lat)
      paths[part] += (join ? 'L' : 'M') + xy(p.lon, p.lat)
    }
    return { count, paths }
  }, [samples, mid])
  return (
    <div className="obs-model">
      {data.windowMinutes == null ? (
        <label>
          Explore a time range
          <select
            value={span}
            onChange={(e) => {
              setSpan(+e.target.value)
              setOffset(0)
            }}
          >
            {[5, 15, 30, 60, 120, 360].map((m) => (
              <option key={m} value={m}>
                ±{m} min
              </option>
            ))}
          </select>
        </label>
      ) : (
        <strong>Reported window · ±{minutes} min</strong>
      )}
      <p>
        {time(center - minutes * 60000)} → {time(center + minutes * 60000)}
      </p>
      {(track.count > 0 || location) && (
        <svg
          className="obs-world"
          viewBox="0 0 720 360"
          role="img"
          aria-label="Reentry ground track and selected position"
        >
          <rect width="720" height="360" fill="#020c2044" />
          {track.paths.map((d, i) => (
            <path key={i} d={d} stroke={i ? '#ffb65e' : '#58f1ff'} strokeWidth="3" fill="none" />
          ))}
          {location && (
            <circle
              cx={360 + location.lon * 2}
              cy={180 - location.lat * 2}
              r="9"
              fill="#e54b82"
              stroke="white"
              strokeWidth="2"
            />
          )}
          {selected?.point && (
            <circle
              cx={360 + selected.point.lon * 2}
              cy={180 - selected.point.lat * 2}
              r="7"
              fill="white"
              stroke="#08243c"
              strokeWidth="3"
            />
          )}
        </svg>
      )}
      {location && (
        <p>
          Report marker (pink) · {location.lat.toFixed(2)}° lat, {location.lon.toFixed(2)}° lon
        </p>
      )}
      {track.count > 0 && selected ? (
        <>
          <small>
            <b className="obs-blue">Before</b> / <b className="obs-orange">after</b> central time ·
            SGP4 · {track.count} of {samples.length} points available
          </small>
          {mid > 0 && (
            <input
              aria-label="Ground track time"
              type="range"
              min={-mid}
              max={mid}
              value={offset}
              onChange={(e) => setOffset(+e.target.value)}
            />
          )}
          <p>
            {time(selected.at)} ·{' '}
            {selected.point
              ? `${selected.point.lat.toFixed(2)}° lat, ${selected.point.lon.toFixed(2)}° lon`
              : 'Position unavailable'}
          </p>
          <button disabled={!selected.point} onClick={() => open(selected.at)}>
            View position in 3D
          </button>
        </>
      ) : (
        <p>
          Ground track unavailable. A matching orbit within 14 days of this event and valid propagated
          positions are required.
        </p>
      )}
      <p>
        {data.windowMinutes == null
          ? 'The range is an adjustable scenario. '
          : 'WINDOW is interpreted as minutes either side of the prediction. '}
        Points show possible sub-satellite locations only. No impact area or confidence level is
        implied.
      </p>
    </div>
  )
}
