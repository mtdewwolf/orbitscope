import { WGS84_RADIUS } from './cesiumMath.ts'

const WGS84_B = 6356752.314245179
const WGS84_E2 = 1 - (WGS84_B * WGS84_B) / (WGS84_RADIUS * WGS84_RADIUS)
const MAX_MERCATOR_LAT = (85.05112878 * Math.PI) / 180

export type TileCoord = { z: number; x: number; y: number; key: string }

export type TileBounds = {
  west: number
  east: number
  north: number
  south: number
}

export type TileMesh = {
  vertices: Float32Array // stride 10 floats: pos(3), normal(3), tileUv(2), globeUv(2)
  indices: Uint16Array
}

/** Choose Web Mercator tile zoom level from camera range (meters). Returns 0 when global 4K texture suffices. */
export function tileZoomForRange(rangeMeters: number): number {
  if (rangeMeters > 1.35e7) return 0
  if (rangeMeters > 7.2e6) return 2
  if (rangeMeters > 3.6e6) return 3
  if (rangeMeters > 1.8e6) return 4
  if (rangeMeters > 9.0e5) return 5
  if (rangeMeters > 4.5e5) return 6
  if (rangeMeters > 2.2e5) return 7
  if (rangeMeters > 1.1e5) return 8
  if (rangeMeters > 5.5e4) return 9
  if (rangeMeters > 2.8e4) return 10
  return 11
}

export function latLonToTile(latRad: number, lonRad: number, z: number): { x: number; y: number } {
  const n = 1 << z
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, latRad))
  const normX = (((lonRad / Math.PI + 1) * 0.5) % 1 + 1) % 1
  const x = Math.min(n - 1, Math.floor(normX * n))
  const mercY = Math.log(Math.tan(Math.PI / 4 + clampedLat / 2))
  const normY = (1 - mercY / Math.PI) * 0.5
  const y = Math.max(0, Math.min(n - 1, Math.floor(normY * n)))
  return { x, y }
}

export function tileBoundsRad(z: number, x: number, y: number): TileBounds {
  const n = 1 << z
  const west = (x / n) * 2 * Math.PI - Math.PI
  const east = ((x + 1) / n) * 2 * Math.PI - Math.PI
  const north = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)))
  const south = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n)))
  return { west, east, north, south }
}

export function visibleTiles(
  camLonRad: number,
  camLatRad: number,
  rangeMeters: number,
  z: number,
): TileCoord[] {
  if (z < 2) return []
  const n = 1 << z
  const center = latLonToTile(camLatRad, camLonRad, z)
  // Radius in tiles based on camera altitude vs tile width
  const spanRad = Math.min(Math.PI * 0.48, Math.max(0.01, (rangeMeters / WGS84_RADIUS) * 0.78))
  const tileWidthRad = (2 * Math.PI) / n
  const rx = Math.max(1, Math.min(3, Math.ceil(spanRad / tileWidthRad)))
  const ry = Math.max(1, Math.min(2, Math.ceil(spanRad / tileWidthRad)))

  const list: Array<TileCoord & { dist2: number }> = []
  const seen = new Set<string>()
  for (let dy = -ry; dy <= ry; dy++) {
    const ty = center.y + dy
    if (ty < 0 || ty >= n) continue
    for (let dx = -rx; dx <= rx; dx++) {
      const tx = ((center.x + dx) % n + n) % n
      const key = `${z}/${tx}/${ty}`
      if (seen.has(key)) continue
      seen.add(key)
      list.push({ z, x: tx, y: ty, key, dist2: dx * dx + dy * dy })
    }
  }
  list.sort((a, b) => a.dist2 - b.dist2)
  return list.slice(0, 28)
}

function wgs84Surface(lon: number, lat: number): [number, number, number, number, number, number] {
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const sinLon = Math.sin(lon)
  const cosLon = Math.cos(lon)
  const N = WGS84_RADIUS / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
  const x = N * cosLat * cosLon
  const y = N * cosLat * sinLon
  const z = N * (1 - WGS84_E2) * sinLat
  // Outward geodetic surface normal
  const nx = cosLat * cosLon
  const ny = cosLat * sinLon
  const nz = sinLat
  return [x, y, z, nx, ny, nz]
}

