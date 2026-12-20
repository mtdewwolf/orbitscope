import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  Crosshair,
  Info,
  MapPin,
  Play,
  Radio,
  Rocket,
  Search,
  X,
} from 'lucide-react'
import { calendar, clock } from '../orbits'
import {
  complete,
  countdown,
  duration,
  groupLaunchPins,
  schedule,
  timed,
  youtubeId,
  type Launch,
  type Feed,
} from './data'

export { groupLaunchPins }

const launchFilters = ['All', 'SpaceX', 'Starlink', 'Following'] as const
const isStarlinkLaunch = (o: Launch) => /starlink/i.test(o.name)

export function MissionStatus({ mission: o, offline }: { mission: Launch; offline: boolean }) {
  const label = o.live && !offline && !complete(o) ? 'On air' : o.status
  return (
    <span className="mission-status" title={o.statusName} data-status={label}>
      {label}
    </span>
  )
}

export function LaunchListPanel({
  feed,
  failed,
  offline,
  selectedId,
  following,
  onSelect,
}: {
  feed?: Feed
  failed: boolean
  offline: boolean
  selectedId: string
  following: string[]
  onSelect: (m: Launch) => void
}) {
  const [filter, setFilter] = useState<(typeof launchFilters)[number]>('All')
  const [query, setQuery] = useState('')
  const listRef = useRef<HTMLDivElement>(null)

  const matches = (feed?.missions ?? []).filter((o) => {
    if (
      (filter === 'Following' && !following.includes(o.id)) ||
      (filter === 'SpaceX' && o.provider !== 'SpaceX') ||
      (filter === 'Starlink' && !isStarlinkLaunch(o))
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
      (a, b) =>
        Number(b.live || b.statusId === 6) - Number(a.live || a.statusId === 6) || a.net - b.net,
    )
  const recent = matches.filter(complete).reverse()

  function renderGroup(title: string, items: Launch[]) {
    if (!items.length) return null
    return (
      <>
        <h4>
          {title} · {items.length}
        </h4>
        {items.map((o) => (
          <button
            className="launch-row"
            aria-pressed={o.id === selectedId}
            key={o.id}
            onClick={() => onSelect(o)}
          >
            <span>
              {schedule(o)}
              {following.includes(o.id) && <Bookmark size={12} fill="currentColor" />}
              <MissionStatus mission={o} offline={offline} />
            </span>
            <b>{o.name}</b>
            <small>
              {o.provider} · {o.rocket}
            </small>
          </button>
        ))}
      </>
    )
  }

  return (
    <div className="sidebar-launches">
      <label className="launch-search">
        <Search size={15} />
        <input
          type="search"
          aria-label="Filter launches"
          placeholder="Filter missions, rockets, pads"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            listRef.current?.scrollTo(0, 0)
          }}
        />
      </label>
      <div className="categories">
        {launchFilters.map((f) => (
          <button
            key={f}
            aria-pressed={f === filter}
            onClick={() => {
              setFilter(f)
              listRef.current?.scrollTo(0, 0)
            }}
          >
            {f}
          </button>
        ))}
      </div>
      <div ref={listRef} className="launch-list">
        {renderGroup('Upcoming & active', upcoming)}
        {renderGroup('Recent', recent)}
        {!upcoming.length && !recent.length && (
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
    </div>
  )
}

export function LaunchSelectedCard({
  mission: o,
  now,
  offline,
  follow,
  onToggleFollow,
  onWatch,
  onDetails,
  onFocus,
  mobileExpanded,
  onToggleMobile,
}: {
  mission: Launch
  now: number
  offline: boolean
  follow: boolean
  onToggleFollow: () => void
  onWatch: (videoId: string) => void
  onDetails: () => void
  onFocus: () => void
  mobileExpanded: boolean
  onToggleMobile: () => void
}) {
  const videoId = o.videos.map((v) => youtubeId(v.url)).find((id) => !!id)
  const cd = countdown(o, now)
  return (
    <section
      className={'panel details launch-card ' + (mobileExpanded ? 'expanded' : '')}
      style={{ '--color': '#55e7b0' } as React.CSSProperties}
    >
      <div className="summary">
        <span className="sat">
          <Rocket size={22} />
        </span>
        <button
          className="name"
          onClick={() =>
            window.innerWidth <= 760 && window.innerHeight > 610 ? onToggleMobile() : onDetails()
          }
        >
          <strong>{o.name}</strong>
          <small>
            {o.provider} <span>·</span> {o.rocket}
          </small>
        </button>
        <button className="more" aria-label="Mission details" title="Mission details" onClick={onDetails}>
          <Info size={18} />
        </button>
      </div>
      <div className="launch-card-countdown">
        <div>
          <small>
            {complete(o)
              ? 'Status'
              : o.statusId === 6
                ? 'Elapsed since liftoff'
                : o.statusId === 5
                  ? 'Countdown paused'
                  : 'Real-time countdown'}
          </small>
          <MissionStatus mission={o} offline={offline} />
        </div>
        <strong className={/^[T][+−]/.test(cd) ? 'digits' : ''}>{cd}</strong>
        <p className="launch-site-line">
          <MapPin size={13} />
          <span>
            {o.pad && !/unknown|TBD/i.test(o.pad) ? o.pad + ' · ' : ''}
            {o.place}
          </span>
        </p>
      </div>
      <div className="launch-card-actions">
        {videoId && (
          <button className="watch" onClick={() => onWatch(videoId)}>
            <Play size={14} fill="currentColor" />
            {complete(o) ? 'Replay' : o.live && !offline ? 'Watch live' : 'Webcast'}
          </button>
        )}
        <div className="solar-actions">
          <button className="focus" onClick={onFocus}>
            <Crosshair size={16} />
            Focus pad
          </button>
          <button
            className="moons follow-btn"
            aria-pressed={follow}
            title={follow ? 'Unfollow mission' : 'Follow mission'}
            onClick={onToggleFollow}
          >
            <Bookmark size={15} fill={follow ? 'currentColor' : 'none'} />
            {follow ? 'Following' : 'Follow'}
          </button>
        </div>
      </div>
    </section>
  )
}

export function LaunchDetailsBody({
  mission: o,
  now,
  offline,
  follow,
  onToggleFollow,
  onWatch,
}: {
  mission: Launch
  now: number
  offline: boolean
  follow: boolean
  onToggleFollow: () => void
  onWatch: (videoId: string) => void
}) {
  const offset = (now - o.net) / 1000
  const next = o.events.find((e) => e.seconds > offset)
  const showNext = !offline && (o.statusId === 6 || (o.statusId === 1 && offset < 0)) && timed(o)
  const videoId = o.videos.map((v) => youtubeId(v.url)).find((id) => !!id)
  const page = o.website || (o.provider === 'SpaceX' ? 'https://www.spacex.com/launches/' : undefined)
  return (
    <div className="launch-details-body">
      <div className="vehicle">
        <Rocket size={16} />
        {o.provider} · {o.rocket}
        <MissionStatus mission={o} offline={offline} />
      </div>
      <div className="launch-dialog-cd">
        <strong>{countdown(o, now)}</strong>
        <button className="follow" aria-pressed={follow} onClick={onToggleFollow}>
          <Bookmark size={15} fill={follow ? 'currentColor' : 'none'} />
          {follow ? 'Following mission' : 'Follow mission'}
        </button>
      </div>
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
          <dt>Orbit / mission</dt>
          <dd>{o.orbit || o.missionType || 'Pending'}</dd>
        </div>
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
      </dl>
      <h3>
        <Radio size={15} /> Coverage
      </h3>
      {videoId && (
        <button className="watch" onClick={() => onWatch(videoId)}>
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
          <ol className="launch-timeline-list">
            {o.events.map((e, i) => (
              <li key={i} className={showNext && next === e ? 'next-event' : ''}>
                <time>
                  T{e.seconds < 0 ? '−' : '+'}
                  {duration(e.seconds)}
                </time>
                <span>{e.title}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}

export type WebcastPlayback = { mission: Launch; videoId: string }

export function LaunchWebcastDialog({
  playback,
  mission,
  now,
  offline,
  close,
}: {
  playback: WebcastPlayback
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
            <MissionStatus mission={current} offline={offline} />
          </>
        )}
        <a
          target="_blank"
          rel="noreferrer"
          href={'https://www.youtube.com/watch?v=' + playback.videoId}
        >
          Open on YouTube <ArrowUpRight size={14} />
        </a>
      </div>
    </dialog>
  )
}
