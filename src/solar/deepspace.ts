import missionIndex from './missionIndex.json' with { type: 'json' }
import { useEffect, useState } from 'react'
import { readCompressed } from '../compressed.ts'
import { au, day, type Point3, type SolarObject } from './dynamics.ts'

export type DeepSpaceRow = [dayOffset: number, xAu: number, yAu: number, zAu: number, speedKms: number]

export type DeepSpaceMission = {
  id: string
  name: string
  agency: string
  launched: string
  target: string
  status: string
  color: string
  startDay: number
  rows: DeepSpaceRow[]
}

export type DeepSpaceCatalog = {
  source: string
  fetched: string
  missions: DeepSpaceMission[]
}

export type DeepSpaceState = {
  mission: DeepSpaceMission
  point: Point3 // Heliocentric ecliptic J2000 (AU)
  sunAu: number
  earthAu: number
  speedKms: number
  lightTimeSec: number // One-way light time to Earth
  inRange: boolean
}

const SPEED_OF_LIGHT_KMS = 299792.458

const aliases: Record<string, string[]> = {
  VGR1: ['interstellar'],
  VGR2: ['interstellar'],
  NHOR: ['pluto probe', 'kuiper'],
  PSP: ['solar probe'],
  PSYC: ['16 psyche'],
  LUCY: ['trojan'],
  DART: ['dimorphos', 'double asteroid redirection test'],
  STARDUST: ['wild 2', 'tempel 1'],
  HAYABUSA: ['itokawa', 'muses-c'],
}
export const deepSpaceStaticMeta = missionIndex.map(m => ({
  ...m, aliases: [m.id.toLowerCase(), ...(aliases[m.id] ?? [])],
}))

export const deepSpaceIds = new Set(deepSpaceStaticMeta.map((m) => m.id))

export function isDeepSpaceId(id: string): boolean {
  return deepSpaceIds.has(id)
}

export function deepSpaceSolarObject(
  mission: Pick<DeepSpaceMission, 'id' | 'name' | 'color'>,
): SolarObject {
  return {
    id: mission.id,
    name: mission.name,
    kind: 'Spacecraft',
    color: mission.color,
  }
}

export function deepSpaceDefaultObjects(): SolarObject[] {
  return deepSpaceStaticMeta.map((m) => ({
    id: m.id,
    name: m.name,
    kind: 'Spacecraft',
    color: m.color,
  }))
}

export function matchDeepSpace(query: string): SolarObject[] {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  return deepSpaceStaticMeta
    .filter(
      (m) =>
        m.id.toLowerCase() === q ||
        m.name.toLowerCase().includes(q) ||
        m.aliases.some((a) => a.includes(q)),
    )
    .map((m) => ({
      id: m.id,
      name: m.name,
      kind: 'Spacecraft',
      color: m.color,
    }))
}

export function deepSpaceState(
  mission: DeepSpaceMission,
  timeMs: number,
  earthHelioAu: Point3,
): DeepSpaceState | null {
  const { rows, startDay } = mission
  if (!rows.length) return null
  const unixDay = timeMs / day
  const relDay = unixDay - startDay
  const firstDay = rows[0][0]
  const lastDay = rows[rows.length - 1][0]
  const inRange = relDay >= firstDay && relDay <= lastDay
  const clamped = Math.max(firstDay, Math.min(lastDay, relDay))

  let lo = 0
  let hi = rows.length - 1
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1
    if (rows[mid][0] <= clamped) lo = mid
    else hi = mid
  }
  const a = rows[lo]
  const b = rows[hi]
  const span = b[0] - a[0]
  const frac = span > 0 ? (clamped - a[0]) / span : 0
  const x = a[1] + (b[1] - a[1]) * frac
  const y = a[2] + (b[2] - a[2]) * frac
  const z = a[3] + (b[3] - a[3]) * frac
  const speedKms = a[4] + (b[4] - a[4]) * frac
  const point: Point3 = { x, y, z }
  const sunAu = Math.hypot(x, y, z)
  const earthAu = Math.hypot(x - earthHelioAu.x, y - earthHelioAu.y, z - earthHelioAu.z)
  const lightTimeSec = (earthAu * au) / SPEED_OF_LIGHT_KMS

  return {
    mission,
    point,
    sunAu,
    earthAu,
    speedKms,
    lightTimeSec,
    inRange,
  }
}

export function deepSpaceTrail(mission: DeepSpaceMission): Point3[] {
  return mission.rows.map(([, x, y, z]) => ({ x, y, z }))
}

export function formatLightTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—'
  if (seconds < 120) return `${seconds.toFixed(1)} s`
  const mins = seconds / 60
  if (mins < 120) return `${mins.toFixed(1)} min`
  const hours = Math.floor(mins / 60)
  const remMin = Math.round(mins - hours * 60)
  return `${hours}h ${String(remMin).padStart(2, '0')}m`
}

let cachedPromise: Promise<DeepSpaceCatalog> | undefined

export function loadDeepSpace(): Promise<DeepSpaceCatalog> {
  return (cachedPromise ??= readCompressed('/solar/deepspace.gz').then(
    (text) => JSON.parse(text) as DeepSpaceCatalog,
  ))
}

export function useDeepSpace(enabled: boolean): DeepSpaceCatalog | null {
  const [data, setData] = useState<DeepSpaceCatalog | null>(null)
  useEffect(() => {
    if (!enabled || data) return
    let active = true
    loadDeepSpace()
      .then((res) => {
        if (active) setData(res)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [enabled, data])
  return data
}
