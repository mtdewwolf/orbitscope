import {
  degreesToRadians,
  ecfToLookAngles,
  eciToEcf,
  geodeticToEcf,
  gstime,
  propagate,
  radiansToDegrees,
} from 'satellite.js'
import { deg, type Body } from './orbits.ts'

const EARTH_RADIUS_KM = 6378.137

export type ObserverLocation = {
  lat: number // degrees (-90..90)
  lon: number // degrees (-180..180)
  heightKm?: number
  label: string
}

export type PassSample = {
  time: number
  azimuthDeg: number
  elevationDeg: number
  rangeKm: number
}

export type PassVisibility = 'visible' | 'daylight' | 'eclipsed'

export type SatellitePass = {
  id: number
  name: string
  color: string
  startTime: number
  peakTime: number
  endTime: number
  durationSec: number
  maxElevationDeg: number
  riseAzimuthDeg: number
  peakAzimuthDeg: number
  setAzimuthDeg: number
  minRangeKm: number
  visibility: PassVisibility
  samples: PassSample[]
}

export const presetLocations: readonly ObserverLocation[] = [
  { lat: 28.5729, lon: -80.649, heightKm: 0.01, label: 'Kennedy Space Center, FL' },
  { lat: 25.9972, lon: -97.1566, heightKm: 0.01, label: 'Starbase, TX' },
  { lat: 40.7128, lon: -74.006, heightKm: 0.02, label: 'New York, NY' },
  { lat: 34.0522, lon: -118.2437, heightKm: 0.09, label: 'Los Angeles, CA' },
  { lat: 51.5074, lon: -0.1278, heightKm: 0.02, label: 'London, UK' },
  { lat: 48.8566, lon: 2.3522, heightKm: 0.04, label: 'Paris, FR' },
  { lat: 35.6762, lon: 139.6503, heightKm: 0.04, label: 'Tokyo, JP' },
  { lat: -33.8688, lon: 151.2093, heightKm: 0.02, label: 'Sydney, AU' },
]

export const defaultObserver: ObserverLocation = presetLocations[0]

/** Notable bright satellites to include in quick overhead scans when present in catalog. */
export const notablePassNoradIds = [
  25544, // ISS (ZARYA)
  48274, // CSS (TIANHE / Tiangong)
  20580, // HST (Hubble)
  43013, // NOAA 20
  54234, // NOAA 21
  25994, // TERRA
  27424, // AQUA
  39084, // LANDSAT 8
]

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

export function compassDirection(azDeg: number): string {
  const norm = ((azDeg % 360) + 360) % 360
  return COMPASS[Math.round(norm / 45) % 8]
}

/** Unit vector from Earth to Sun in ECI (J2000 equatorial) coordinates. */
export function sunUnitEci(timeMs: number): { x: number; y: number; z: number } {
  const jd = timeMs / 86400000 + 2440587.5
  const n = jd - 2451545.0
  const L = ((280.46 + 0.9856474 * n) % 360) * deg
  const g = ((357.528 + 0.9856003 * n) % 360) * deg
  const lambda = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * deg
  const eps = (23.439 - 0.0000004 * n) * deg
  return {
    x: Math.cos(lambda),
    y: Math.cos(eps) * Math.sin(lambda),
    z: Math.sin(eps) * Math.sin(lambda),
  }
}

/** Check if an ECI position (km) is sunlit (not inside Earth's cylindrical shadow). */
export function isSatelliteSunlit(
  satEciKm: { x: number; y: number; z: number },
  sunDir: { x: number; y: number; z: number },
): boolean {
  const dot = satEciKm.x * sunDir.x + satEciKm.y * sunDir.y + satEciKm.z * sunDir.z
  if (dot >= 0) return true
  const perpX = satEciKm.x - dot * sunDir.x
  const perpY = satEciKm.y - dot * sunDir.y
  const perpZ = satEciKm.z - dot * sunDir.z
  const perpDist = Math.hypot(perpX, perpY, perpZ)
  return perpDist > EARTH_RADIUS_KM
}

