import { useEffect, useState } from 'react'
import { fetchLaunches, refreshMs, type Feed } from './data'

let last: Feed | undefined
let request: Promise<Feed> | undefined
let next = 0
const key = 'orbit-launch-feed-v1'
function cached() {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as Feed | null
  } catch {
    return null
  }
}
async function read() {
  const stored = cached()
  if (stored && (!last || stored.checked > last.checked)) last = stored
  if (last && !last.offline && Date.now() - last.checked < refreshMs) return last
  const response = await fetch('/launches.json', {
    cache: 'no-store',
    signal: AbortSignal.timeout(18000),
  })
  if (!response.ok) throw Error('No schedule')
  const data: Feed = await response.json()
  if (!data.missions?.length) throw Error('No launches')
  if (!data.static) return data
  // Static builds can use LL2 directly, with the bundled schedule as fallback.
  if (!last || last.checked < data.checked) last = data
  return fetchLaunches()
}
function refresh() {
  if (request) return request
  if (last && Date.now() < next) return Promise.resolve(last)
  const run = async () => (navigator.locks ? await navigator.locks.request(key, read) : await read())
  request = run()
    .then((feed) => {
      last = feed
      if (!feed.offline) {
        try {
          localStorage.setItem(key, JSON.stringify(feed))
        } catch {
          /* Session-only cache */
        }
      }
      return feed
    })
    .catch((error) => {
      if (!last) throw error
      return (last = { ...last, offline: true })
    })
    .finally(() => {
      request = undefined
      next = (last && !last.offline ? last.checked : Date.now()) + refreshMs
    })
  return request
}
export function useLaunchFeed() {
  const [feed, setFeed] = useState<Feed | undefined>(() => last ?? cached() ?? undefined)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    const check = () => {
      if (document.hidden) return
      refresh()
        .then((result) => {
          if (active) {
            setFeed(result)
            setFailed(false)
          }
        })
        .catch(() => {
          if (active) setFailed(true)
        })
    }
    check()
    const timer = setInterval(check, 10000)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return { feed, failed }
}
