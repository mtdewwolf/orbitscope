import { belts, beam, useReports } from './universe/reports'
import { sample, type Flight, type TrackPoint } from './universe/flight'
import { useNavigation } from './universe/Navigation'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useAurora } from './observatory/aurora'
import { gstime } from 'satellite.js'
import { ObjectIcon } from './ObjectIcon'
import { orbitField, type Field } from './orbitField'
import {
  displayPosition,
  kind,
  position,
  orbit,
  deg,
  type Point,
  type Body,
  type Entry,
  type Track,
} from './orbits'
import { eclipticToEci, outerShellRadius, webbRotatingToEci, type DataLayers } from './layers'
import {
  applyNdcShift,
  eciToEcefMeters,
  isOccludedByEarth,
  julianDate,
  loadCesiumEngine,
  projectEcef,
  WGS84_RADIUS,
  type CameraFrame,
  type CesiumEngine,
} from './cesiumEngine'
import type { Catalog } from './solar/catalog'
import { days, elements, state, sun, type Point3, type SolarObject } from './solar/dynamics'
import { drawObject, loadSprites } from './solar/paint'
import { l2, webb, webbState, webbTrail, type WebbTrack } from './solar/webb'
import {
  deepSpaceDefaultObjects,
  deepSpaceState,
  isDeepSpaceId,
  type DeepSpaceCatalog,
} from './solar/deepspace'
import { EarthTileManager } from './earthTiles'
import { observerFootprintRing, type ObserverLocation } from './passes'
import type { LaunchPin } from './launches/data'

export type { LaunchPin }
export type Layers = {
  paths: boolean
  labels: boolean
  clouds: boolean
  lights: boolean
  realScale: boolean
  graticule?: boolean
  hdTiles?: boolean
  aurora?: boolean
}
export type SceneObject = Body & Track
export type SolarOverlay = {
  catalog: Catalog | null
  dataLayers: DataLayers
  webbTrack?: WebbTrack | null
  deepSpace?: DeepSpaceCatalog | null
  extraSolar?: SolarObject[]
}
export type CameraControls = {
  zoom: (factor: number) => void
  reset: () => void
  focus: (id: number) => void
  focusSite: (lat: number, lon: number, range?: number) => void
  focusSolar: (id: string) => void
}
type Props = {
  site?: { point: { lat: number; lon: number } | null; label: string }
  observer?: ObserverLocation | null
  showObserver?: boolean
  fields?: Field[]
  launchPins?: LaunchPin[]
  flight?: Flight
  launchEpoch?: number
  selectedLaunchId?: string
  selectLaunch?: (id: string) => void
  solarOverlay?: SolarOverlay
  selectedSolarId?: string
  selectSolar?: (obj: SolarObject) => void
  items: SceneObject[]
  selected: number
  time: number
  layers: Layers
  camera: RefObject<CameraControls | null>
  select: (id: number) => void
}

type CamState = {
  lon: number
  lat: number
  heading: number
  pitch: number
  range: number
}

const FOV_Y = 46 * deg
const MIN_RANGE = 18e3
const DEFAULT_RANGE = 2.55e7
const MIN_PITCH = -90 * deg
const MAX_PITCH = -18 * deg

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
const wrapLon = (lon: number) =>
  ((((lon + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = hex.replace('#', '')
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha]
}

// --- WebGL Shaders for CesiumRS WGS84 Globe, Atmosphere, Stars, Orbits & SGP4 Points ---

const GLOBE_VS = `
attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_uv;
uniform mat4 u_viewProjection;
uniform float u_scale;
varying vec3 v_normal;
varying vec3 v_position;
varying vec2 v_uv;
void main() {
  vec3 p = a_position * u_scale;
  v_normal = a_normal;
  v_position = p;
  v_uv = a_uv;
  gl_Position = u_viewProjection * vec4(p, 1.0);
}`

const GLOBE_FS = `
precision highp float;
uniform sampler2D u_day;
uniform sampler2D u_night;
uniform sampler2D u_cloud;
uniform sampler2D u_aurora;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform float u_clouds;
uniform float u_lights;
varying vec3 v_normal;
varying vec3 v_position;
varying vec2 v_uv;
void main() {
  vec3 n = normalize(v_normal);
  vec3 toEye = normalize(u_eye - v_position);
  float facing = max(dot(n, toEye), 0.0);
  vec3 dayTex = texture2D(u_day, v_uv).rgb;
  vec3 nightTex = texture2D(u_night, v_uv).rgb;
  float cloudRaw = texture2D(u_cloud, v_uv).r;
  float cloudAlpha = u_clouds * clamp(cloudRaw * 1.15, 0.0, 0.92);

  float sunDot = dot(n, u_sun);
  float dayFactor = smoothstep(-0.14, 0.22, sunDot);
  float diffuse = max(sunDot, 0.0);

  // Ocean detection for subtle specular sunlight glint
  float ocean = clamp((dayTex.b - dayTex.r - 0.05) * 4.0, 0.0, 1.0) * (1.0 - cloudAlpha);
  vec3 halfVec = normalize(u_sun + toEye);
  float spec = pow(max(dot(n, halfVec), 0.0), 32.0) * ocean * dayFactor * 0.35;

  float lit = mix(0.92, 0.065 + dayFactor * (0.48 + 0.62 * diffuse), u_lights);
  vec3 surface = mix(dayTex * lit + vec3(0.75, 0.88, 1.0) * spec * u_lights, vec3(0.92, 0.96, 1.0) * max(lit, 0.08), cloudAlpha);

  // Warm city lights on the night hemisphere
  float nightMask = (1.0 - dayFactor) * u_lights * (1.0 - cloudAlpha * 0.62);
  vec3 cities = max(nightTex - vec3(0.06), vec3(0.0)) * vec3(1.55, 1.12, 0.62) * nightMask;

  // Atmospheric Rayleigh limb rim
  float rim = pow(1.0 - facing, 2.8);
  float rimLit = mix(0.65, 0.22 + 0.85 * dayFactor, u_lights);
  vec3 atmo = vec3(0.28, 0.62, 1.0) * rim * rimLit * 0.78;

  vec3 color = surface + cities + atmo + texture2D(u_aurora, v_uv).rgb;
  gl_FragColor = vec4(color, 1.0);
}`

const TILE_VS = `
attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_uv;
attribute vec2 a_globeUv;
uniform mat4 u_viewProjection;
varying vec3 v_normal;
varying vec3 v_position;
varying vec2 v_uv;
varying vec2 v_globeUv;
void main() {
  v_normal = a_normal;
  v_position = a_position;
  v_uv = a_uv;
  v_globeUv = a_globeUv;
  gl_Position = u_viewProjection * vec4(a_position * 1.00018, 1.0);
}`

const TILE_FS = `
precision highp float;
uniform sampler2D u_tile;
uniform sampler2D u_night;
uniform sampler2D u_cloud;
uniform sampler2D u_aurora;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform float u_clouds;
uniform float u_lights;
uniform float u_alpha;
varying vec3 v_normal;
varying vec3 v_position;
varying vec2 v_uv;
varying vec2 v_globeUv;
void main() {
  vec3 n = normalize(v_normal);
  vec3 toEye = normalize(u_eye - v_position);
  float facing = max(dot(n, toEye), 0.0);
  vec3 dayTex = texture2D(u_tile, v_uv).rgb;
  vec3 nightTex = texture2D(u_night, v_globeUv).rgb;
  float cloudRaw = texture2D(u_cloud, v_globeUv).r;
  // Fade global cloud map gently at close zoom so crisp ground detail remains readable
  float cloudAlpha = u_clouds * clamp(cloudRaw * 0.72, 0.0, 0.55);

  float sunDot = dot(n, u_sun);
  float dayFactor = smoothstep(-0.14, 0.22, sunDot);
  float diffuse = max(sunDot, 0.0);
  float lit = mix(0.95, 0.08 + dayFactor * (0.50 + 0.60 * diffuse), u_lights);
  vec3 surface = mix(dayTex * lit, vec3(0.92, 0.96, 1.0) * max(lit, 0.09), cloudAlpha);

  float nightMask = (1.0 - dayFactor) * u_lights * (1.0 - cloudAlpha * 0.55);
  vec3 cities = max(nightTex - vec3(0.06), vec3(0.0)) * vec3(1.55, 1.12, 0.62) * nightMask;

  float rim = pow(1.0 - facing, 2.8);
  float rimLit = mix(0.65, 0.22 + 0.85 * dayFactor, u_lights);
  vec3 atmo = vec3(0.28, 0.62, 1.0) * rim * rimLit * 0.72;

  gl_FragColor = vec4(surface + cities + atmo + texture2D(u_aurora, v_globeUv).rgb, u_alpha);
}`

const HALO_FS = `
precision highp float;
uniform vec3 u_eye;
uniform vec3 u_sun;
uniform float u_lights;
varying vec3 v_normal;
varying vec3 v_position;
varying vec2 v_uv;
void main() {
  vec3 n = normalize(v_normal);
  vec3 toEye = normalize(u_eye - v_position);
  float edge = clamp(-dot(n, toEye) / 0.34, 0.0, 1.0);
  float sunSide = mix(0.75, 0.28 + 0.78 * smoothstep(-0.25, 0.35, dot(n, u_sun)), u_lights);
  float glow = pow(edge, 2.3) * 0.72 * sunSide;
  gl_FragColor = vec4(vec3(0.26, 0.62, 1.0) * glow, glow);
}`

const LINE_VS = `
attribute vec3 a_position;
uniform mat4 u_viewProjection;
uniform float u_scale;
uniform float u_pointSize;
void main() {
  gl_Position = u_viewProjection * vec4(a_position * u_scale, 1.0);
  gl_PointSize = u_pointSize;
}`

const LINE_FS = `
precision mediump float;
uniform vec4 u_color;
uniform float u_round;
void main() {
  if (u_round > 0.5) {
    float r = length(gl_PointCoord - vec2(0.5));
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.14, r);
    gl_FragColor = vec4(u_color.rgb, u_color.a * soft);
    return;
  }
  gl_FragColor = u_color;
}`

const STAR_VS = `
attribute vec4 a_star;
uniform mat4 u_view;
uniform mat4 u_projection;
uniform float u_pixelRatio;
varying float v_brightness;
void main() {
  vec3 dir = mat3(u_view[0].xyz, u_view[1].xyz, u_view[2].xyz) * a_star.xyz;
  gl_Position = u_projection * vec4(dir, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
  gl_PointSize = (1.1 + a_star.w * 1.7) * u_pixelRatio;
  v_brightness = a_star.w;
}`

const STAR_FS = `
precision mediump float;
varying float v_brightness;
void main() {
  float r = length(gl_PointCoord - vec2(0.5));
  if (r > 0.5) discard;
  float alpha = smoothstep(0.5, 0.1, r);
  gl_FragColor = vec4(vec3(0.84, 0.91, 1.0) * v_brightness, alpha);
}`

type Program = {
  program: WebGLProgram
  attrib: (name: string) => number
  uniform: (name: string) => WebGLUniformLocation | null
}

function makeProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): Program {
  const program = gl.createProgram()!
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vsSrc],
    [gl.FRAGMENT_SHADER, fsSrc],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`WebGL shader error: ${gl.getShaderInfoLog(shader)}`)
    }
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`WebGL link error: ${gl.getProgramInfoLog(program)}`)
  }
  const uniforms = new Map<string, WebGLUniformLocation | null>()
  return {
    program,
    attrib: (name) => gl.getAttribLocation(program, name),
    uniform: (name) => {
      if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name))
      return uniforms.get(name)!
    },
  }
}