/** Solar elevation angle (degrees) at the observer's location. */
export function observerSunElevationDeg(observer: ObserverLocation, timeMs: number): number {
  const sunEci = sunUnitEci(timeMs)
  const gmst = gstime(new Date(timeMs))
  const sunEcf = eciToEcf(
    { x: sunEci.x * 1.496e8, y: sunEci.y * 1.496e8, z: sunEci.z * 1.496e8 },
    gmst,
  )
  const obsGd = {
    longitude: degreesToRadians(observer.lon),
    latitude: degreesToRadians(observer.lat),
    height: observer.heightKm ?? 0.01,
  }
  const obsEcf = geodeticToEcf(obsGd)
  const rx = sunEcf.x - obsEcf.x
  const ry = sunEcf.y - obsEcf.y
  const rz = sunEcf.z - obsEcf.z
  const len = Math.hypot(rx, ry, rz)
  if (!len) return 0
  const lat = obsGd.latitude
  const lon = obsGd.longitude
  const ux = Math.cos(lat) * Math.cos(lon)
  const uy = Math.cos(lat) * Math.sin(lon)
  const uz = Math.sin(lat)
  const sinEl = (rx * ux + ry * uy + rz * uz) / len
  return radiansToDegrees(Math.asin(Math.max(-1, Math.min(1, sinEl))))
}

export function lookAtTime(
  body: Body,
  obsGd: { longitude: number; latitude: number; height: number },
  timeMs: number,
): (PassSample & { satEci: { x: number; y: number; z: number } }) | null {
  const date = new Date(timeMs)
  const pv = propagate(body.rec, date)
  if (!pv?.position || typeof pv.position === 'boolean') return null
  const gmst = gstime(date)
  const ecf = eciToEcf(pv.position, gmst)
  const look = ecfToLookAngles(obsGd, ecf)
  const elDeg = radiansToDegrees(look.elevation)
  const azDeg = ((radiansToDegrees(look.azimuth) % 360) + 360) % 360
  if (!Number.isFinite(elDeg) || !Number.isFinite(azDeg)) return null
  return {
    time: timeMs,
    azimuthDeg: azDeg,
    elevationDeg: elDeg,
    rangeKm: look.rangeSat,
    satEci: pv.position,
  }
}

function refineCrossing(
  body: Body,
  obsGd: { longitude: number; latitude: number; height: number },
  tA: number,
  tB: number,
  rising: boolean,
): number {
  let lo = tA
  let hi = tB
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) * 0.5
    const sample = lookAtTime(body, obsGd, mid)
    const above = (sample?.elevationDeg ?? -1) >= 0
    if (rising ? above : !above) hi = mid
    else lo = mid
  }
  return Math.round((lo + hi) * 0.5)
}

export function predictPassesForBody(
  body: Body,
  observer: ObserverLocation,
  startMs: number,
  hours = 24,
  minElevationDeg = 10,
  maxPasses = 6,
  color = '#53e5ff',
): SatellitePass[] {
  const obsGd = {
    longitude: degreesToRadians(observer.lon),
    latitude: degreesToRadians(observer.lat),
    height: observer.heightKm ?? 0.01,
  }
  // Skip GEO/high-altitude satellites that never rise/set quickly or stay fixed
  if (body.period > 600 * 60000) return []

  const endMs = startMs + hours * 3600000
  const stepMs = body.period < 150 * 60000 ? 30000 : 60000
  const passes: SatellitePass[] = []

  let inPass = false
  let passStart = startMs
  let prevTime = startMs
  let prevAbove = false

  for (let t = startMs; t <= endMs && passes.length < maxPasses; t += stepMs) {
    const sample = lookAtTime(body, obsGd, t)
    const above = (sample?.elevationDeg ?? -90) > 0

    if (above && !inPass) {
      inPass = true
      passStart = prevAbove ? t : refineCrossing(body, obsGd, Math.max(startMs, prevTime), t, true)
    } else if (!above && inPass) {
      inPass = false
      const passEnd = refineCrossing(body, obsGd, prevTime, t, false)
      const built = buildPassDetail(body, observer, obsGd, passStart, passEnd, color)
      if (built && built.maxElevationDeg >= minElevationDeg) {
        passes.push(built)
      }
    }
    prevAbove = above
    prevTime = t
  }

  if (inPass && passes.length < maxPasses) {
    const built = buildPassDetail(body, observer, obsGd, passStart, endMs, color)
    if (built && built.maxElevationDeg >= minElevationDeg) {
      passes.push(built)
    }
  }

  return passes
}

