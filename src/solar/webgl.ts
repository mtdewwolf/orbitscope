import type { Point3 } from './dynamics.ts'

export type Vec3 = [number, number, number]

export function perspectiveMat4(
  fovY: number,
  aspect: number,
  near: number,
  far: number,
): Float32Array {
  const f = 1 / Math.tan(fovY / 2)
  const nf = 1 / (near - far)
  const out = new Float32Array(16)
  out[0] = f / aspect
  out[5] = f
  out[10] = (far + near) * nf
  out[11] = -1
  out[14] = 2 * far * near * nf
  return out
}

export function lookAtMat4(eye: Vec3, target: Vec3, up: Vec3): Float32Array {
  let zx = eye[0] - target[0]
  let zy = eye[1] - target[1]
  let zz = eye[2] - target[2]
  let len = Math.hypot(zx, zy, zz) || 1
  zx /= len
  zy /= len
  zz /= len

  let xx = up[1] * zz - up[2] * zy
  let xy = up[2] * zx - up[0] * zz
  let xz = up[0] * zy - up[1] * zx
  len = Math.hypot(xx, xy, xz)
  if (len < 1e-6) {
    xx = 1
    xy = 0
    xz = 0
  } else {
    xx /= len
    xy /= len
    xz /= len
  }

  const yx = zy * xz - zz * xy
  const yy = zz * xx - zx * xz
  const yz = zx * xy - zy * xx

  const out = new Float32Array(16)
  out[0] = xx
  out[1] = yx
  out[2] = zx
  out[3] = 0
  out[4] = xy
  out[5] = yy
  out[6] = zy
  out[7] = 0
  out[8] = xz
  out[9] = yz
  out[10] = zz
  out[11] = 0
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2])
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2])
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2])
  out[15] = 1
  return out
}

export function multiplyMat4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16)
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4]
    const b1 = b[col * 4 + 1]
    const b2 = b[col * 4 + 2]
    const b3 = b[col * 4 + 3]
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3
  }
  return out
}

export function projectSolarPoint(
  vp: Float32Array,
  p: Vec3,
  width: number,
  height: number,
): { x: number; y: number; depth: number; w: number } | null {
  const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]
  const cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]
  const cz = vp[2] * p[0] + vp[6] * p[1] + vp[10] * p[2] + vp[14]
  const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15]
  if (cw <= 0.001) return null
  const ndcX = cx / cw
  const ndcY = cy / cw
  const ndcZ = cz / cw
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (0.5 - ndcY * 0.5) * height,
    depth: ndcZ,
    w: cw,
  }
}

/**
 * Convert an ecliptic J2000 Point3 (x, y in ecliptic plane, z ecliptic north)
 * into Solar WebGL world coordinates (Y-up: wx = x, wy = z, wz = -y) with
 * logarithmic or linear radial scaling.
 */
export function mapSolarWorld(
  p: Point3,
  reference: number,
  linear: boolean,
  webb: boolean,
  worldScale: number,
): Vec3 {
  const d = Math.hypot(p.x, p.y, p.z)
  if (!d) return [0, 0, 0]
  const scaled = webb ? d : linear ? d / reference : Math.log1p((4 * d) / reference)
  const k = (scaled * worldScale) / d
  return [p.x * k, p.z * k, -p.y * k]
}

export type SphereMesh = {
  vertices: Float32Array // stride 8: pos(3), normal(3), uv(2)
  indices: Uint16Array
}

export function buildSphereMesh(latSegments = 24, lonSegments = 36): SphereMesh {
  const verts: number[] = []
  const idx: number[] = []
  for (let lat = 0; lat <= latSegments; lat++) {
    const v = lat / latSegments
    const theta = v * Math.PI
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    for (let lon = 0; lon <= lonSegments; lon++) {
      const u = lon / lonSegments
      const phi = u * Math.PI * 2
      const x = sinT * Math.cos(phi)
      const y = cosT
      const z = sinT * Math.sin(phi)
      verts.push(x, y, z, x, y, z, 1 - u, v)
    }
  }
  const stride = lonSegments + 1
  for (let lat = 0; lat < latSegments; lat++) {
    for (let lon = 0; lon < lonSegments; lon++) {
      const a = lat * stride + lon
      const b = a + stride
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(idx) }
}

export function buildRingMesh(
  innerR = 1.35,
  outerR = 2.45,
  segments = 72,
): { vertices: Float32Array; indices: Uint16Array } {
  const verts: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    verts.push(c * innerR, 0, s * innerR, 0, i / segments)
    verts.push(c * outerR, 0, s * outerR, 1, i / segments)
  }
  for (let i = 0; i < segments; i++) {
    const k = i * 2
    idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(idx) }
}

/** Generate deterministic 3D starfield (x, y, z, brightness, warmth). */
export function buildSolarStars(count = 3000, seed = 42): Float32Array {
  let s = seed >>> 0
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0xffffffff
  }
  const out = new Float32Array(count * 5)
  for (let i = 0; i < count; i++) {
    // 25% concentrated subtly near the galactic band for richer cosmic depth
    const galactic = i < count * 0.25
    const u = rand()
    const v = rand()
    const theta = u * Math.PI * 2
    let z = galactic ? (rand() + rand() + rand() - 1.5) * 0.28 : 2 * v - 1
    z = Math.max(-0.999, Math.min(0.999, z))
    const r = Math.sqrt(1 - z * z)
    let x = r * Math.cos(theta)
    let y = z
    let zz = r * Math.sin(theta)
    if (galactic) {
      // Tilt galactic plane by ~60°
      const c = Math.cos(1.05)
      const sn = Math.sin(1.05)
      const ny = y * c - zz * sn
      const nz = y * sn + zz * c
      y = ny
      zz = nz
    }
    const brightness = 0.28 + Math.pow(rand(), 2.2) * 0.72
    const warmth = rand()
    out[i * 5] = x
    out[i * 5 + 1] = y
    out[i * 5 + 2] = zz
    out[i * 5 + 3] = brightness
    out[i * 5 + 4] = warmth
  }
  return out
}
