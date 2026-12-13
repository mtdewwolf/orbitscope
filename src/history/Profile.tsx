import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ChevronRight, Clock3, Orbit, Sparkles } from 'lucide-react'
import { historyFor, profile, type Subject } from './records'
import type { Milestone } from './stories'

export function FactButton({ object, open }: { object: Subject; open: () => void }) {
  const { fact } = useMemo(() => profile(object), [object])
  return (
    <button className="fact-button" aria-label="History and facts" onClick={open}>
      <span>
        <Sparkles size={14} /> History &amp; facts <ChevronRight size={15} />
      </span>
      <span>{fact}</span>
    </button>
  )
}

function order([label]: Milestone) {
  if (label.includes('billion')) return -Infinity
  if (label.includes('BC')) return -Number(label.match(/(\d+) BC/)?.[1] ?? 0)
  const year = label.match(/\d{1,4}/)?.[0]
  if (/^\d|^Early/.test(label)) return Number(year)
  const parsed = new Date(label + ' UTC')
  return isNaN(parsed.getTime())
    ? Number(year)
    : parsed.getUTCFullYear() + (parsed.getUTCMonth() + parsed.getUTCDate() / 32) / 12
}

export function Profile({ object }: { object: Subject }) {
  const story = useMemo(() => profile(object), [object])
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof historyFor>>>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    historyFor(object)
      .then((data) => {
        if (active) setExtra(data)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [object])
  const events = [...(extra?.events ?? []), ...story.events].sort((a, b) => order(a) - order(b))
  const sources = [...story.sources, ...(extra?.sources ?? [])]
  return (
    <>
      <section className="profile-fact">
        <h3>
          <Sparkles size={16} />
          {story.calculated ? 'Orbit fact' : 'Did you know?'}
        </h3>
        <p>{story.fact}</p>
      </section>
      <section className="profile-history">
        <h3>
          <Clock3 size={16} />
          History
        </h3>
        {events.length > 0 && (
          <ol>
            {events.map(([label, event], i) => (
              <li key={i}>
                <b>{label}</b>
                <span>{event}</span>
              </li>
            ))}
          </ol>
        )}
        {failed ? (
          <p>Couldn’t load the local history archive.</p>
        ) : !extra ? (
          <p>Loading records…</p>
        ) : (
          !events.length && <p>No dated records available for this object.</p>
        )}
        {story.comparison && <p className="comparison">{story.comparison}</p>}
        <div className="profile-sources">
          {sources.map(([label, url]) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {label} <ArrowUpRight size={12} />
            </a>
          ))}
        </div>
      </section>
      <h3 className="orbit-heading">
        <Orbit size={16} />
        Orbital details
      </h3>
    </>
  )
}
