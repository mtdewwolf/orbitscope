import { useState, useEffect } from 'react'
import { sample, telemetryTrack, type Flight } from './flight'
import type { Launch } from '../launches/data'
export function FlightPanel({
  mission,
  flight,
  time,
  seek,
  load,
  connection,
  now,
}: {
  connection: { active: boolean; failed: boolean; change: (url: string) => void }
  now: number
  mission: Launch
  flight?: Flight
  time: number
  seek: (seconds: number, play: boolean) => void
  load: (f: Flight | undefined) => void
}) {
  const seconds = (time - mission.net) / 1000
  const [issue, warn] = useState('')
  const [editing, edit] = useState(false)
  const [following, follow] = useState(false)
  const latest = flight?.received ? flight.points.at(-1) : undefined
  const { active, failed, change } = connection
  useEffect(() => {
    if (following && latest) seek(latest.seconds, false)
    if (!latest) follow(false)
  }, [following, latest?.seconds, mission.net])
  const feed = (
    <>
      {active ? (
        <button
          onClick={() => {
            change('')
            warn('')
          }}
        >
          Disconnect
        </button>
      ) : (
        <button aria-expanded={editing} onClick={() => edit(!editing)}>
          {editing ? 'Cancel' : 'Connect feed'}
        </button>
      )}
    </>
  )
  const form = editing && (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        try {
          change(String(new FormData(e.currentTarget).get('url')))
          warn('')
          edit(false)
        } catch {
          warn('Enter a public HTTPS URL without credentials or fragments.')
        }
      }}
    >
      <div>
        <input
          name="url"
          type="url"
          aria-label="Telemetry feed URL"
          required
          placeholder="https://…/{id}.json"
        />
        <button>Connect</button>
      </div>
      <small>
        Public JSON for this launch only · checks every 5 s. Use {'{id}'} for the launch ID. No
        secrets.
      </small>
    </form>
  )
  if (!flight)
    return (
      <section className="flight-tools panel">
        <div>
          <strong>Launch position unavailable</strong>
          {feed}
        </div>
        {form}
        <small role="status">
          {issue ||
            (failed
              ? 'Telemetry unavailable'
              : active
                ? 'Waiting for telemetry'
                : 'Launch site pending')}
        </small>
      </section>
    )
  const pos = sample(flight.points, seconds)
  const booster = sample(flight.booster, seconds)
  const received = flight.received ? new Date(flight.received).toISOString().slice(11, 19) : ''
  const start = flight.points[0].seconds,
    end = Math.max(flight.points.at(-1)!.seconds, flight.booster.at(-1)?.seconds ?? 0)
  return (
    <section className="flight-tools panel">
      <div>
        <strong>
          {flight.model ? 'Illustrative ascent' : received ? 'Telemetry' : 'Imported flight'}
        </strong>
        <span>
          {pos
            ? pos.stage + ' · ' + pos.km.toFixed(1) + ' km'
            : 'T+' + Math.round(start) + '–' + Math.round(end) + ' s'}
        </span>
      </div>
      {booster && (
        <small>
          {booster.stage} · {booster.km.toFixed(1)} km
        </small>
      )}
      {pos && (
        <small>
          {following ? 'Latest sample' : flight.model ? 'Simulation' : 'Playback'} · T
          {seconds < 0 ? '−' : '+'}
          {Math.abs(seconds).toFixed(1)} s
        </small>
      )}
      <input
        aria-label="Flight elapsed seconds"
        type="range"
        value={Math.min(end, Math.max(start, seconds))}
        min={start}
        max={end}
        onChange={(e) => {
          follow(false)
          seek(+e.target.value, false)
        }}
      />
      <div>
        <button
          onClick={() => {
            follow(false)
            seek(start, true)
          }}
        >
          Replay ×10
        </button>
        <label>
          Load track
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Load track JSON"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              try {
                const f = telemetryTrack(JSON.parse(await file.text()), mission.id)
                follow(false)
                edit(false)
                load(f)
                seek(f.points[0].seconds, false)
                warn('')
              } catch (err) {
                warn(String(err))
              }
            }}
          />
        </label>
        {!flight.model && !received ? <button onClick={() => load(undefined)}>Reset</button> : feed}
      </div>
      {form}
      {latest && (
        <div>
          <button aria-pressed={following} onClick={() => follow(!following)}>
            {following ? 'Stop following' : 'Follow latest'}
          </button>
          <small>
            {Math.abs((now - mission.net) / 1000 - latest.seconds) > 30
              ? 'Outside live window'
              : 'Within 30 s of T0 clock'}
          </small>
        </div>
      )}
      <small role="status">
        {issue ||
          (failed && active ? 'Feed error · ' : active && !received ? 'Connecting · ' : '') +
            (received
              ? 'Received ' + received + ' UTC · through T+' + Math.round(latest!.seconds) + ' s'
              : flight.model
                ? 'Generic profile · scheduled T0 · no live telemetry'
                : 'Sample times relative to scheduled T0')}
      </small>
    </section>
  )
}