function createPlaceholderTexture(
  gl: WebGLRenderingContext,
  rgba: [number, number, number, number],
): WebGLTexture {
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba))
  return tex
}

async function uploadImageTexture(
  gl: WebGLRenderingContext,
  tex: WebGLTexture,
  url: string,
): Promise<boolean> {
  try {
    const res = await fetch(url)
    if (!res.ok) return false
    const blob = await res.blob()
    const bitmap = await createImageBitmap(blob)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bitmap)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
    if (aniso) {
      gl.texParameterf(
        gl.TEXTURE_2D,
        aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
      )
    }
    bitmap.close()
    return true
  } catch {
    return false
  }
}

function solarOverlayBodies(overlay?: SolarOverlay): SolarObject[] {
  if (!overlay?.catalog) return []
  const { catalog, dataLayers, extraSolar = [] } = overlay
  const out: SolarObject[] = []
  const seen = new Set<string>()
  const push = (obj?: SolarObject) => {
    if (!obj || seen.has(obj.id)) return
    seen.add(obj.id)
    out.push(obj)
  }
  if (dataLayers.moons) push(catalog.moons.find((m) => m.parent === 'Earth'))
  if (dataLayers.jwst) push(webb)
  if (dataLayers.deepspace) {
    for (const m of deepSpaceDefaultObjects()) push(m)
  }
  if (dataLayers.planets) {
    push(sun)
    for (const planet of catalog.planets) if (planet.name !== 'Earth') push(planet)
  }
  if (dataLayers.dwarfs) {
    for (const dwarf of catalog.dwarfs) push(dwarf)
  }
  if (dataLayers.asteroids) {
    push(catalog.map.get('a4'))
    for (const obj of extraSolar) if (obj.kind === 'Asteroid') push(obj)
  }
  if (dataLayers.comets) {
    push(catalog.comets.find((o) => o.name.startsWith('12P/')))
    push(catalog.comets.find((o) => o.name.startsWith('1P/')))
    for (const obj of extraSolar) if (obj.kind === 'Comet') push(obj)
  }
  if (dataLayers.dwarfs) {
    for (const obj of extraSolar) if (obj.kind === 'Dwarf planet') push(obj)
  }
  return out
}

const solarSizes: Record<string, number> = {
  Sun: 17,
  Mercury: 4.5,
  Venus: 6.5,
  Mars: 5.5,
  Jupiter: 12,
  Saturn: 10,
  Uranus: 8,
  Neptune: 8,
  Pluto: 4.5,
  Moon: 9,
}

function earthHelioAt(catalog: Catalog, tDays: number): Point3 {
  const earthObj = catalog.map.get('Earth')
  return earthObj ? state(elements(earthObj, tDays)).point : { x: 1, y: 0, z: 0 }
}

function solarBodyDisplayPoint(
  obj: SolarObject,
  catalog: Catalog,
  tDays: number,
  time: number,
  realScale: boolean,
  earthHelio: Point3,
  webbTrack?: WebbTrack | null,
  deepSpace?: DeepSpaceCatalog | null,
): Point | null {
  if (obj.kind === 'Spacecraft') {
    if (isDeepSpaceId(obj.id)) {
      const mission = deepSpace?.missions.find((m) => m.id === obj.id)
      if (!mission) return null
      const st = deepSpaceState(mission, time, earthHelio)
      if (!st?.inRange) return null
      const relEcl = {
        x: st.point.x - earthHelio.x,
        y: st.point.y - earthHelio.y,
        z: st.point.z - earthHelio.z,
      }
      const distAu = Math.hypot(relEcl.x, relEcl.y, relEcl.z)
      if (!distAu) return null
      const eci = eclipticToEci(relEcl)
      const rad = outerShellRadius(distAu, realScale)
      const k = rad / distAu
      return { x: eci.x * k, y: eci.y * k, z: eci.z * k }
    }
    if (!webbTrack) return null
    const st = webbState(webbTrack, time)
    if (!st) return null
    return displayPosition(webbRotatingToEci(st.point, earthHelio), realScale)
  }
  if (obj.kind === 'Moon' && obj.parent === 'Earth') {
    const moonEcl = state(elements(obj, tDays)).point
    return displayPosition(eclipticToEci(moonEcl), realScale)
  }
  const helio = obj.kind === 'Star' ? { x: 0, y: 0, z: 0 } : state(elements(obj, tDays)).point
  const relEcl = {
    x: helio.x - earthHelio.x,
    y: helio.y - earthHelio.y,
    z: helio.z - earthHelio.z,
  }
  const distAu = Math.hypot(relEcl.x, relEcl.y, relEcl.z)
  if (!distAu) return null
  const eci = eclipticToEci(relEcl)
  const rad = outerShellRadius(distAu, realScale)
  const k = rad / distAu
  return { x: eci.x * k, y: eci.y * k, z: eci.z * k }
}