/** Build a curved WGS84 ellipsoid patch mesh for Web Mercator tile (z, x, y). */
export function buildTilePatchGeometry(z: number, x: number, y: number, grid = 8): TileMesh {
  const { west, east, north, south } = tileBoundsRad(z, x, y)
  const n = 1 << z
  const cols = grid + 1
  const vertices = new Float32Array(cols * cols * 10)
  const indices = new Uint16Array(grid * grid * 6)

  let vi = 0
  for (let r = 0; r <= grid; r++) {
    const v = r / grid
    // Interpolate in Web Mercator Y so tile UV matches Mercator imagery exactly
    const mercY = Math.PI * (1 - (2 * (y + v)) / n)
    const lat = r === 0 ? north : r === grid ? south : Math.atan(Math.sinh(mercY))
    const globeV = 0.5 - lat / Math.PI
    for (let c = 0; c <= grid; c++) {
      const u = c / grid
      const lon = west + (east - west) * u
      const globeU = (lon + Math.PI) / (2 * Math.PI)
      const [px, py, pz, nx, ny, nz] = wgs84Surface(lon, lat)
      vertices[vi++] = px
      vertices[vi++] = py
      vertices[vi++] = pz
      vertices[vi++] = nx
      vertices[vi++] = ny
      vertices[vi++] = nz
      vertices[vi++] = u
      vertices[vi++] = v
      vertices[vi++] = globeU
      vertices[vi++] = globeV
    }
  }

  let ii = 0
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const a = r * cols + c
      const b = a + 1
      const d = (r + 1) * cols + c
      const e = d + 1
      // CCW winding when viewed from outside the globe
      indices[ii++] = a
      indices[ii++] = d
      indices[ii++] = b
      indices[ii++] = b
      indices[ii++] = d
      indices[ii++] = e
    }
  }

  return { vertices, indices }
}

type CachedTile = {
  key: string
  z: number
  x: number
  y: number
  status: 'loading' | 'ready' | 'failed'
  texture: WebGLTexture | null
  vbo: WebGLBuffer | null
  ibo: WebGLBuffer | null
  indexCount: number
  lastUsed: number
  loadedAt: number
}

export type RenderableTile = {
  texture: WebGLTexture
  vbo: WebGLBuffer
  ibo: WebGLBuffer
  indexCount: number
  alpha: number
  z: number
}

const TILE_PROVIDERS = [
  (z: number, x: number, y: number) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  (z: number, x: number, y: number) =>
    `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`,
]

export class EarthTileManager {
  private gl: WebGLRenderingContext
  private onUpdate: () => void
  private cache = new Map<string, CachedTile>()
  private inFlight = 0
  private maxConcurrent = 6
  private maxCache = 120
  private disposed = false
  private frameCounter = 0

  constructor(gl: WebGLRenderingContext, onUpdate: () => void) {
    this.gl = gl
    this.onUpdate = onUpdate
  }

