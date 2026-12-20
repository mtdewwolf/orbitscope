import { useEffect, useMemo, useState } from 'react'
import type { Launch } from '../launches/data'
import { flightModel, remoteTrack, telemetryUrl, type Flight } from './flight'

const endpoint = import.meta.env.VITE_LAUNCH_TELEMETRY_URL as string | undefined
export function useFlight(mission?: Launch) {
  const [imported, setImported] = useState<Flight>()
  const [override, setOverride] = useState<{ id: string; url: string }>()
  const [remote, setRemote] = useState<{ url: string; track: Flight }>()
  const [failed, setFailed] = useState(false)
  const id = mission?.id
  const local = id && imported?.id === id ? imported : undefined
  const source = override && override.id === id ? override.url : endpoint
  const model = useMemo(() => mission && flightModel(mission), [mission])
  useEffect(() => {
    setImported(undefined)
    setOverride(undefined)
  }, [id])
  useEffect(() => {
    setRemote(undefined)
    setFailed(false)
    if (!source || !id || local) return
    const abort = new AbortController()
    let timer: number
    let pending = false
    let previous: Flight | undefined
    async function refresh() {
      clearTimeout(timer)
      if (pending || document.hidden || abort.signal.aborted) return
      pending = true
      try {
        const response = await fetch(telemetryUrl(source!, id!), {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]),
        })
        if (!response.ok) throw Error()
        const track = remoteTrack(await response.json(), id!, previous)
        if (!abort.signal.aborted) {
          previous = track
          setRemote({ url: source!, track })
          setFailed(false)
        }
      } catch {
        if (!abort.signal.aborted) setFailed(true)
      } finally {
        pending = false
        if (!abort.signal.aborted && !document.hidden) timer = window.setTimeout(refresh, 5000)
      }
    }
    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      abort.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [id, source, local])
  return {
    flight:
      local ??
      (remote && remote.track.id === id && remote.url === source ? remote.track : undefined) ??
      model,
    load: setImported,
    connection: {
      failed,
      active: !!source && !local,
      change(url: string) {
        if (!id) return
        setOverride({ id, url: url ? telemetryUrl(url, id) : '' })
        setImported(undefined)
      },
    },
  }
}
