import { useReports } from '../universe/reports'
import { visitAt } from '../observatory/schedule'
import { useEffect, useState } from 'react'
import { Clock3, MoveHorizontal, Radio, Sun } from 'lucide-react'
import { readCompressed } from '../compressed'
import { haloDays, webbState, type WebbTrack } from './webb'
import { au } from './dynamics'

export function useWebbTrack(enabled: boolean) {
  const [track, setTrack] = useState<WebbTrack | null>()
  useEffect(() => {
    if (!enabled || track) return
    setTrack(undefined)
    let active = true
    readCompressed('/solar/webb.gz')
      .then(JSON.parse)
      .then((data) => {
        if (active) setTrack(data)
      })
      .catch(() => {
        if (active) setTrack(null)
      })
    return () => {
      active = false
    }
  }, [enabled, track !== undefined && track !== null])
  return track
}
type Props = { track?: WebbTrack | null; time: number; imperial: boolean; details?: boolean }
export function WebbPanel({ track, time, imperial, details }: Props) {
  const plan = useReports('targets', true)
  const visit = visitAt(plan.rows, time)
  const schedule = (
    <p className="webb-visit">
      {plan.fallback.length ? 'Saved schedule' : 'Schedule'} ·{' '}
      {visit ? visit.name + ' · ' + visit.info : 'No visit listed at this time'}
    </p>
  )
  const state = track && webbState(track, time)
  if (!state)
    return (
      <p role="status">
        {track === undefined
          ? 'Loading Webb’s trajectory…'
          : track === null
            ? 'Webb’s trajectory is unavailable. Reopen Webb to retry.'
            : 'Outside Webb’s trajectory. Select a time between Dec 25, 2021 at 14:00 UTC and Dec 6, 2031 at 14:00 UTC.'}
      </p>
    )
  const unit = imperial ? 'mi' : 'km'
  const range = state.range * (imperial ? 0.621371 : 1)
  const solar = (state.sunKm / au).toFixed(4)
  const compact = range.toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 4 })
  if (details)
    return (
      <>
        {schedule}
        <dl>
          {Object.entries({
            'Object type': 'Infrared space telescope',
            Trajectory: state.predicted ? 'JPL prediction' : 'JPL reconstruction',
            Orbit: 'Sun–Earth L2 halo',
            'From Earth': Math.round(range).toLocaleString('en-US') + ' ' + unit,
            'From Sun': solar + ' AU',
            'One-way light time': state.delay.toFixed(3) + ' s',
            'Halo period': 'About ' + haloDays + ' days',
            'Solar period': 'About 365 days',
            'Primary mirror': '18 gold-coated segments',
            'International ID': '2021-130A',
            'NORAD ID': '50463',
            'JPL Horizons ID': '−170',
          }).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p>
          The view rotates with the Sun–Earth line. The trail shows up to the previous 168 days. Earth
          and Webb are enlarged, and the L2 marker is approximate.
        </p>
        <p>
          Positions interpolate saved JPL Horizons vectors. Tracking data runs through Dec 6, 2026. Later
          dates use predictions that can change after course corrections.
        </p>
        <a
          className="secondary"
          target="_blank"
          rel="noreferrer"
          href="https://science.nasa.gov/mission/webb/webbs-first-images/"
        >
          Explore Webb’s first images
        </a>
      </>
    )
  return (
    <>
      {schedule}
      <div className="metrics">
        <div className="metric">
          <div>
            <MoveHorizontal />
            From Earth
          </div>
          <strong>{compact}</strong> <small>{unit}</small>
        </div>
        <div className="metric">
          <div>
            <Radio />
            Light time
          </div>
          <strong>{state.delay.toFixed(2)}</strong> <small>s</small>
        </div>
        <div className="metric">
          <div>
            <Sun />
            From Sun
          </div>
          <strong>{solar}</strong> <small>AU</small>
        </div>
        <div className="metric">
          <div>
            <Clock3 />
            Halo period
          </div>
          <strong>~{haloDays}</strong> <small>days</small>
        </div>
      </div>
    </>
  )
}
