import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Crosshair,
  Satellite,
  Radio,
  Rocket,
  MapPin,
  Minus,
  Plus,
  Search,
  X,
  Play,
} from 'lucide-react'
import { Globe, type CameraControls } from '../Globe'
import { calendar, clock } from '../orbits'
import { complete, countdown, duration, schedule, timed, youtubeId, type Launch } from './data'
import { useLaunchFeed } from './feed'

const filters = ['All', 'SpaceX', 'Starlink', 'Following'] as const
const starlink = (o: Launch) => /starlink/i.test(o.name)
function savedIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem('followLaunches') ?? '[]')
  } catch {
    return []
  }
}
function Status({ mission: o, offline }: { mission: Launch; offline: boolean }) {
  const label = o.live && !offline && !complete(o) ? 'On air' : o.status
  return (
    <span className="mission-status" title={o.statusName} data-status={label}>
      {label}
    </span>
  )
}
function LaunchSite({ mission: o, now }: { mission: Launch; now: number }) {
  const camera = useRef<CameraControls>(null)
  const label = o.pad && !/unknown|TBD/i.test(o.pad) ? o.pad : o.place.split(',')[0]
  return (
    <section className="map-zone">
      <div className="pad-view">
        <Globe
          key={[o.id, o.point?.lat, o.point?.lon].join()}
          time={now}
          selected={0}
          items={[]}
          camera={camera}
          select={() => {}}
          layers={{ clouds: true, lights: true, paths: false, labels: true, realScale: true }}
          site={{ point: o.point, label }}
        />
        <div className="pad-controls panel">
          <button aria-label="Zoom in" onClick={() => camera.current?.zoom(1.2)}>
            <Plus />
          </button>
          <button aria-label="Zoom out" onClick={() => camera.current?.zoom(1 / 1.2)}>
            <Minus />
          </button>
          <button aria-label="Recenter launch site" onClick={() => camera.current?.reset()}>
            <Crosshair />
          </button>
        </div>
      </div>
      <div className="countdown">
        <small>
          {complete(o)
            ? 'Mission status'
            : o.statusId === 6
              ? 'Elapsed since liftoff'
              : o.statusId === 5
                ? 'Countdown paused'
                : o.precision === 'HR' || o.statusId === 8
                  ? 'Estimated countdown'
                  : 'Launch countdown'}
        </small>
        <strong className={/^[T][+−]/.test(countdown(o, now)) ? 'digits' : ''}>
          {countdown(o, now)}
        </strong>
        <div>
          <MapPin size={15} />
          {o.place}
        </div>
      </div>
    </section>
  )
}
type Playback = { mission: Launch; videoId: string }
function Webcast({
  playback,
  mission,
  now,
  offline,
  close,
}: {
  playback: Playback
  mission?: Launch
  now: number
  offline: boolean
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const current = mission ?? playback.mission
  return (
    <dialog ref={dialog} className="panel webcast" aria-labelledby="stream-title" onCancel={close}>
      <div>
        <b id="stream-title">{current.name}</b>
        <button aria-label="Close webcast" onClick={close}>
          <X />
        </button>
      </div>
      <iframe
        title="Launch webcast"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        src={'https://www.youtube-nocookie.com/embed/' + playback.videoId + '?autoplay=1'}
      />
      <div className="stream-info">
        {!mission || offline ? (
          <span role="status">Mission updates unavailable</span>
        ) : (
          <>
            <strong>{countdown(current, now)}</strong>
            <Status mission={current} offline={offline} />
          </>
        )}
        <a target="_blank" rel="noreferrer" href={'https://www.youtube.com/watch?v=' + playback.videoId}>
          Open on YouTube <ArrowUpRight size={14} />
        </a>
      </div>
    </dialog>
  )
}
function Coverage({
  mission: o,
  offline,
  watch,
}: {
  mission: Launch
  offline: boolean
  watch: (videoId: string) => void
}) {
  const videoId = o.videos.map((v) => youtubeId(v.url)).find((id) => !!id)
  const page = o.website || (o.provider === 'SpaceX' ? 'https://www.spacex.com/launches/' : undefined)
  return (
    <>
      <h3>
        <Radio size={16} />
        Coverage
      </h3>
      {videoId && (
        <button className="watch" onClick={() => watch(videoId)}>
          <Play size={15} fill="currentColor" />
          {complete(o) ? 'Watch replay' : o.live && !offline ? 'Watch live' : 'Open webcast'}
        </button>
      )}
      {o.videos.map((v) => (
        <a className="feed-link" key={v.url} href={v.url} target="_blank" rel="noreferrer">
          {v.source} {complete(o) ? 'replay' : 'broadcast'} <ArrowUpRight size={14} />
        </a>
      ))}
      {!o.videos.length && <p>No webcast listed. Coverage links appear as they become available.</p>}
      {page && (
        <a className="feed-link" href={page} target="_blank" rel="noreferrer">
          {o.provider} launch page <ArrowUpRight size={14} />
        </a>
      )}
    </>
  )
}
function MissionInfo({
  mission: o,
  now,
  offline,
  follow,
  watch,
  toggle,
}: {
  mission: Launch
  now: number
  offline: boolean
  follow: boolean
  watch: (videoId: string) => void
  toggle: () => void
}) {
  const offset = (now - o.net) / 1000
  const next = o.events.find((e) => e.seconds > offset)
  const showNext = !offline && (o.statusId === 6 || (o.statusId === 1 && offset < 0)) && timed(o)
  return (
    <section className="panel mission-info">
      <div className="vehicle">
        <Rocket size={16} />
        {o.provider} <Status mission={o} offline={offline} />
      </div>
      <h2>{o.name}</h2>
      <p>
        {o.rocket} · {o.orbit || o.missionType || 'Orbit pending'}
      </p>
      <button className="follow" aria-pressed={follow} onClick={toggle}>
        <Bookmark size={16} fill={follow ? 'currentColor' : 'none'} />
        {follow ? 'Following mission' : 'Follow mission'}
      </button>
      <dl>
        <div>
          <dt>{complete(o) || o.statusId === 6 ? 'Liftoff' : 'Target time'}</dt>
          <dd>{schedule(o)}</dd>
        </div>
        {timed(o) && o.end > o.start && (
          <div>
            <dt>Window</dt>
            <dd>
              {clock(o.start).slice(0, 5)} – {clock(o.end).slice(0, 5)} UTC
            </dd>
          </div>
        )}
        <div>
          <dt>Launch site</dt>
          <dd>{o.place}</dd>
        </div>
        {o.pad && (
          <div>
            <dt>Pad</dt>
            <dd>{o.pad}</dd>
          </div>
        )}
        {!o.point && (
          <div>
            <dt>Map</dt>
            <dd>Coordinates unavailable</dd>
          </div>
        )}
      </dl>
      {starlink(o) && (
        <a className="feed-link" href="#starlink">
          <Satellite size={15} />
          View Starlink satellites <ArrowUpRight size={14} />
        </a>
      )}
      <Coverage mission={o} offline={offline} watch={watch} />
      {o.update && (
        <>
          <h3>Latest update</h3>
          <p>{o.update.text}</p>
          <small>
            {calendar(o.update.time)} · {clock(o.update.time).slice(0, 5)} UTC
          </small>
        </>
      )}
      {!!o.events.length && (
        <>
          <h3>Planned timeline</h3>
          <p>Times are relative to liftoff. Events are estimates.</p>
          <ol>
            {o.events.map((e, i) => (
              <li key={i} className={showNext && next === e ? 'next-event' : ''}>
                <time>
                  T{e.seconds < 0 ? '−' : '+'}
                  {duration(e.seconds)}
                </time>
                {e.title}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
export function LaunchBoard({ navigation }: { navigation: ReactNode }) {
  const { feed, failed } = useLaunchFeed()
  const [now, setNow] = useState(Date.now)
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [playback, setPlayback] = useState<Playback | null>(null)
  const [following, setFollowing] = useState(savedIds)
  const [list, setList] = useState(false)
  const board = useRef<HTMLElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const scheduleList = useRef<HTMLDivElement>(null)
  const offline = !!feed && (!!feed.offline || now - feed.checked > 660000)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if (e.key === '/' && e.target !== search.current) {
        e.preventDefault()
        setList(true)
        requestAnimationFrame(() => search.current?.focus())
      }
      if (e.key === 'Escape') {
        setList(false)
        search.current?.blur()
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', key)
    }
  }, [])
  const matches = (feed?.missions ?? []).filter((o) => {
    if (
      (filter === 'Following' && !following.includes(o.id)) ||
      (filter === 'SpaceX' && o.provider !== 'SpaceX') ||
      (filter === 'Starlink' && !starlink(o))
    )
      return false
    return [o.name, o.provider, o.rocket, o.pad, o.place]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim().replace('space x', 'spacex'))
  })
  const upcoming = matches
    .filter((o) => !complete(o))
    .sort(
      (a, b) => Number(b.live || b.statusId === 6) - Number(a.live || a.statusId === 6) || a.net - b.net,
    )
  const recent = matches.filter(complete).reverse()
  const active = matches.find((o) => o.id === selected) ?? upcoming[0] ?? recent[0]
  function choose(o: Launch) {
    setSelected(o.id)
    board.current?.scrollTo(0, 0)
    search.current?.blur()
    setList(false)
  }
  function reset() {
    setSelected('')
    scheduleList.current?.scrollTo(0, 0)
  }
  function group(title: string, items: Launch[]) {
    return (
      items.length > 0 && (
        <>
          <h4>
            {title} · {items.length}
          </h4>
          {items.map((o) => (
            <button
              className="launch-row"
              aria-pressed={o.id === active?.id}
              key={o.id}
              onClick={() => choose(o)}
            >
              <span>
                {schedule(o)}
                {following.includes(o.id) && <Bookmark size={12} fill="currentColor" />}
                <Status mission={o} offline={offline} />
              </span>
              <b>{o.name}</b>
              <small>
                {o.provider} · {o.rocket}
              </small>
            </button>
          ))}
        </>
      )
    )
  }
  return (
    <>
      <header className="launch-header">
        {navigation}
        <div className="utilities">
          <span className="clock">
            <span>
              {clock(now)} <em>UTC</em>
            </span>
            <small>{calendar(now)}</small>
          </span>
        </div>
      </header>
      <main ref={board} className={'launch-board ' + (list ? 'show-schedule' : '')}>
        <button className="panel show-launches" onClick={() => setList(!list)}>
          {list ? <X size={16} /> : <CalendarDays size={16} />} {list ? 'Close schedule' : 'Schedule'}
        </button>
        <section className="panel schedule">
          <h2>Launch schedule</h2>
          <label className="launch-search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search launches"
              placeholder="Search missions, rockets, sites"
              ref={search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                reset()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && active) choose(active)
              }}
            />
          </label>
          <div className="categories">
            {filters.map((f) => (
              <button
                key={f}
                aria-pressed={f === filter}
                onClick={() => {
                  setFilter(f)
                  reset()
                }}
              >
                {f}
              </button>
            ))}
          </div>
          <div ref={scheduleList} className="launch-list">
            {group('Upcoming & active', upcoming)}
            {group('Recent', recent)}
            {!active && (
              <p>
                {failed
                  ? 'Schedule unavailable'
                  : !feed
                    ? 'Loading schedule…'
                    : filter === 'Following' && !following.length
                      ? 'Use Follow mission to save launches here.'
                      : 'No matching launches in this schedule.'}
              </p>
            )}
          </div>
          <div className="source">
            <a target="_blank" rel="noreferrer" href="https://ll.thespacedevs.com/docs">
              Launch Library 2 <ArrowUpRight size={12} />
            </a>
            {feed && (
              <span title="Launch status refreshes every 5 minutes">
                {offline ? 'Saved schedule' : 'Checked ' + clock(feed.checked).slice(0, 5) + ' UTC'}
              </span>
            )}
          </div>
        </section>
        {active ? (
          <>
            <LaunchSite mission={active} now={now} />
            <MissionInfo
              key={active.id}
              mission={active}
              now={now}
              offline={offline}
              follow={following.includes(active.id)}
              watch={(videoId) => {
                setSelected(active.id)
                setPlayback({ mission: active, videoId })
              }}
              toggle={() => {
                const ids = following.includes(active.id)
                  ? following.filter((id) => id !== active.id)
                  : [...following, active.id]
                setSelected(active.id)
                setFollowing(ids)
                try {
                  localStorage.setItem('followLaunches', JSON.stringify(ids))
                } catch {
                  /* Keep in memory */
                }
              }}
            />
          </>
        ) : (
          <div className="launch-empty">
            {!feed && !failed
              ? 'Loading launches…'
              : failed
                ? 'Schedule unavailable'
                : 'No launches selected'}
            <button
              className="follow"
              onClick={() => {
                if (failed) location.reload()
                else {
                  setQuery('')
                  setFilter('All')
                  reset()
                  setList(true)
                }
              }}
            >
              {failed ? 'Retry' : 'View all launches'}
            </button>
          </div>
        )}
        {playback && (
          <Webcast
            playback={playback}
            mission={feed?.missions.find((o) => o.id === playback.mission.id)}
            now={now}
            offline={offline}
            close={() => setPlayback(null)}
          />
        )}
        {offline && (
          <div className="offline" role="status">
            Updates unavailable · Saved {calendar(feed!.checked)} at {clock(feed!.checked).slice(0, 5)}{' '}
            UTC
          </div>
        )}
      </main>
    </>
  )
}
