import type { InitOutput } from 'cesium-rs'
import type { Point } from './orbits.ts'

export const WGS84_RADIUS = 6378137

export type CameraFrame = {
  view: Float32Array
  projection: Float32Array
  viewProjection: Float32Array
  eye: [number, number, number]
  direction: [number, number, number]
  up: [number, number, number]
  right: [number, number, number]
  focus: [number, number, number]
}

export type PickHit = {
  t: number
  longitude: number
  latitude: number
  height: number
  position: [number, number, number]
}

export type CesiumEngine = {
  lookAt: (args: {
    lon: number
    lat: number
    height: number
    heading: number
    pitch: number
    range: number
    fovY: number
    aspect: number
    near: number
    far: number
  }) => CameraFrame
  pick: (ndcX: number, ndcY: number) => PickHit | null
  toCartesian: (lon: number, lat: number, height: number) => [number, number, number]
  toCartographic: (
    x: number,
    y: number,
    z: number,
  ) => { longitude: number; latitude: number; height: number } | null
  sun: (jd: number) => { direction: [number, number, number]; longitude: number; latitude: number }
  level: (range: number) => number
  globe: (latSegments: number, lonSegments: number) => { vertices: Float32Array; indices: Uint32Array }
  graticule: (stepDeg: number) => Float32Array
  stars: (count: number, seed: number) => Float32Array
  geodesic: (lon1: number, lat1: number, lon2: number, lat2: number) => {
    distance: number
    startHeading: number
    endHeading: number
  }
  arc: (lon1: number, lat1: number, lon2: number, lat2: number, segments: number) => Float32Array
}

function takeF64(exp: InitOutput): Float64Array {
  const len = exp.f64_len()
  if (len <= 0) return new Float64Array()
  return new Float64Array(exp.memory.buffer, exp.f64_ptr(), len).slice()
}

function takeF32(exp: InitOutput): Float32Array {
  const len = exp.f32_len()
  if (len <= 0) return new Float32Array()
  return new Float32Array(exp.memory.buffer, exp.f32_ptr(), len).slice()
}

function takeU32(exp: InitOutput): Uint32Array {
  const len = exp.u32_len()
  if (len <= 0) return new Uint32Array()
  return new Uint32Array(exp.memory.buffer, exp.u32_ptr(), len).slice()
}

function vec3(src: Float64Array, offset: number): [number, number, number] {
  return [src[offset] ?? 0, src[offset + 1] ?? 0, src[offset + 2] ?? 0]
}

function mat16(src: Float64Array, offset: number): Float32Array {
  const out = new Float32Array(16)
  for (let i = 0; i < 16; i++) out[i] = src[offset + i] ?? 0
  return out
}

export function wrapEngine(exp: InitOutput): CesiumEngine {
  return {
    lookAt(args) {
      exp.camera_look_at(
        args.lon,
        args.lat,
        args.height,
        args.heading,
        args.pitch,
        args.range,
        args.fovY,
        args.aspect,
        args.near,
        args.far,
      )
      const raw = takeF64(exp)
      if (raw.length < 63) throw new Error(`cesium-rs camera frame short (${raw.length})`)
      return {
        view: mat16(raw, 0),
        projection: mat16(raw, 16),
        viewProjection: mat16(raw, 32),
        eye: vec3(raw, 48),
        direction: vec3(raw, 51),
        up: vec3(raw, 54),
        right: vec3(raw, 57),
        focus: vec3(raw, 60),
      }
    },
    pick(ndcX, ndcY) {
      exp.pick_ndc(ndcX, ndcY)
      const raw = takeF64(exp)
      if (raw.length < 8 || raw[0] === 0) return null
      return {
        t: raw[1],
        longitude: raw[2],
        latitude: raw[3],
        height: raw[4],
        position: [raw[5], raw[6], raw[7]],
      }
    },
    toCartesian(lon, lat, height) {
      exp.llh_to_ecef(lon, lat, height)
      return vec3(takeF64(exp), 0)
    },
    toCartographic(x, y, z) {
      exp.ecef_to_llh(x, y, z)
      const raw = takeF64(exp)
      if (raw.length < 4 || raw[0] === 0) return null
      return { longitude: raw[1], latitude: raw[2], height: raw[3] }
    },
    sun(jd) {
      exp.sun_direction(jd)
      const raw = takeF64(exp)
      return {
        direction: [raw[0] ?? 1, raw[1] ?? 0, raw[2] ?? 0],
        longitude: raw[3] ?? 0,
        latitude: raw[4] ?? 0,
      }
    },
    level(range) {
      return exp.suggested_level(range)
    },
    globe(latSegments, lonSegments) {
      exp.build_globe_mesh(latSegments, lonSegments)
      return { vertices: takeF32(exp), indices: takeU32(exp) }
    },
    graticule(stepDeg) {
      exp.build_graticule_mesh(stepDeg)
      return takeF32(exp)
    },
    stars(count, seed) {
      exp.build_star_mesh(count, seed)
      return takeF32(exp)
    },
    geodesic(lon1, lat1, lon2, lat2) {
      exp.geodesic_info(lon1, lat1, lon2, lat2)
      const raw = takeF64(exp)
      return { distance: raw[0] ?? 0, startHeading: raw[1] ?? 0, endHeading: raw[2] ?? 0 }
    },
    arc(lon1, lat1, lon2, lat2, segments) {
      exp.build_geodesic_mesh(lon1, lat1, lon2, lat2, segments)
      return takeF32(exp)
    },
  }
}

