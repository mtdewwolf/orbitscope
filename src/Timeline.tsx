import { useRef, useState } from 'react'
import { ChevronDown, Pause, Play, Radio, SkipBack, SkipForward } from 'lucide-react'
import { clock } from './orbits'

export type Player = { time: number; speed: number; playing: boolean; live: boolean }
export const realtime = (): Player => ({ time: Date.now(), speed: 1, playing: true, live: true })

type Props = {
  solar: boolean
  player: Player
  update: (p: Player) => void
  speeds: boolean
  toggle: () => void
}
export function Timeline({ solar, player, update, speeds, toggle }: Props) {
  const { time, speed, playing, live } = player
  const drag = useRef<{ x: number; time: number; dist: number } | null>(null)
  const [grab, setGrab] = useState(false)
  const step = solar ? 7 * 86400000 : 15 * 60000
  const jump = solar ? 7 * 86400000 : 60000
  const increments = solar ? [1, 3600, 21600, 86400, 604800, 2592000] : [1, 5, 10, 30, 60, 300, 900]
  const rate = (n: number) =>
    solar && n >= 3600 ? (n >= 86400 ? n / 86400 + 'd/s' : n / 3600 + 'h/s') : n + '×'
  const date = (t: number) => (solar ? new Date(t).toISOString().slice(5, 10) : clock(t).slice(0, 5))
  const center = Math.round(time / step)
  function seek(time: number) {
    update({ ...player, time, live: false, playing: false })
  }
  const skip = (amount: number) =>
    update({ ...player, time: time + amount * (solar ? 86400000 : 60000), live: false })
  return (
    <footer className="panel timeline">
      <div className="transport">
        <button
          title={solar ? 'Back 7 days' : 'Back 10 minutes'}
          aria-label={solar ? 'Back 7 days' : 'Back 10 minutes'}
          onClick={() => skip(solar ? -7 : -10)}
        >
          <SkipBack size={18} fill="currentColor" />
        </button>
        <button
          className="play"
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
          onClick={() => update({ ...player, playing: !playing, live: false })}
        >
          {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>
        <button
          title={solar ? 'Forward 7 days' : 'Forward 10 minutes'}
          aria-label={solar ? 'Forward 7 days' : 'Forward 10 minutes'}
          onClick={() => skip(solar ? 7 : 10)}
        >
          <SkipForward size={18} fill="currentColor" />
        </button>
      </div>
      <div className="speed pop" data-pop>
        <button className="speed-button" aria-label="Playback speed" onClick={toggle}>
          {rate(speed)} <ChevronDown size={14} />
        </button>
        {speeds && (
          <div className="panel menu speed-menu">
            {increments.map((n) => (
              <button
                className={speed === n ? 'chosen' : ''}
                key={n}
                onClick={() => {
                  update({ ...player, speed: n, playing: true, live: live && n === 1 })
                  toggle()
                }}
              >
                {rate(n)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        className="ruler"
        role="slider"
        tabIndex={0}
        aria-label="Orbit timeline in UTC"
        aria-valuetext={new Date(time).toUTCString()}
        aria-valuenow={time}
        aria-valuemin={time - step * 4}
        aria-valuemax={time + step * 4}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') seek(time - jump)
          if (e.key === 'ArrowRight') seek(time + jump)
        }}
        onPointerDown={(e) => {
          const dist = Number.parseFloat(getComputedStyle(e.currentTarget).getPropertyValue('--tick'))
          drag.current = { x: e.clientX, time, dist }
          setGrab(true)
          e.currentTarget.setPointerCapture(e.pointerId)
          seek(time)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (d) seek(d.time + ((d.x - e.clientX) / d.dist) * step)
        }}
        onLostPointerCapture={() => {
          drag.current = null
          setGrab(false)
        }}
        onPointerUp={(e) => {
          const d = drag.current
          if (d && Math.abs(e.clientX - d.x) < 4) {
            const box = e.currentTarget.getBoundingClientRect()
            seek(d.time + ((e.clientX - box.left - box.width / 2) / d.dist) * step)
          }
        }}
        style={{ cursor: grab ? 'grabbing' : 'grab' }}
      >
        {Array.from({ length: 31 }, (_, index) => {
          const epoch = (center + index - 15) * step
          return (
            <div
              key={epoch}
              className="interval"
              style={{ left: 'calc(50% + var(--tick) * ' + (epoch - time) / step + ')' }}
            >
              <span>{date(epoch)}</span>
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i} />
              ))}
            </div>
          )
        })}
        <div className="needle" />
      </div>
      <button
        title="Return to current time"
        className={'now ' + (live ? 'active' : '')}
        onClick={() => update(realtime())}
      >
        <Radio size={17} />
        Now
      </button>
    </footer>
  )
}
