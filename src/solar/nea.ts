import { useEffect, useState } from 'react'

export type NeaApproach = {
  des: string
  fullname: string
  cd: string // e.g. "2026-Dec-19 04:12"
  distAu: number
  distLd: number
  distMinAu: number
  vRel: number // km/s
  h: number | null
  diameterKm: number | null
}

export type NeaCatalog = {
  source: string
  fetched: string
  count: number
  items: NeaApproach[]
  live?: boolean
}

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
}

/** Parse JPL CAD close-approach timestamp ("2026-Dec-19 04:12") to UTC ms. */
export function parseCadDate(cd: string): number {
  const m = /^(\d{4})-([A-Za-z]{3})-(\d{2})\s+(\d{2}):(\d{2})/.exec(cd.trim())
  if (!m) return Date.parse(cd)
  const mon = MONTHS[m[2]] ?? 0
  return Date.UTC(Number(m[1]), mon, Number(m[3]), Number(m[4]), Number(m[5]))
}

/** Estimate asteroid diameter in meters from absolute magnitude H (assuming 0.14 albedo). */
export function estimateDiameterMeters(item: NeaApproach): { meters: number; measured: boolean } | null {
  if (item.diameterKm && item.diameterKm > 0) {
    return { meters: item.diameterKm * 1000, measured: true }
  }
  if (item.h === null || !Number.isFinite(item.h)) return null
  // Standard IAU H-to-diameter conversion at geometric albedo p_v = 0.14
  const km = (1329 / Math.sqrt(0.14)) * Math.pow(10, -item.h / 5)
  return { meters: km * 1000, measured: false }
}

export function formatDiameter(item: NeaApproach): string {
  const est = estimateDiameterMeters(item)
  if (!est) return 'Unknown'
  const prefix = est.measured ? '' : '~'
  if (est.meters >= 1000) return `${prefix}${(est.meters / 1000).toFixed(2)} km`
  if (est.meters >= 10) return `${prefix}${Math.round(est.meters)} m`
  return `${prefix}${est.meters.toFixed(1)} m`
}

export function neaDangerTier(item: NeaApproach): 'close' | 'watch' | 'routine' {
  if (item.distLd <= 2.5) return 'close'
  if (item.distLd <= 8) return 'watch'
  return 'routine'
}

let cachedNea: Promise<NeaCatalog> | undefined

export async function loadNeaRadar(): Promise<NeaCatalog> {
  if (cachedNea) return cachedNea
  cachedNea = (async () => {
    try {
      const liveRes = await fetch('/api/nea')
      if (liveRes.ok && liveRes.headers.get('content-type')?.includes('json')) {
        const data = (await liveRes.json()) as NeaCatalog
        if (Array.isArray(data.items) && data.items.length > 0) return { ...data, live: true }
      }
    } catch {
      /* Static or offline builds fall back to bundled snapshot. */
    }
    const res = await fetch('/solar/nea.json')
    if (!res.ok) throw new Error(`NEA snapshot unavailable (${res.status})`)
    return (await res.json()) as NeaCatalog
  })()
  return cachedNea
}

export function useNeaRadar(enabled: boolean): { data: NeaCatalog | null; failed: boolean } {
  const [data, setData] = useState<NeaCatalog | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!enabled || data) return
    let active = true
    loadNeaRadar()
      .then((res) => {
        if (active) {
          setData(res)
          setFailed(false)
        }
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [enabled, data])
  return { data, failed }
}