function buildPassDetail(
  body: Body,
  observer: ObserverLocation,
  obsGd: { longitude: number; latitude: number; height: number },
  startTime: number,
  endTime: number,
  color: string,
): SatellitePass | null {
  const durationSec = Math.max(1, Math.round((endTime - startTime) / 1000))
  const steps = Math.max(12, Math.min(40, Math.ceil(durationSec / 15)))
  const samples: PassSample[] = []
  let peak: (PassSample & { satEci: { x: number; y: number; z: number } }) | null = null

  for (let i = 0; i <= steps; i++) {
    const t = Math.round(startTime + ((endTime - startTime) * i) / steps)
    const s = lookAtTime(body, obsGd, t)
    if (!s) continue
    samples.push({
      time: s.time,
      azimuthDeg: s.azimuthDeg,
      elevationDeg: Math.max(0, s.elevationDeg),
      rangeKm: s.rangeKm,
    })
    if (!peak || s.elevationDeg > peak.elevationDeg) peak = s
  }
  if (!peak || samples.length < 2) return null

  const sunDir = sunUnitEci(peak.time)
  const satLit = isSatelliteSunlit(peak.satEci, sunDir)
  const sunEl = observerSunElevationDeg(observer, peak.time)
  let visibility: PassVisibility
  if (!satLit) visibility = 'eclipsed'
  else if (sunEl < -4) visibility = 'visible'
  else visibility = 'daylight'

  return {
    id: body.id,
    name: body.name,
    color,
    startTime,
    peakTime: peak.time,
    endTime,
    durationSec,
    maxElevationDeg: Math.round(peak.elevationDeg * 10) / 10,
    riseAzimuthDeg: Math.round(samples[0].azimuthDeg),
    peakAzimuthDeg: Math.round(peak.azimuthDeg),
    setAzimuthDeg: Math.round(samples[samples.length - 1].azimuthDeg),
    minRangeKm: Math.round(peak.rangeKm),
    visibility,
    samples,
  }
}

export function predictOverheadPasses(
  targets: Array<{ body: Body; color: string }>,
  observer: ObserverLocation,
  startMs: number,
  hours = 24,
  minElevationDeg = 10,
): SatellitePass[] {
  const all: SatellitePass[] = []
  for (const { body, color } of targets) {
    all.push(...predictPassesForBody(body, observer, startMs, hours, minElevationDeg, 4, color))
  }
  return all.sort((a, b) => a.startTime - b.startTime)
}

/**
 * Compute great-circle horizon footprint points (degrees) around an observer
 * for a satellite at `altitudeKm` (e.g. 420 km for ISS → ~2,200 km ground radius).
 */
export function observerFootprintRing(
  observer: ObserverLocation,
  altitudeKm = 420,
  segments = 72,
): Array<{ lat: number; lon: number }> {
  const ratio = EARTH_RADIUS_KM / (EARTH_RADIUS_KM + Math.max(80, altitudeKm))
  const angularRadius = Math.acos(Math.max(-1, Math.min(1, ratio)))
  const lat1 = observer.lat * deg
  const lon1 = observer.lon * deg
  const sinLat1 = Math.sin(lat1)
  const cosLat1 = Math.cos(lat1)
  const sinD = Math.sin(angularRadius)
  const cosD = Math.cos(angularRadius)

  const points: Array<{ lat: number; lon: number }> = []
  for (let i = 0; i <= segments; i++) {
    const bearing = (i / segments) * Math.PI * 2
    const lat2 = Math.asin(sinLat1 * cosD + cosLat1 * sinD * Math.cos(bearing))
    const lon2 =
      lon1 + Math.atan2(Math.sin(bearing) * sinD * cosLat1, cosD - sinLat1 * Math.sin(lat2))
    points.push({
      lat: lat2 / deg,
      lon: ((((lon2 / deg) + 180) % 360) + 360) % 360 - 180,
    })
  }
  return points
}