/** Convert Unix epoch milliseconds to Julian Date for CesiumRS solar lighting. */
export function julianDate(ms: number): number {
  return ms / 86400000 + 2440587.5
}

/**
 * Convert an ECI unit-radius vector (Earth radius = 1) into WGS84 ECEF meters
 * by rotating around the Z axis by -GMST (Earth rotation angle).
 */
export function eciToEcefMeters(p: Point, gmst: number): [number, number, number] {
  const c = Math.cos(gmst)
  const s = Math.sin(gmst)
  return [
    (c * p.x + s * p.y) * WGS84_RADIUS,
    (-s * p.x + c * p.y) * WGS84_RADIUS,
    p.z * WGS84_RADIUS,
  ]
}

/**
 * Apply a 2D NDC offset (shiftX, shiftY) to a column-major 4x4 projection or
 * viewProjection matrix so Earth centers beside the sidebar without distorting perspective.
 */
export function applyNdcShift(matrix: Float32Array, shiftX: number, shiftY: number): Float32Array {
  const out = new Float32Array(matrix)
  for (let col = 0; col < 4; col++) {
    out[col * 4 + 0] += shiftX * out[col * 4 + 3]
    out[col * 4 + 1] += shiftY * out[col * 4 + 3]
  }
  return out
}

export type ScreenProjection = {
  x: number
  y: number
  ndcZ: number
  w: number
}

/** Project a WGS84 ECEF point (meters) through a column-major viewProjection matrix to CSS pixels. */
export function projectEcef(
  vp: Float32Array,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
): ScreenProjection | null {
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12]
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13]
  const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14]
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]
  if (cw <= 0) return null
  const ndcX = cx / cw
  const ndcY = cy / cw
  const ndcZ = cz / cw
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (0.5 - ndcY * 0.5) * height,
    ndcZ,
    w: cw,
  }
}

/**
 * Test whether the segment from camera `eye` to ECEF target `p` is occluded by
 * the WGS84 Earth sphere (slightly inset at 0.992 * R to avoid grazing self-occlusion).
 */
export function isOccludedByEarth(
  eye: readonly [number, number, number],
  p: readonly [number, number, number],
  radius = WGS84_RADIUS * 0.992,
): boolean {
  const dx = p[0] - eye[0]
  const dy = p[1] - eye[1]
  const dz = p[2] - eye[2]
  const len2 = dx * dx + dy * dy + dz * dz
  if (len2 < 1) return false
  const t = -(eye[0] * dx + eye[1] * dy + eye[2] * dz) / len2
  if (t <= 0 || t >= 1) return false
  const cx = eye[0] + t * dx
  const cy = eye[1] + t * dy
  const cz = eye[2] + t * dz
  return cx * cx + cy * cy + cz * cz < radius * radius
}