export function Globe(props: Props) {
  const forecast = useAurora(!!props.layers.aurora)
  const oval = useRef<Uint8Array | undefined>(undefined)
  oval.current = props.layers.aurora ? forecast.data : undefined
  const links = useReports('links', !!props.solarOverlay?.dataLayers.groundLinks)
  const fire = useReports('fire', !!props.solarOverlay?.dataLayers.showers)
  const observations = useRef({ links, fire })
  if (links !== observations.current.links || fire !== observations.current.fire)
    observations.current = { links, fire }
  const latest = useRef(props)
  latest.current = props
  const [engineReady, setEngineReady] = useState(false)
  const [glError, setGlError] = useState('')
  const [tileZoom, setTileZoom] = useState(0)
  const navigation = useNavigation()
  const pin = useRef<HTMLDivElement>(null)
  const observerPin = useRef<HTMLDivElement>(null)
  const tooltip = useRef<HTMLDivElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const glCanvas = useRef<HTMLCanvasElement>(null)
  const overlayCanvas = useRef<HTMLCanvasElement>(null)
  const markers = useRef(new Map<number, HTMLButtonElement>())
  const launchMarkers = useRef(new Map<string, HTMLButtonElement>())
  const solarMarkers = useRef(new Map<string, HTMLButtonElement>())

  const solarBodies = useMemo(
    () => solarOverlayBodies(props.solarOverlay),
    [props.solarOverlay?.catalog, props.solarOverlay?.dataLayers, props.solarOverlay?.extraSolar],
  )
  const solarBodiesRef = useRef(solarBodies)
  solarBodiesRef.current = solarBodies

  useEffect(() => {
    const host = scene.current!,
      canvas = glCanvas.current!,
      overlay = overlayCanvas.current!
    const ctx = overlay.getContext('2d')!
    const gl = (canvas.getContext('webgl2', { antialias: true, alpha: true }) ??
      canvas.getContext('webgl', { antialias: true, alpha: true })) as WebGLRenderingContext | null
    if (!gl) {
      setGlError('WebGL is unavailable in this browser.')
      return
    }
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
    if (!isWebGL2 && !gl.getExtension('OES_element_index_uint')) {
      setGlError('WebGL 32-bit index extension is unavailable.')
      return
    }

    let disposed = false
    let engine: CesiumEngine | null = null
    let w = 1,
      h = 1,
      dpr = 1,
      frameId = 0,
      dirty = true
    const flightPaths = new WeakMap<TrackPoint[], Float32Array>()
    const radiation = belts()
    let previousData: typeof observations.current | undefined
    let fireVertices = new Float32Array(0)
    let prev: Props | undefined
    let prevSolarBodies: SolarObject[] | undefined
    let lastFrame: CameraFrame | null = null
    let lastVp: Float32Array | null = null

    function initialCamera(): CamState {
      const { items, selected, time, site } = latest.current
      if (site?.point) {
        return {
          lon: site.point.lon * deg,
          lat: clamp(site.point.lat * deg, -1.4, 1.4),
          heading: 0,
          pitch: MIN_PITCH,
          range: 1.5e7,
        }
      }
      const activeObj = items.find((o) => o.id === selected && !o.hidden) ?? items[0]
      const p = activeObj && position(activeObj, time, false)
      if (p) {
        const gmst = gstime(new Date(time))
        const lon = wrapLon(Math.atan2(p.y, p.x) - gmst - 0.35)
        const lat = clamp(Math.atan2(p.z, Math.hypot(p.x, p.y)) * 0.65, -0.95, 0.95)
        return { lon, lat, heading: 0, pitch: MIN_PITCH, range: DEFAULT_RANGE }
      }
      return { lon: 22 * deg, lat: 24 * deg, heading: 0, pitch: MIN_PITCH, range: DEFAULT_RANGE }
    }

    let cam: CamState = initialCamera()
    const entry = navigation?.enter('earth')
    if (entry)
      cam = {
        ...cam,
        range: entry.value,
        lon: entry.angle?.az ?? cam.lon,
        lat: entry.angle?.tilt ?? cam.lat,
      }
    let flight: { from: CamState; to: CamState; start: number; duration: number } | null = null

    const globeProgram = makeProgram(gl, GLOBE_VS, GLOBE_FS)
    const tileProgram = makeProgram(gl, TILE_VS, TILE_FS)
    const haloProgram = makeProgram(gl, GLOBE_VS, HALO_FS)
    const lineProgram = makeProgram(gl, LINE_VS, LINE_FS)
    const starProgram = makeProgram(gl, STAR_VS, STAR_FS)
    const tileManager = new EarthTileManager(gl, () => {
      dirty = true
    })
    let lastReportedTileZoom = 0

    const dayTex = createPlaceholderTexture(gl, [18, 42, 82, 255])
    const nightTex = createPlaceholderTexture(gl, [0, 0, 0, 255])
    const cloudTex = createPlaceholderTexture(gl, [0, 0, 0, 255])
    const auroraTex = createPlaceholderTexture(gl, [0, 0, 0, 255])
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    let uploaded: Uint8Array | undefined
    function bindAurora(program: Program) {
      gl!.activeTexture(gl!.TEXTURE3)
      gl!.bindTexture(gl!.TEXTURE_2D, auroraTex)
      if (uploaded !== oval.current) {
        uploaded = oval.current
        gl!.texImage2D(
          gl!.TEXTURE_2D,
          0,
          gl!.RGBA,
          uploaded ? 360 : 1,
          uploaded ? 181 : 1,
          0,
          gl!.RGBA,
          gl!.UNSIGNED_BYTE,
          uploaded ?? new Uint8Array(4),
        )
      }
      gl!.uniform1i(program.uniform('u_aurora'), 3)
    }

    let globeVbo: WebGLBuffer | null = null
    let globeIbo: WebGLBuffer | null = null
    let globeCount = 0
    let graticuleVbo: WebGLBuffer | null = null
    let graticuleCount = 0
    let starVbo: WebGLBuffer | null = null
    let starCount = 0
    const dynamicVbo = gl.createBuffer()!
    const fieldVbo = gl.createBuffer()!

    const paths = new Map<number, { t: number; scale: boolean; points: Point[]; rec: Body['rec'] }>()
    const fieldWorkers = new Map<Entry[], ReturnType<typeof orbitField>>()
    let moonPathCache: { t: number; scale: boolean; points: Point[] } | null = null
    let beltEciCache: { t: number; points: Point3[] } | null = null

    loadCesiumEngine()
      .then((eng) => {
        if (disposed) return
        engine = eng
        const mesh = eng.globe(128, 256)
        globeVbo = gl.createBuffer()!
        gl.bindBuffer(gl.ARRAY_BUFFER, globeVbo)
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW)
        globeIbo = gl.createBuffer()!
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, globeIbo)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)
        globeCount = mesh.indices.length

        const grat = eng.graticule(15)
        graticuleVbo = gl.createBuffer()!
        gl.bindBuffer(gl.ARRAY_BUFFER, graticuleVbo)
        gl.bufferData(gl.ARRAY_BUFFER, grat, gl.STATIC_DRAW)
        graticuleCount = grat.length / 3

        const stars = eng.stars(2800, 7)
        starVbo = gl.createBuffer()!
        gl.bindBuffer(gl.ARRAY_BUFFER, starVbo)
        gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW)
        starCount = stars.length / 4

        setEngineReady(true)
        dirty = true
      })
      .catch((err) => {
        if (!disposed) setGlError('Could not initialize CesiumRS WASM: ' + String(err))
      })

    Promise.all([
      uploadImageTexture(gl, dayTex, '/textures/earth.jpg'),
      uploadImageTexture(gl, nightTex, '/textures/night.jpg'),
      uploadImageTexture(gl, cloudTex, '/textures/cloud.jpg'),
    ]).then(() => {
      dirty = true
    })

    loadSprites(() => {
      dirty = true
    })

    function maxRange() {
      return latest.current.layers.realScale ? 3.5e9 : 2.6e8
    }

    function flyTo(target: Partial<CamState>, duration = 680) {
      const from = { ...cam }
      const to: CamState = {
        lon: target.lon !== undefined ? from.lon + wrapLon(target.lon - from.lon) : from.lon,
        lat: clamp(target.lat ?? from.lat, -1.48, 1.48),
        heading:
          target.heading !== undefined
            ? from.heading + wrapLon(target.heading - from.heading)
            : from.heading,
        pitch: clamp(target.pitch ?? from.pitch, MIN_PITCH, MAX_PITCH),
        range: clamp(target.range ?? from.range, MIN_RANGE, maxRange()),
      }
      flight = { from, to, start: performance.now(), duration }
      dirty = true
    }

    function zoomBy(factor: number) {
      // factor > 1 zooms IN (smaller range), factor < 1 zooms OUT (larger range)
      if (
        !latest.current.site &&
        navigation?.move('earth', cam.range / factor, { az: cam.lon, tilt: cam.lat })
      )
        return
      cam = { ...cam, range: clamp(cam.range / factor, MIN_RANGE, maxRange()) }
      flight = null
      dirty = true
    }

    props.camera.current = {
      zoom: zoomBy,
      reset() {
        navigation?.move('earth', DEFAULT_RANGE)
        flyTo(initialCamera(), 700)
      },
      focus(id) {
        const { items, time, layers } = latest.current
        const obj = items.find((o) => o.id === id)
        const p = obj && position(obj, time, layers.realScale)
        if (!p) return
        const gmst = gstime(new Date(time))
        const radius = Math.hypot(p.x, p.y, p.z)
        flyTo({
          lon: wrapLon(Math.atan2(p.y, p.x) - gmst - 0.35),
          lat: clamp(Math.atan2(p.z, Math.hypot(p.x, p.y)) * 0.78, -1.4, 1.4),
          heading: 0,
          pitch: MIN_PITCH,
          range: clamp(radius * WGS84_RADIUS * 2.5, 4.5e6, maxRange()),
        })
      },
      focusSite(lat, lon, range = 3.2e6) {
        flyTo({
          lon: lon * deg,
          lat: clamp(lat * deg, -1.45, 1.45),
          heading: 0,
          pitch: -72 * deg,
          range,
        })
      },
      focusSolar(id) {
        const { solarOverlay, time, layers } = latest.current
        if (!solarOverlay?.catalog) return
        const obj = solarBodiesRef.current.find((b) => b.id === id)
        if (!obj) return
        const tDays = days(time)
        const earthHelio = earthHelioAt(solarOverlay.catalog, tDays)
        const p = solarBodyDisplayPoint(
          obj,
          solarOverlay.catalog,
          tDays,
          time,
          layers.realScale,
          earthHelio,
          solarOverlay.webbTrack,
          solarOverlay.deepSpace,
        )
        if (!p) return
        const gmst = gstime(new Date(time))
        const radius = Math.hypot(p.x, p.y, p.z)
        flyTo({
          lon: wrapLon(Math.atan2(p.y, p.x) - gmst - 0.25),
          lat: clamp(Math.atan2(p.z, Math.hypot(p.x, p.y)) * 0.75, -1.35, 1.35),
          heading: 0,
          pitch: MIN_PITCH,
          range: clamp(radius * WGS84_RADIUS * 2.7, 1.8e7, maxRange()),
        })
      },
    }

    function resize() {
      if (!host.isConnected) return
      w = Math.max(1, host.clientWidth)
      h = Math.max(1, host.clientHeight)
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      overlay.width = Math.round(w * dpr)
      overlay.height = Math.round(h * dpr)
      dirty = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()

    // --- Pointer & Gesture Input (Orbit, Right-drag/Shift-drag Tilt & Heading, Pinch & Wheel Zoom) ---
    const pointers = new Map<number, { x: number; y: number }>()
    let dragMode: 'orbit' | 'tilt' = 'orbit'
    let tap: { x: number; y: number; id: number } | undefined
    const tip = tooltip.current!
    let hovered: PointerEvent | undefined

    function hideTip() {
      hovered = undefined
      tip.hidden = true
      host.style.cursor = ''
    }
    function nearby(e: PointerEvent) {
      if (!fieldWorkers.size) return undefined
      const rect = host.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const radius = e.pointerType === 'touch' ? 10 : 6
      let best: { entry: Entry; distance: number } | undefined
      for (const worker of fieldWorkers.values()) {
        const match = worker.hit(x, y, radius)
        if (match && (!best || match.distance < best.distance)) best = match
      }
      return best?.entry
    }
    function hover(e: PointerEvent) {
      if (!fieldWorkers.size || e.pointerType === 'touch' || (e.target as Element).closest('button'))
        return hideTip()
      const entry = nearby(e)
      if (!entry) return hideTip()
      const rect = host.getBoundingClientRect()
      hovered = e
      tip.textContent = entry.OBJECT_NAME + ' · ' + kind(entry) + ' · ' + entry.NORAD_CAT_ID
      tip.hidden = false
      tip.style.left = clamp(e.clientX - rect.left + 14, 5, w - tip.offsetWidth - 5) + 'px'
      tip.style.top = Math.max(4, e.clientY - rect.top - tip.offsetHeight - 10) + 'px'
      host.style.cursor = 'pointer'
    }
    function dragStart(e: PointerEvent) {
      if ((e.target as Element).closest('button')) return
      hideTip()
      dragMode = e.button === 2 || e.shiftKey ? 'tilt' : 'orbit'
      const hit = !pointers.size && e.button === 0 && !e.shiftKey && nearby(e)
      tap = hit ? { x: e.clientX, y: e.clientY, id: hit.NORAD_CAT_ID } : undefined
      host.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      host.classList.add('dragging')
      flight = null
    }
    function drag(e: PointerEvent) {
      const old = pointers.get(e.pointerId)
      if (!old) return hover(e)
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 5) tap = undefined
      const x = e.clientX,
        y = e.clientY
      if (pointers.size === 1) {
        const dx = x - old.x,
          dy = y - old.y
        if (dragMode === 'tilt') {
          cam.heading = wrapLon(cam.heading - dx * 0.006)
          cam.pitch = clamp(cam.pitch - dy * 0.006, MIN_PITCH, MAX_PITCH)
        } else {
          // Scale angular speed naturally with camera altitude over the WGS84 ellipsoid
          const scale = clamp(cam.range / (WGS84_RADIUS * 3.4), 0.14, 1.5)
          const radPerPx = (2.4 * scale) / Math.max(240, Math.min(w, h))
          const ch = Math.cos(cam.heading),
            sh = Math.sin(cam.heading)
          const rx = dx * ch + dy * sh
          const ry = -dx * sh + dy * ch
          cam.lon = wrapLon(cam.lon - rx * radPerPx)
          cam.lat = clamp(cam.lat + ry * radPerPx, -1.48, 1.48)
        }
      } else {
        const other = [...pointers.values()].find((p) => p !== old)!
        const ratio =
          Math.hypot(x - other.x, y - other.y) /
          Math.max(1, Math.hypot(old.x - other.x, old.y - other.y))
        zoomBy(ratio)
        // Two-finger vertical drag smoothly tilts the horizon on touch devices
        const midDy = (y - old.y) * 0.5
        if (Math.abs(ratio - 1) < 0.03 && Math.abs(midDy) > 0.5) {
          cam.pitch = clamp(cam.pitch - midDy * 0.005, MIN_PITCH, MAX_PITCH)
        }
      }
      pointers.set(e.pointerId, { x, y })
      dirty = true
    }
    function dragEnd(e: PointerEvent) {
      if (!pointers.delete(e.pointerId)) return
      if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 5)
        latest.current.select(tap.id)
      tap = undefined
      if (!pointers.size) host.classList.remove('dragging')
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      zoomBy(Math.exp(-clamp(e.deltaY, -200, 200) * 0.0016))
    }
    function preventContext(e: MouseEvent) {
      e.preventDefault()
    }
    host.addEventListener('pointerdown', dragStart)
    host.addEventListener('pointermove', drag)
    host.addEventListener('pointerleave', hideTip)
    host.addEventListener('pointerup', dragEnd)
    host.addEventListener('lostpointercapture', dragEnd)
    host.addEventListener('wheel', wheel, { passive: false })
    host.addEventListener('contextmenu', preventContext)

    // --- WebGL Draw Helpers ---
    function drawGlobeMesh(
      p: Program,
      vp: Float32Array,
      eye: [number, number, number],
      sunDir: [number, number, number],
      scale: number,
      clouds: boolean,
      lights: boolean,
    ) {
      if (!globeVbo || !globeIbo || !globeCount) return
      gl!.useProgram(p.program)
      gl!.uniformMatrix4fv(p.uniform('u_viewProjection'), false, vp)
      gl!.uniform1f(p.uniform('u_scale'), scale)
      gl!.uniform3f(p.uniform('u_eye'), eye[0], eye[1], eye[2])
      gl!.uniform3f(p.uniform('u_sun'), sunDir[0], sunDir[1], sunDir[2])
      gl!.uniform1f(p.uniform('u_clouds'), clouds ? 1 : 0)
      gl!.uniform1f(p.uniform('u_lights'), lights ? 1 : 0)
      const uDay = p.uniform('u_day')
      if (uDay) {
        gl!.activeTexture(gl!.TEXTURE0)
        gl!.bindTexture(gl!.TEXTURE_2D, dayTex)
        gl!.uniform1i(uDay, 0)
        gl!.activeTexture(gl!.TEXTURE1)
        gl!.bindTexture(gl!.TEXTURE_2D, nightTex)
        gl!.uniform1i(p.uniform('u_night'), 1)
        gl!.activeTexture(gl!.TEXTURE2)
        gl!.bindTexture(gl!.TEXTURE_2D, cloudTex)
        gl!.uniform1i(p.uniform('u_cloud'), 2)
        bindAurora(p)
      }
      gl!.bindBuffer(gl!.ARRAY_BUFFER, globeVbo)
      const locs: number[] = []
      for (const [name, size, offset] of [
        ['a_position', 3, 0],
        ['a_normal', 3, 12],
        ['a_uv', 2, 24],
      ] as const) {
        const loc = p.attrib(name)
        if (loc >= 0) {
          gl!.enableVertexAttribArray(loc)
          gl!.vertexAttribPointer(loc, size, gl!.FLOAT, false, 32, offset)
          locs.push(loc)
        }
      }
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, globeIbo)
      gl!.drawElements(gl!.TRIANGLES, globeCount, gl!.UNSIGNED_INT, 0)
      for (const loc of locs) gl!.disableVertexAttribArray(loc)
    }

    function drawDynamicVertices(
      mode: number,
      data: Float32Array,
      vertexCount: number,
      vp: Float32Array,
      color: [number, number, number, number],
      pointSize = 1,
      round = false,
      vbo = dynamicVbo,
    ) {
      if (vertexCount <= 0) return
      const p = lineProgram
      gl!.useProgram(p.program)
      gl!.uniformMatrix4fv(p.uniform('u_viewProjection'), false, vp)
      gl!.uniform1f(p.uniform('u_scale'), 1)
      gl!.uniform1f(p.uniform('u_pointSize'), pointSize)
      gl!.uniform4fv(p.uniform('u_color'), color)
      gl!.uniform1f(p.uniform('u_round'), round ? 1 : 0)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, vbo)
      gl!.bufferData(gl!.ARRAY_BUFFER, data.subarray(0, vertexCount * 3), gl!.DYNAMIC_DRAW)
      const loc = p.attrib('a_position')
      gl!.enableVertexAttribArray(loc)
      gl!.vertexAttribPointer(loc, 3, gl!.FLOAT, false, 0, 0)
      gl!.drawArrays(mode, 0, vertexCount)
      gl!.disableVertexAttribArray(loc)
    }

    function render(now: number) {
      frameId = requestAnimationFrame(render)
      if (!engine) return
      const current = latest.current
      const activeSolarBodies = solarBodiesRef.current

      if (flight) {
        const t = clamp((now - flight.start) / flight.duration, 0, 1)
        const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
        cam = {
          lon: wrapLon(flight.from.lon + (flight.to.lon - flight.from.lon) * k),
          lat: flight.from.lat + (flight.to.lat - flight.from.lat) * k,
          heading: wrapLon(flight.from.heading + (flight.to.heading - flight.from.heading) * k),
          pitch: flight.from.pitch + (flight.to.pitch - flight.from.pitch) * k,
          range: Math.exp(
            Math.log(flight.from.range) + (Math.log(flight.to.range) - Math.log(flight.from.range)) * k,
          ),
        }
        navigation?.sync('earth', cam.range)
        if (t >= 1) flight = null
        dirty = true
      }

      if (
        !dirty &&
        prev &&
        uploaded === oval.current &&
        current.time === prev.time &&
        current.selected === prev.selected &&
        current.selectedLaunchId === prev.selectedLaunchId &&
        current.selectedSolarId === prev.selectedSolarId &&
        current.items === prev.items &&
        current.fields === prev.fields &&
        current.launchPins === prev.launchPins &&
        current.solarOverlay === prev.solarOverlay &&
        current.flight === prev.flight &&
        observations.current === previousData &&
        current.layers === prev.layers &&
        current.observer === prev.observer &&
        current.showObserver === prev.showObserver &&
        activeSolarBodies === prevSolarBodies
      )
        return

      // Manage parallel SGP4 workers cleanly
      const wantedFields = (current.fields ?? []).filter(
        (f) => f.entries.length > 0 && f.layers.some((l) => l.enabled),
      )
      const wantedKeys = new Set(wantedFields.map((f) => f.entries))
      for (const [key, worker] of fieldWorkers.entries()) {
        if (!wantedKeys.has(key)) {
          worker.close()
          fieldWorkers.delete(key)
        }
      }
      for (const f of wantedFields) {
        if (!fieldWorkers.has(f.entries)) {
          fieldWorkers.set(
            f.entries,
            orbitField(f.entries, () => {
              dirty = true
            }),
          )
        }
      }
      if (current.fields !== prev?.fields || current.items !== prev?.items) hideTip()
      prev = current
      prevSolarBodies = activeSolarBodies
      dirty = false

      const { selected, items, time, layers } = current
      const compact = w <= 760
      const rail = compact ? 0 : w <= 1100 ? 279 : Math.min(w * 0.26, 326)
      const shiftX = current.site ? 0 : compact ? 0 : (rail - 28) / w
      const shiftY = current.site ? 0 : compact ? 0.11 : 0

      // 1. Compute CesiumRS WGS84 perspective camera frame
      const aspect = w / h
      const fovY = aspect >= 1 ? FOV_Y : 2 * Math.atan(Math.tan(FOV_Y / 2) / aspect)
      const eyeHeight = Math.max(5000, cam.range * Math.sin(-cam.pitch))
      const eyeDist = WGS84_RADIUS + eyeHeight
      const near = Math.max(5000, eyeHeight * 0.04)
      const far = Math.max(eyeDist * 5, layers.realScale ? 6e9 : 6e8)
      const frame = engine.lookAt({
        lon: cam.lon,
        lat: cam.lat,
        height: 0,
        heading: cam.heading,
        pitch: cam.pitch,
        range: cam.range,
        fovY,
        aspect,
        near,
        far,
      })
      const vp = applyNdcShift(frame.viewProjection, shiftX, shiftY)
      const projShifted = applyNdcShift(frame.projection, shiftX, shiftY)
      lastFrame = frame
      lastVp = vp

      // Real-time astronomical Sun direction from CesiumRS Rust WASM!
      const sunDir = engine.sun(julianDate(time)).direction
      const gmst = gstime(new Date(time))

      // 2. WebGL Render Pass
      gl!.viewport(0, 0, canvas.width, canvas.height)
      gl!.clearColor(0, 0, 0, 0)
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT)

      // 2a. CesiumRS 3D Starfield at infinity
      if (starVbo && starCount) {
        gl!.disable(gl!.DEPTH_TEST)
        gl!.enable(gl!.BLEND)
        gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
        gl!.useProgram(starProgram.program)
        gl!.uniformMatrix4fv(starProgram.uniform('u_view'), false, frame.view)
        gl!.uniformMatrix4fv(starProgram.uniform('u_projection'), false, projShifted)
        gl!.uniform1f(starProgram.uniform('u_pixelRatio'), dpr)
        gl!.bindBuffer(gl!.ARRAY_BUFFER, starVbo)
        const loc = starProgram.attrib('a_star')
        gl!.enableVertexAttribArray(loc)
        gl!.vertexAttribPointer(loc, 4, gl!.FLOAT, false, 16, 0)
        gl!.drawArrays(gl!.POINTS, 0, starCount)
        gl!.disableVertexAttribArray(loc)
      }

      // 2b. CesiumRS WGS84 Ellipsoid Earth (Day + Night Lights + Clouds + Solar Terminator)
      gl!.enable(gl!.DEPTH_TEST)
      gl!.depthFunc(gl!.LEQUAL)
      gl!.depthMask(true)
      gl!.disable(gl!.BLEND)
      gl!.enable(gl!.CULL_FACE)
      gl!.cullFace(gl!.BACK)
      gl!.frontFace(gl!.CCW)
      drawGlobeMesh(globeProgram, vp, frame.eye, sunDir, 1.0, layers.clouds, layers.lights)

      // 2b+. Zoomable High-Res Satellite Tile Overlay on WGS84 Ellipsoid
      const hdEnabled = layers.hdTiles !== false
      const tileBatch = hdEnabled
        ? tileManager.collect(cam.lon, cam.lat, cam.range, now)
        : { tiles: [], zoom: 0, loading: false }
      if (tileBatch.loading) dirty = true
      const effectiveZoom = tileBatch.tiles.length > 0 ? tileBatch.zoom : 0
      if (effectiveZoom !== lastReportedTileZoom) {
        lastReportedTileZoom = effectiveZoom
        setTileZoom(effectiveZoom)
      }
      if (tileBatch.tiles.length > 0) {
        gl!.enable(gl!.BLEND)
        gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
        gl!.enable(gl!.POLYGON_OFFSET_FILL)
        gl!.polygonOffset(-1, -1)
        gl!.depthMask(false)
        gl!.useProgram(tileProgram.program)
        gl!.uniformMatrix4fv(tileProgram.uniform('u_viewProjection'), false, vp)
        gl!.uniform3f(tileProgram.uniform('u_eye'), frame.eye[0], frame.eye[1], frame.eye[2])
        gl!.uniform3f(tileProgram.uniform('u_sun'), sunDir[0], sunDir[1], sunDir[2])
        gl!.uniform1f(tileProgram.uniform('u_clouds'), layers.clouds ? 1 : 0)
        gl!.uniform1f(tileProgram.uniform('u_lights'), layers.lights ? 1 : 0)
        gl!.activeTexture(gl!.TEXTURE1)
        gl!.bindTexture(gl!.TEXTURE_2D, nightTex)
        gl!.uniform1i(tileProgram.uniform('u_night'), 1)
        gl!.activeTexture(gl!.TEXTURE2)
        gl!.bindTexture(gl!.TEXTURE_2D, cloudTex)
        gl!.uniform1i(tileProgram.uniform('u_cloud'), 2)
        bindAurora(tileProgram)

        const locPos = tileProgram.attrib('a_position')
        const locNorm = tileProgram.attrib('a_normal')
        const locUv = tileProgram.attrib('a_uv')
        const locGlobeUv = tileProgram.attrib('a_globeUv')
        gl!.activeTexture(gl!.TEXTURE0)
        gl!.uniform1i(tileProgram.uniform('u_tile'), 0)

        for (const tile of tileBatch.tiles) {
          gl!.bindTexture(gl!.TEXTURE_2D, tile.texture)
          gl!.uniform1f(tileProgram.uniform('u_alpha'), tile.alpha)
          gl!.bindBuffer(gl!.ARRAY_BUFFER, tile.vbo)
          if (locPos >= 0) {
            gl!.enableVertexAttribArray(locPos)
            gl!.vertexAttribPointer(locPos, 3, gl!.FLOAT, false, 40, 0)
          }
          if (locNorm >= 0) {
            gl!.enableVertexAttribArray(locNorm)
            gl!.vertexAttribPointer(locNorm, 3, gl!.FLOAT, false, 40, 12)
          }
          if (locUv >= 0) {
            gl!.enableVertexAttribArray(locUv)
            gl!.vertexAttribPointer(locUv, 2, gl!.FLOAT, false, 40, 24)
          }
          if (locGlobeUv >= 0) {
            gl!.enableVertexAttribArray(locGlobeUv)
            gl!.vertexAttribPointer(locGlobeUv, 2, gl!.FLOAT, false, 40, 32)
          }
          gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, tile.ibo)
          gl!.drawElements(gl!.TRIANGLES, tile.indexCount, gl!.UNSIGNED_SHORT, 0)
        }
        if (locPos >= 0) gl!.disableVertexAttribArray(locPos)
        if (locNorm >= 0) gl!.disableVertexAttribArray(locNorm)
        if (locUv >= 0) gl!.disableVertexAttribArray(locUv)
        if (locGlobeUv >= 0) gl!.disableVertexAttribArray(locGlobeUv)
        gl!.disable(gl!.POLYGON_OFFSET_FILL)
        gl!.depthMask(true)
        gl!.disable(gl!.BLEND)
      }

      // 2c. Atmospheric Scattering Halo
      gl!.cullFace(gl!.FRONT)
      gl!.depthMask(false)
      gl!.enable(gl!.BLEND)
      gl!.blendFunc(gl!.ONE, gl!.ONE)
      drawGlobeMesh(haloProgram, vp, frame.eye, sunDir, 1.028, layers.clouds, layers.lights)
      gl!.cullFace(gl!.BACK)
      gl!.disable(gl!.CULL_FACE)

      // 2d. CesiumRS Graticule (optional lat/lon grid)
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
      if (layers.graticule && graticuleVbo && graticuleCount) {
        const p = lineProgram
        gl!.useProgram(p.program)
        gl!.uniformMatrix4fv(p.uniform('u_viewProjection'), false, vp)
        gl!.uniform1f(p.uniform('u_scale'), 1.0015)
        gl!.uniform1f(p.uniform('u_pointSize'), 1)
        gl!.uniform4fv(p.uniform('u_color'), [0.58, 0.82, 1.0, 0.22])
        gl!.uniform1f(p.uniform('u_round'), 0)
        gl!.bindBuffer(gl!.ARRAY_BUFFER, graticuleVbo)
        const loc = p.attrib('a_position')
        gl!.enableVertexAttribArray(loc)
        gl!.vertexAttribPointer(loc, 3, gl!.FLOAT, false, 0, 0)
        gl!.drawArrays(gl!.LINES, 0, graticuleCount)
        gl!.disableVertexAttribArray(loc)
      }

      const reports = observations.current
      if (reports !== previousData) {
        const coords = reports.fire.rows.flatMap((r) =>
          r.lat == null || r.lon == null
            ? []
            : [...engine!.toCartesian(r.lon * deg, r.lat * deg, 16500)],
        )
        fireVertices = new Float32Array(coords)
        previousData = reports
      }
      const layer = current.solarOverlay?.dataLayers
      if (layer?.showers && fireVertices.length)
        drawDynamicVertices(
          gl!.POINTS,
          fireVertices,
          fireVertices.length / 3,
          vp,
          [1, 0.55, 0.25, 0.74],
          3 * dpr,
          true,
        )
      if (layer?.belts && cam.range > 9e6) {
        radiation.forEach((v, i) =>
          drawDynamicVertices(
            gl!.POINTS,
            v,
            v.length / 3,
            vp,
            i ? [0.4, 0.32, 1, 0.18] : [0.3, 0.68, 1, 0.25],
            1.95 * dpr,
            true,
          ),
        )
      }
      if (layer?.groundLinks)
        for (const station of reports.links.rows) {
          if (
            station.kind !== 'Signal' ||
            station.lon == null ||
            station.lat == null ||
            station.el == null ||
            station.el < 0
          )
            continue
          const base = engine.toCartesian(station.lon * deg, station.lat * deg, 19000)
          const direction = beam(station)
          const ray = (f: number) => direction.map((u, i) => base[i] + u * f * 12e6)
          drawDynamicVertices(
            gl!.LINES,
            new Float32Array([...base, ...ray(1)]),
            2,
            vp,
            [0.39, 1, 0.67, 0.65],
          )
          drawDynamicVertices(
            gl!.POINTS,
            new Float32Array([...base, ...ray((time % 4000) / 4000)]),
            2,
            vp,
            [0.4, 1, 0.65, 1],
            5 * dpr,
            true,
          )
        }
      if (current.flight && current.launchEpoch) {
        const elapsed = (time - current.launchEpoch) / 1000
        for (const path of [current.flight.points, current.flight.booster]) {
          if (!path.length) continue
          const vector = (p: TrackPoint) =>
            engine!.toCartesian(p.lon * deg, p.lat * deg, Math.max(300, p.km * 1000))
          let vertices = flightPaths.get(path)
          if (!vertices) {
            const coordinates = new Float32Array(path.length * 3)
            path.forEach((p, i) => coordinates.set(vector(p), i * 3))
            flightPaths.set(path, coordinates)
            vertices = coordinates
          }
          const main = path === current.flight.points
          drawDynamicVertices(
            gl!.LINE_STRIP,
            vertices,
            path.length,
            vp,
            main ? [0.3, 1, 0.83, 0.97] : [1, 0.65, 0.19, 0.95],
          )
          const position = sample(path, elapsed)
          if (position)
            drawDynamicVertices(
              gl!.POINTS,
              new Float32Array(vector(position)),
              1,
              vp,
              main ? [0.5, 1, 0.89, 1] : [1, 0.67, 0.29, 1],
              10 * dpr,
              true,
            )
        }
      }
      // 2d+. Observer location visibility horizon footprint ring (for Overhead Pass mode)
      if (current.showObserver && current.observer) {
        const ring = observerFootprintRing(current.observer, 420, 72)
        const ringVerts = new Float32Array(ring.length * 3)
        for (let i = 0; i < ring.length; i++) {
          const [rx, ry, rz] = engine.toCartesian(ring[i].lon * deg, ring[i].lat * deg, 16000)
          ringVerts[i * 3] = rx
          ringVerts[i * 3 + 1] = ry
          ringVerts[i * 3 + 2] = rz
        }
        drawDynamicVertices(gl!.LINE_STRIP, ringVerts, ring.length, vp, [0.33, 0.91, 0.69, 0.72])
      }

      if (current.site) {
        if (pin.current && current.site.point) {
          const [sx, sy, sz] = engine.toCartesian(
            current.site.point.lon * deg,
            current.site.point.lat * deg,
            12000,
          )
          const visible =
            sx * (frame.eye[0] - sx) + sy * (frame.eye[1] - sy) + sz * (frame.eye[2] - sz) > 0
          const sp = visible ? projectEcef(vp, sx, sy, sz, w, h) : null
          pin.current.hidden = !sp
          if (sp) pin.current.style.transform = `translate(${sp.x}px,${sp.y}px)`
        }
        gl!.depthMask(true)
        return
      }

      // 2e. GPU SGP4 Orbital Point Clouds (all 29,439 objects depth-tested against WGS84 Earth!)
      const trackedIds = new Set(items.map((o) => o.id))
      for (const f of wantedFields) {
        const worker = fieldWorkers.get(f.entries)
        if (!worker) continue
        const packed = worker.packEcef(
          f,
          time,
          gmst,
          layers.realScale,
          vp,
          frame.eye,
          w,
          h,
          trackedIds,
          compact,
        )
        for (const layer of packed) {
          drawDynamicVertices(
            gl!.POINTS,
            layer.positions,
            layer.count,
            vp,
            hexToRgba(layer.color, layer.opacity),
            layer.size * dpr,
            true,
            fieldVbo,
          )
        }
      }
      if (hovered) hover(hovered)

      // 2f. Tracked Earth Orbit Polylines (GPU depth-tested 3D curves!)
      const shown = items.filter((o) => !o.hidden)
      for (const k of paths.keys()) if (!shown.some((o) => o.id === k)) paths.delete(k)
      if (layers.paths) {
        for (const obj of [...shown].sort(
          (a, b) => Number(a.id === selected) - Number(b.id === selected),
        )) {
          const active = obj.id === selected && !current.selectedLaunchId && !current.selectedSolarId
          let cache = paths.get(obj.id)
          if (
            !cache ||
            cache.rec !== obj.rec ||
            cache.scale !== layers.realScale ||
            Math.abs(time - cache.t) > 60000
          ) {
            cache = {
              t: time,
              scale: layers.realScale,
              points: orbit(obj, time, layers.realScale),
              rec: obj.rec,
            }
            paths.set(obj.id, cache)
          }
          const verts = new Float32Array(cache.points.length * 3)
          for (let i = 0; i < cache.points.length; i++) {
            const [ex, ey, ez] = eciToEcefMeters(cache.points[i], gmst)
            verts[i * 3] = ex
            verts[i * 3 + 1] = ey
            verts[i * 3 + 2] = ez
          }
          drawDynamicVertices(
            gl!.LINE_STRIP,
            verts,
            cache.points.length,
            vp,
            hexToRgba(obj.color, active ? 0.96 : 0.68),
          )
        }
      }

      // 2g. Moon Orbit & JWST L2 Halo Polylines (GPU depth-tested!)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const occupied: { x: number; y: number; width: number }[] = []
      const overlayData = current.solarOverlay
      if (overlayData?.catalog && activeSolarBodies.length > 0) {
        const tDays = days(time)
        const earthHelio = earthHelioAt(overlayData.catalog, tDays)
        const sunEci = eclipticToEci({ x: -earthHelio.x, y: -earthHelio.y, z: -earthHelio.z })
        const sunEcef = eciToEcefMeters(sunEci, gmst)
        const sunScreen = projectEcef(vp, sunEcef[0], sunEcef[1], sunEcef[2], w, h)

        // Subtle asteroid belt scatter when zoomed out
        if (overlayData.dataLayers.asteroids && cam.range > 4.5e7) {
          if (!beltEciCache || Math.abs(beltEciCache.t - tDays) > 0.5) {
            beltEciCache = {
              t: tDays,
              points: overlayData.catalog.belt.map((b) => {
                const p = state(elements(b, tDays)).point
                return eclipticToEci({
                  x: p.x - earthHelio.x,
                  y: p.y - earthHelio.y,
                  z: p.z - earthHelio.z,
                })
              }),
            }
          }
          const beltVerts = new Float32Array(beltEciCache.points.length * 3)
          let bCount = 0
          for (let j = 0; j < beltEciCache.points.length; j += 2) {
            const rel = beltEciCache.points[j]
            const distAu = Math.hypot(rel.x, rel.y, rel.z)
            if (!distAu) continue
            const rad = outerShellRadius(distAu, layers.realScale)
            const k = rad / distAu
            const [ex, ey, ez] = eciToEcefMeters({ x: rel.x * k, y: rel.y * k, z: rel.z * k }, gmst)
            beltVerts[bCount * 3] = ex
            beltVerts[bCount * 3 + 1] = ey
            beltVerts[bCount * 3 + 2] = ez
            bCount++
          }
          drawDynamicVertices(
            gl!.POINTS,
            beltVerts,
            bCount,
            vp,
            [0.88, 0.85, 0.78, 0.42],
            1.6 * dpr,
            true,
          )
        }

        // Moon orbit polyline
        const moonObj = overlayData.dataLayers.moons
          ? activeSolarBodies.find((b) => b.kind === 'Moon' && b.parent === 'Earth')
          : undefined
        if (moonObj && layers.paths) {
          if (
            !moonPathCache ||
            moonPathCache.scale !== layers.realScale ||
            Math.abs(moonPathCache.t - tDays) > 0.25
          ) {
            const pts: Point[] = []
            const periodDays = moonObj.elements?.[7] ?? 27.321661
            for (let i = 0; i <= 180; i++) {
              const sample = state(elements(moonObj, tDays + (periodDays * i) / 180)).point
              pts.push(displayPosition(eclipticToEci(sample), layers.realScale))
            }
            moonPathCache = { t: tDays, scale: layers.realScale, points: pts }
          }
          const verts = new Float32Array(moonPathCache.points.length * 3)
          for (let i = 0; i < moonPathCache.points.length; i++) {
            const [ex, ey, ez] = eciToEcefMeters(moonPathCache.points[i], gmst)
            verts[i * 3] = ex
            verts[i * 3 + 1] = ey
            verts[i * 3 + 2] = ez
          }
          drawDynamicVertices(
            gl!.LINE_STRIP,
            verts,
            moonPathCache.points.length,
            vp,
            hexToRgba('#bfd7fc', current.selectedSolarId === moonObj.id ? 0.92 : 0.48),
          )
        }

        // JWST L2 axis & 168-day halo trajectory
        if (overlayData.dataLayers.jwst && overlayData.webbTrack) {
          const st = webbState(overlayData.webbTrack, time)
          const l2Ecef = eciToEcefMeters(
            displayPosition(webbRotatingToEci(l2, earthHelio), layers.realScale),
            gmst,
          )
          if (layers.paths) {
            drawDynamicVertices(
              gl!.LINES,
              new Float32Array([0, 0, 0, l2Ecef[0], l2Ecef[1], l2Ecef[2]]),
              2,
              vp,
              [0.57, 0.74, 0.82, 0.42],
            )
            if (st) {
              const trail = webbTrail(overlayData.webbTrack, st)
              const verts = new Float32Array(trail.length * 3)
              for (let i = 0; i < trail.length; i++) {
                const [ex, ey, ez] = eciToEcefMeters(
                  displayPosition(webbRotatingToEci(trail[i], earthHelio), layers.realScale),
                  gmst,
                )
                verts[i * 3] = ex
                verts[i * 3 + 1] = ey
                verts[i * 3 + 2] = ez
              }
              drawDynamicVertices(
                gl!.LINE_STRIP,
                verts,
                trail.length,
                vp,
                hexToRgba('#ffd174', current.selectedSolarId === webb.id ? 0.98 : 0.78),
              )
            }
          }
          if (!isOccludedByEarth(frame.eye, l2Ecef)) {
            const l2Sp = projectEcef(vp, l2Ecef[0], l2Ecef[1], l2Ecef[2], w, h)
            if (l2Sp && l2Sp.x >= 0 && l2Sp.x <= w && l2Sp.y >= 0 && l2Sp.y <= h) {
              ctx.save()
              ctx.fillStyle = '#96ebff'
              ctx.beginPath()
              ctx.arc(l2Sp.x, l2Sp.y, 2.5, 0, Math.PI * 2)
              ctx.fill()
              if (layers.labels) {
                ctx.font = '600 10.5px "Inter Variable", sans-serif'
                ctx.textAlign = 'center'
                ctx.fillText('L2', l2Sp.x, l2Sp.y - 8)
              }
              ctx.restore()
            }
          }
        }

        // 2h. Moon, JWST, and outer Solar System textured sprites & clickable markers
        const zoomScale = clamp((DEFAULT_RANGE / cam.range) ** 0.22, 0.75, 1.35)
        for (const obj of activeSolarBodies) {
          const marker = solarMarkers.current.get(obj.id)
          const pt = solarBodyDisplayPoint(
            obj,
            overlayData.catalog,
            tDays,
            time,
            layers.realScale,
            earthHelio,
            overlayData.webbTrack,
            overlayData.deepSpace,
          )
          if (!pt) {
            if (marker) marker.style.display = 'none'
            continue
          }
          const ecef = eciToEcefMeters(pt, gmst)
          if (isOccludedByEarth(frame.eye, ecef)) {
            if (marker) marker.style.display = 'none'
            continue
          }
          const sp = projectEcef(vp, ecef[0], ecef[1], ecef[2], w, h)
          if (!sp || sp.x < -24 || sp.x > w + 24 || sp.y < -24 || sp.y > h + 24) {
            if (marker) marker.style.display = 'none'
            continue
          }
          const activeSolar = current.selectedSolarId === obj.id
          const baseSize =
            obj.kind === 'Spacecraft' ? 13 : (solarSizes[obj.name] ?? (obj.kind === 'Comet' ? 5.5 : 5))
          const spriteR = clamp(baseSize * zoomScale, 4.5, 22)
          const lightAngle = sunScreen ? Math.atan2(sp.y - sunScreen.y, sp.x - sunScreen.x) : 0
          drawObject(ctx, obj, sp.x, sp.y, spriteR, lightAngle, activeSolar)
          if (marker) {
            marker.style.display = ''
            marker.style.transform = `translate(${sp.x}px,${sp.y}px)`
            marker.style.setProperty('--diameter', Math.max(22, spriteR * 2 + 4) + 'px')
            const label = marker.firstElementChild as HTMLElement | null
            if (label) {
              const width = Math.min(165, obj.name.length * 7 + 14),
                x = sp.x - width / 2,
                y = sp.y + spriteR + 15
              const clear =
                x > rail &&
                y < h - 16 &&
                x + width < w - 8 &&
                !occupied.some((b) => Math.abs(b.y - y) < 24 && x + width > b.x && x < b.x + b.width)
              const visible =
                activeSolar ||
                (layers.labels &&
                  clear &&
                  (!compact || obj.kind === 'Planet') &&
                  !current.flight &&
                  (cam.range < 6e7 || obj.kind === 'Planet' || obj.kind === 'Moon' || obj.id === 'JWST'))
              label.style.display = visible ? '' : 'none'
              if (visible) occupied.push({ x, y, width })
              label.style.transform = `translate(-50%, ${spriteR + 6}px)`
            }
          }
        }
      }

      gl!.depthMask(true)

      // 3. Estimate Earth screen radius for label collision/visibility logic
      const earthCenterSp = projectEcef(vp, 0, 0, 0, w, h)
      const earthScreenR =
        (WGS84_RADIUS / Math.max(WGS84_RADIUS * 1.05, Math.hypot(...frame.eye))) *
        (h / (2 * Math.tan(fovY / 2)))

      // 4. Launch site pins on WGS84 surface using CesiumRS `toCartesian`
      const pins = current.launchPins ?? []
      const pinBoxes: { x: number; y: number; width: number }[] = []
      for (const lp of [...pins].sort(
        (a, b) =>
          Number(b.primary.id === current.selectedLaunchId) -
            Number(a.primary.id === current.selectedLaunchId) || Number(b.live) - Number(a.live),
      )) {
        const el = launchMarkers.current.get(lp.key)
        if (!el) continue
        if (earthScreenR < 46) {
          el.style.display = 'none'
          continue
        }
        const [sx, sy, sz] = engine.toCartesian(lp.lon * deg, lp.lat * deg, 14000)
        // Horizon culling on the ellipsoid surface
        const dotFront = sx * (frame.eye[0] - sx) + sy * (frame.eye[1] - sy) + sz * (frame.eye[2] - sz)
        if (dotFront <= 0) {
          el.style.display = 'none'
          continue
        }
        const sp = projectEcef(vp, sx, sy, sz, w, h)
        if (!sp || sp.x < 0 || sp.x > w || sp.y < 0 || sp.y > h) {
          el.style.display = 'none'
          continue
        }
        el.style.display = ''
        el.style.transform = `translate(${sp.x}px,${sp.y}px)`
        const isSelected = current.selectedLaunchId === lp.primary.id
        const label = el.lastElementChild as HTMLElement | null
        if (label) {
          const width = Math.min(148, lp.label.length * 6.5 + (lp.count > 1 ? 26 : 16))
          const lx = sp.x - width / 2
          const ly = sp.y + 20
          const collides = pinBoxes.some(
            (b) => lx + width > b.x - 6 && lx < b.x + b.width + 6 && Math.abs(ly - b.y) < 26,
          )
          const showLabel =
            isSelected ||
            (!compact && layers.labels && earthScreenR >= 135 && !collides && pinBoxes.length < 4)
          el.classList.toggle('label-visible', showLabel)
          if (showLabel) pinBoxes.push({ x: lx, y: ly, width })
        }
      }

      // 4+. Observer ground pin on WGS84 surface
      if (observerPin.current) {
        if (current.showObserver && current.observer && earthScreenR >= 46) {
          const [ox, oy, oz] = engine.toCartesian(
            current.observer.lon * deg,
            current.observer.lat * deg,
            16000,
          )
          const visible =
            ox * (frame.eye[0] - ox) + oy * (frame.eye[1] - oy) + oz * (frame.eye[2] - oz) > 0
          const sp = visible ? projectEcef(vp, ox, oy, oz, w, h) : null
          observerPin.current.hidden = !sp || sp.x < 0 || sp.x > w || sp.y < 0 || sp.y > h
          if (sp) observerPin.current.style.transform = `translate(${sp.x}px,${sp.y}px)`
        } else {
          observerPin.current.hidden = true
        }
      }

      // 5. Tracked Earth object markers projected via CesiumRS viewProjection
      const cx = earthCenterSp?.x ?? w / 2
      const cy = earthCenterSp?.y ?? h / 2
      for (const obj of [...shown].sort(
        (a, b) => Number(b.id === selected) - Number(a.id === selected),
      )) {
        const marker = markers.current.get(obj.id)
        if (!marker) continue
        const point = position(obj, time, layers.realScale)
        if (!point) {
          marker.style.display = 'none'
          continue
        }
        const ecef = eciToEcefMeters(point, gmst)
        if (isOccludedByEarth(frame.eye, ecef)) {
          marker.style.display = 'none'
          continue
        }
        const sp = projectEcef(vp, ecef[0], ecef[1], ecef[2], w, h)
        if (!sp || sp.x < 0 || sp.x > w || sp.y < 0 || sp.y > h) {
          marker.style.display = 'none'
          continue
        }
        const isCurrent = obj.id === selected && !current.selectedLaunchId && !current.selectedSolarId
        marker.style.display = ''
        marker.style.transform = `translate(${sp.x}px,${sp.y}px)`
        const width = Math.min(180, obj.name.length * (compact ? 6.8 : 8) + (isCurrent ? 52 : 20))
        const label = marker.lastElementChild as HTMLElement
        const toolbar = Math.abs(sp.y - h * 0.5) < 110 ? 74 : sp.y < 78 ? 146 : 8
        const left =
          sp.x + width + 25 > w - toolbar ||
          (sp.x < cx - earthScreenR * 0.35 && sp.x - width > rail + 30)
        const x0 = left ? sp.x - width - 14 : sp.x + 14
        let offset = clamp(sp.y, 18, h - 18) - sp.y
        for (const box of occupied) {
          if (x0 + width > box.x && x0 < box.x + box.width && Math.abs(sp.y + offset - box.y) < 30)
            offset = box.y + 32 - sp.y
        }
        const clear = occupied.every(
          (box) =>
            Math.abs(box.y - sp.y - offset) > 23 || x0 + width <= box.x || x0 >= box.x + box.width,
        )
        const visible =
          layers.labels &&
          (isCurrent || (!current.flight && clear && Math.abs(offset) < 48 && cam.range < 6e7))
        label.style.display = visible ? '' : 'none'
        label.style.setProperty('--dy', offset + 'px')
        marker.classList.toggle('left', left)
        marker.classList.toggle(
          'over-earth',
          Math.hypot(clamp(cx, x0, x0 + width) - cx, sp.y + offset - cy) < earthScreenR + 6,
        )
        if (visible) occupied.push({ x: x0, y: sp.y + offset, width })
      }
      // Keep refs alive for debugging/picking if needed
      void lastFrame
      void lastVp
    }

    render(performance.now())
    return () => {
      disposed = true
      cancelAnimationFrame(frameId)
      observer.disconnect()
      host.removeEventListener('pointerdown', dragStart)
      host.removeEventListener('pointermove', drag)
      host.removeEventListener('pointerleave', hideTip)
      host.removeEventListener('pointerup', dragEnd)
      host.removeEventListener('lostpointercapture', dragEnd)
      host.removeEventListener('wheel', wheel)
      host.removeEventListener('contextmenu', preventContext)
      for (const worker of fieldWorkers.values()) worker.close()
      fieldWorkers.clear()
      tileManager.dispose()
      gl.deleteBuffer(dynamicVbo)
      gl.deleteBuffer(fieldVbo)
      if (globeVbo) gl.deleteBuffer(globeVbo)
      if (globeIbo) gl.deleteBuffer(globeIbo)
      if (graticuleVbo) gl.deleteBuffer(graticuleVbo)
      if (starVbo) gl.deleteBuffer(starVbo)
      gl.deleteTexture(dayTex)
      gl.deleteTexture(nightTex)
      gl.deleteTexture(cloudTex)
      gl.deleteTexture(auroraTex)
      props.camera.current = null
    }
  }, [])

  return (
    <div
      ref={scene}
      className={'scene cesium-scene ' + (engineReady ? 'cesium-ready' : '')}
      aria-label={
        props.site
          ? 'Interactive 3D launch site powered by CesiumRS'
          : 'Interactive 3D WGS84 Earth and orbital layers powered by CesiumRS'
      }
    >
      <div className="galaxy" />
      <canvas ref={glCanvas} className="cesium-gl" />
      <canvas ref={overlayCanvas} className="cesium-overlay" />
      {props.layers.aurora && <span className="aurora-time">{forecast.label}</span>}
      {glError && (
        <div className="loading" role="alert">
          {glError}
        </div>
      )}
      {props.site?.point && (
        <div className="site-pin" ref={pin}>
          <i />
          <span>{props.site.label}</span>
        </div>
      )}
      {props.showObserver && props.observer && (
        <div className="observer-pin" ref={observerPin} hidden>
          <i />
          <span>{props.observer.label}</span>
        </div>
      )}
      {props.solarOverlay && (
        <div className="earth-key">
          {props.solarOverlay.dataLayers.belts && <span>Belts · schematic</span>}
          {fire.rows.length > 0 && <span>Fireballs · archive</span>}
          {links.rows[0]?.at && (
            <span>
              DSN · {links.fallback.length ? 'saved ' : ''}
              {links.rows[0].at.slice(5, 16).replace('T', ' ')} UTC
            </span>
          )}
        </div>
      )}
      {tileZoom >= 2 && (
        <div className="tile-badge" aria-live="polite">
          HD Imagery · Z{tileZoom}
        </div>
      )}
      <div className="debris-tip" hidden ref={tooltip} />
      {solarBodies.map((o) => (
        <button
          key={o.id}
          ref={(el) => {
            if (el) solarMarkers.current.set(o.id, el)
            else solarMarkers.current.delete(o.id)
          }}
          aria-label={'Select ' + o.name}
          style={{ '--color': o.color } as CSSProperties}
          onClick={() => props.selectSolar?.(o)}
          className={
            'solar-marker earth-solar-marker ' + (props.selectedSolarId === o.id ? 'highlight' : '')
          }
        >
          <span>{o.id === 'JWST' ? 'JWST' : o.name.split(' · ')[0]}</span>
        </button>
      ))}
      {(props.launchPins ?? []).map((lp) => (
        <button
          key={lp.key}
          ref={(el) => {
            if (el) launchMarkers.current.set(lp.key, el)
            else launchMarkers.current.delete(lp.key)
          }}
          aria-label={'Select launch ' + lp.primary.name + ' at ' + lp.label}
          title={lp.primary.name + ' · ' + lp.label}
          onClick={() => props.selectLaunch?.(lp.primary.id)}
          className={
            'launch-pin ' +
            (lp.live ? 'live ' : '') +
            (props.selectedLaunchId === lp.primary.id ? 'current' : '')
          }
        >
          <i />
          <span>
            {lp.label}
            {lp.count > 1 && <em>{lp.count}</em>}
          </span>
        </button>
      ))}
      {props.items
        .filter((o) => !o.hidden)
        .map((o) => (
          <button
            key={o.id}
            ref={(el) => {
              if (el) markers.current.set(o.id, el)
              else markers.current.delete(o.id)
            }}
            aria-label={'Select ' + o.name + (o.entry.OBJECT_TYPE ? ' ' + o.id : '')}
            title={o.entry.OBJECT_TYPE ? 'NORAD ' + o.id : undefined}
            onClick={() => props.select(o.id)}
            className={
              'marker ' +
              (props.selected === o.id && !props.selectedLaunchId && !props.selectedSolarId
                ? 'current'
                : '')
            }
            style={{ '--color': o.color } as CSSProperties}
          >
            <i />
            <span>
              {props.selected === o.id && !props.selectedLaunchId && !props.selectedSolarId && (
                <ObjectIcon entry={o.entry} size={15} />
              )}
              {o.name}
            </span>
          </button>
        ))}
    </div>
  )
}