  /** Request tiles for the current view and return all ready patches (using parent fallback while streaming). */
  collect(
    camLonRad: number,
    camLatRad: number,
    rangeMeters: number,
    nowMs: number,
  ): { tiles: RenderableTile[]; zoom: number; loading: boolean } {
    this.frameCounter++
    const zoom = tileZoomForRange(rangeMeters)
    if (zoom < 2) return { tiles: [], zoom: 0, loading: false }

    const wanted = visibleTiles(camLonRad, camLatRad, rangeMeters, zoom)
    const ready: RenderableTile[] = []
    const addedKeys = new Set<string>()
    let loading = false

    for (const coord of wanted) {
      const entry = this.touchOrLoad(coord)
      if (entry.status === 'ready' && entry.texture && entry.vbo && entry.ibo) {
        const fade = Math.min(1, (nowMs - entry.loadedAt) / 220)
        ready.push({
          texture: entry.texture,
          vbo: entry.vbo,
          ibo: entry.ibo,
          indexCount: entry.indexCount,
          alpha: fade,
          z: entry.z,
        })
        addedKeys.add(entry.key)
        if (fade < 1) loading = true
      } else {
        if (entry.status === 'loading') loading = true
        // Fall back to an already-loaded parent tile so zooming stays crisp without holes
        let pz = coord.z - 1
        let px = coord.x >> 1
        let py = coord.y >> 1
        while (pz >= 2) {
          const pKey = `${pz}/${px}/${py}`
          const parent = this.cache.get(pKey)
          if (parent && parent.status === 'ready' && parent.texture && parent.vbo && parent.ibo) {
            parent.lastUsed = this.frameCounter
            if (!addedKeys.has(pKey)) {
              addedKeys.add(pKey)
              ready.push({
                texture: parent.texture,
                vbo: parent.vbo,
                ibo: parent.ibo,
                indexCount: parent.indexCount,
                alpha: 1,
                z: parent.z,
              })
            }
            break
          }
          pz--
          px >>= 1
          py >>= 1
        }
      }
    }

    // Draw coarser fallback tiles first, finer tiles on top
    ready.sort((a, b) => a.z - b.z)
    this.evictIfNeeded()
    return { tiles: ready, zoom, loading }
  }

  private touchOrLoad(coord: TileCoord): CachedTile {
    const existing = this.cache.get(coord.key)
    if (existing) {
      existing.lastUsed = this.frameCounter
      return existing
    }
    const entry: CachedTile = {
      key: coord.key,
      z: coord.z,
      x: coord.x,
      y: coord.y,
      status: 'loading',
      texture: null,
      vbo: null,
      ibo: null,
      indexCount: 0,
      lastUsed: this.frameCounter,
      loadedAt: 0,
    }
    if (this.inFlight >= this.maxConcurrent) {
      return entry
    }
    this.cache.set(coord.key, entry)
    this.fetchTile(entry, 0)
    return entry
  }

  private fetchTile(entry: CachedTile, providerIdx: number) {
    if (this.disposed) return
    if (providerIdx >= TILE_PROVIDERS.length) {
      entry.status = 'failed'
      return
    }
    this.inFlight++
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      this.inFlight = Math.max(0, this.inFlight - 1)
      if (this.disposed || this.cache.get(entry.key) !== entry) return
      const gl = this.gl
      const tex = gl.createTexture()
      const vbo = gl.createBuffer()
      const ibo = gl.createBuffer()
      if (!tex || !vbo || !ibo) {
        entry.status = 'failed'
        return
      }
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

      const mesh = buildTilePatchGeometry(entry.z, entry.x, entry.y, entry.z <= 4 ? 10 : 6)
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)

      entry.texture = tex
      entry.vbo = vbo
      entry.ibo = ibo
      entry.indexCount = mesh.indices.length
      entry.status = 'ready'
      entry.loadedAt = performance.now()
      this.onUpdate()
    }
    img.onerror = () => {
      this.inFlight = Math.max(0, this.inFlight - 1)
      if (this.disposed || this.cache.get(entry.key) !== entry) return
      this.fetchTile(entry, providerIdx + 1)
    }
    img.src = TILE_PROVIDERS[providerIdx](entry.z, entry.x, entry.y)
  }

  private evictIfNeeded() {
    if (this.cache.size <= this.maxCache) return
    const candidates = [...this.cache.values()]
      .filter((t) => t.status !== 'loading')
      .sort((a, b) => a.lastUsed - b.lastUsed)
    const removeCount = this.cache.size - this.maxCache
    for (let i = 0; i < removeCount && i < candidates.length; i++) {
      this.deleteEntry(candidates[i])
      this.cache.delete(candidates[i].key)
    }
  }

  private deleteEntry(t: CachedTile) {
    if (t.texture) this.gl.deleteTexture(t.texture)
    if (t.vbo) this.gl.deleteBuffer(t.vbo)
    if (t.ibo) this.gl.deleteBuffer(t.ibo)
    t.texture = null
    t.vbo = null
    t.ibo = null
  }

  dispose() {
    this.disposed = true
    for (const t of this.cache.values()) this.deleteEntry(t)
    this.cache.clear()
  }
}
