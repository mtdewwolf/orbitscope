import { orbitSample, orbitGeometry, type Orbiter } from '../universe/orbiters'
import { readCompressed } from '../compressed'
import { useReports, solarFront } from '../universe/reports'
import { Drive } from '../universe/Drive'
import { drawSites, siteFor, surfaceAngles, type Site } from '../universe/surface'
import { useNavigation } from '../universe/Navigation'
import { centerWeight } from '../universe/navigation'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { webbTrail, l2, type WebbTrack, type WebbState } from './webb'
import { deepSpaceState, deepSpaceTrail, isDeepSpaceId, type DeepSpaceCatalog } from './deepspace'
import { days, elements, state, trajectory, type SolarObject, type Point3 } from './dynamics'
import { textureName } from './paint'
import type { Catalog } from './catalog'
import { allDataLayers, hasAnyEarthLayer, type DataLayers } from '../layers'
import { applyNdcShift } from '../cesiumMath'
import {
  buildRingMesh,
  buildSolarStars,
  buildSphereMesh,
  lookAtMat4,
  mapSolarWorld,
  multiplyMat4,
  perspectiveMat4,
  projectSolarPoint,
  type Vec3,
} from './webgl'

export const solarLayers = { paths: true, labels: true, belt: true, linear: false, lightTime: false }
export type SolarLayers = typeof solarLayers
export type SolarCamera = { zoom: (n: number) => void; reset: () => void }
type Props = {
  webbPosition: WebbState | null
  webbTrack?: WebbTrack | null
  deepSpace?: DeepSpaceCatalog | null
  webbFrame?: boolean
  dataLayers?: DataLayers
  catalog: Catalog
  objects: SolarObject[]
  active: SolarObject
  time: number
  layers: SolarLayers
  select: (obj: SolarObject) => void
  camera: RefObject<SolarCamera | null>
  seek: (time: number) => void
  landing?: Site
  focus: boolean
}

const sizes: Record<string, number> = {
  Sun: 1.55,
  Mercury: 0.28,
  Venus: 0.45,
  Earth: 0.5,
  Mars: 0.36,
  Jupiter: 1.15,
  Saturn: 0.92,
  Uranus: 0.66,
  Neptune: 0.68,
  Pluto: 0.32,
  Ceres: 0.28,
  Eris: 0.3,
  Haumea: 0.27,
  Makemake: 0.27,
}

const majorMoonNames: Record<string, string[]> = {
  Earth: ['Moon'],
  Mars: ['Phobos', 'Deimos'],
  Jupiter: ['Io', 'Europa', 'Ganymede', 'Callisto'],
  Saturn: ['Enceladus', 'Tethys', 'Rhea', 'Titan'],
  Uranus: ['Titania', 'Oberon'],
  Neptune: ['Triton'],
  Pluto: ['Charon'],
}

const clamp = (v: number, l: number, h: number) => Math.min(h, Math.max(l, v))
const norm = (point: Point3) => Math.hypot(point.x, point.y, point.z)

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = hex.replace('#', '')
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha]
}

// --- WebGL Shaders for Unified 3D Solar System ---

const STAR_VS = `
attribute vec3 a_dir;
attribute float a_bright;
attribute float a_warmth;
uniform mat4 u_view;
uniform mat4 u_proj;
uniform float u_dpr;
varying float v_bright;
varying float v_warmth;
void main() {
  vec3 dir = mat3(u_view[0].xyz, u_view[1].xyz, u_view[2].xyz) * a_dir;
  gl_Position = u_proj * vec4(dir, 1.0);
  gl_Position.z = gl_Position.w * 0.99998;
  gl_PointSize = (1.1 + a_bright * 1.9) * u_dpr;
  v_bright = a_bright;
  v_warmth = a_warmth;
}`

const STAR_FS = `
precision mediump float;
varying float v_bright;
varying float v_warmth;
void main() {
  float r = length(gl_PointCoord - vec2(0.5));
  if (r > 0.5) discard;
  float soft = smoothstep(0.5, 0.08, r);
  vec3 tint = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.92, 0.80), v_warmth);
  gl_FragColor = vec4(tint * v_bright, soft * 0.95);
}`

const SPHERE_VS = `
attribute vec3 a_pos;
attribute vec3 a_norm;
attribute vec2 a_uv;
uniform mat4 u_vp;
uniform vec3 u_center;
uniform float u_radius;
uniform float u_spin;
varying vec3 v_worldPos;
varying vec3 v_norm;
varying vec2 v_uv;
void main() {
  float c = cos(u_spin);
  float s = sin(u_spin);
  vec3 rotPos = vec3(a_pos.x * c - a_pos.z * s, a_pos.y, a_pos.x * s + a_pos.z * c);
  vec3 rotNorm = vec3(a_norm.x * c - a_norm.z * s, a_norm.y, a_norm.x * s + a_norm.z * c);
  vec3 wp = u_center + rotPos * u_radius;
  v_worldPos = wp;
  v_norm = normalize(rotNorm);
  v_uv = a_uv;
  gl_Position = u_vp * vec4(wp, 1.0);
}`

const SPHERE_FS = `
precision highp float;
uniform sampler2D u_tex;
uniform float u_hasTex;
uniform vec3 u_tint;
uniform vec3 u_sunPos;
uniform vec3 u_eye;
uniform float u_isSun;
uniform float u_atmo;
uniform float u_selected;
varying vec3 v_worldPos;
varying vec3 v_norm;
varying vec2 v_uv;
void main() {
  vec3 n = normalize(v_norm);
  vec3 toEye = normalize(u_eye - v_worldPos);
  float facing = max(dot(n, toEye), 0.0);
  vec3 texCol = texture2D(u_tex, v_uv).rgb;
  vec3 base = mix(u_tint, texCol, u_hasTex);

  if (u_isSun > 0.5) {
    float limb = pow(facing, 0.42);
    vec3 hot = mix(vec3(1.0, 0.55, 0.14), vec3(1.0, 0.98, 0.85), limb);
    gl_FragColor = vec4(base * 0.55 + hot * 0.72, 1.0);
    return;
  }

  vec3 toSun = normalize(u_sunPos - v_worldPos);
  float ndl = dot(n, toSun);
  float diffuse = smoothstep(-0.18, 0.88, ndl);
  float shade = 0.24 + 0.86 * diffuse;
  vec3 color = base * shade;

  // Atmospheric Fresnel rim for planets
  float rim = pow(1.0 - facing, 2.5);
  color += mix(u_tint, vec3(0.45, 0.78, 1.0), 0.45) * rim * u_atmo * (0.35 + 0.65 * diffuse);

  // Subtle selection highlight rim
  color += u_tint * pow(1.0 - facing, 2.0) * u_selected * 0.55;
  gl_FragColor = vec4(color, 1.0);
}`

const RING_VS = `
attribute vec3 a_pos;
attribute vec2 a_uv;
uniform mat4 u_vp;
uniform vec3 u_center;
uniform float u_radius;
uniform float u_tilt;
varying vec2 v_uv;
void main() {
  float c = cos(u_tilt);
  float s = sin(u_tilt);
  vec3 p = vec3(a_pos.x, a_pos.y * c - a_pos.z * s, a_pos.y * s + a_pos.z * c);
  v_uv = a_uv;
  gl_Position = u_vp * vec4(u_center + p * u_radius, 1.0);
}`

const RING_FS = `
precision mediump float;
uniform vec3 u_color;
uniform float u_alpha;
varying vec2 v_uv;
void main() {
  float r = v_uv.x;
  float edge = smoothstep(0.0, 0.1, r) * (1.0 - smoothstep(0.88, 1.0, r));
  float cassini = 1.0 - 0.68 * exp(-pow((r - 0.62) / 0.045, 2.0));
  float bands = 0.78 + 0.22 * sin(r * 46.0) * cos(r * 19.0);
  gl_FragColor = vec4(u_color * bands, edge * cassini * u_alpha);
}`

const LINE_VS = `
attribute vec3 a_pos;
uniform mat4 u_vp;
uniform float u_pointSize;
void main() {
  gl_Position = u_vp * vec4(a_pos, 1.0);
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
    float soft = smoothstep(0.5, 0.12, r);
    gl_FragColor = vec4(u_color.rgb, u_color.a * soft);
    return;
  }
  gl_FragColor = u_color;
}`

type Prog = {
  program: WebGLProgram
  attrib: (name: string) => number
  uniform: (name: string) => WebGLUniformLocation | null
}

function createProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): Prog {
  const program = gl.createProgram()!
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vsSrc],
    [gl.FRAGMENT_SHADER, fsSrc],
  ] as const) {
    const sh = gl.createShader(type)!
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(`Solar WebGL shader error: ${gl.getShaderInfoLog(sh)}`)
    }
    gl.attachShader(program, sh)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Solar WebGL link error: ${gl.getProgramInfoLog(program)}`)
  }
  const cache = new Map<string, WebGLUniformLocation | null>()
  return {
    program,
    attrib: (name) => gl.getAttribLocation(program, name),
    uniform: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name))
      return cache.get(name)!
    },
  }
}

const PLANET_TEXTURES = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'moon',
] as const

export function SolarScene(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const glCanvas = useRef<HTMLCanvasElement>(null)
  const overlayCanvas = useRef<HTMLCanvasElement>(null)
  const markers = useRef(new Map<string, HTMLButtonElement>())
  const last = useRef(props)
  last.current = props
  const [glError, setGlError] = useState('')
  const navigation = useNavigation()
  const events = useReports('sun', !!props.dataLayers?.solarStorms)
  const reports = useRef(events)
  reports.current = events
  const [landmarks, setLandmarks] = useState<Site[]>([])
  const [picked, pick] = useState<Site>()
  const [surface, setSurface] = useState(false)
  const focusSite = useRef<(site?: Site) => void>(() => {})
  const sites = useRef<Site[]>([])
  const chosen = useRef<Site | undefined>(undefined)
  const world = props.active.name
  const [orbiters, setOrbiters] = useState<Orbiter[]>([])
  const [craft, setCraft] = useState<string>()
  const selectedTrack = props.dataLayers?.orbiters
    ? orbiters.find((x) => x.key === craft && x.world === world)
    : undefined
  const selectedSample = selectedTrack && orbitSample(selectedTrack, props.time)
  const trackRef = useRef<Orbiter | undefined>(undefined)
  trackRef.current = selectedTrack
  const terrain = world === 'Moon' || world === 'Mars'
  useEffect(() => {
    if (terrain && props.dataLayers?.orbiters && !orbiters.length)
      readCompressed('/solar/orbiters.gz')
        .then(JSON.parse)
        .then(setOrbiters)
        .catch(() => setOrbiters([]))
    setCraft(undefined)
  }, [world, props.dataLayers?.orbiters])
  useEffect(() => {
    if (picked && !(picked.path ? props.dataLayers?.rovers : props.dataLayers?.landings)) pick(undefined)
  }, [picked, props.dataLayers])
  useEffect(() => {
    let live = true
    setLandmarks([])
    if (!terrain) return
    import('../observatory/feeds').then(async ({ table }) => {
      const data = await Promise.allSettled(
        [
          ...(props.dataLayers?.landings ? ['landers'] : []),
          ...(world === 'Mars' && props.dataLayers?.rovers ? ['rover', 'rover2'] : []),
        ].map(table),
      )
      const filtered = data
        .flatMap((x) => (x.status === 'fulfilled' ? x.value : []))
        .filter((r) => r.kind === world || r.kind === 'Mars traverse')
        .map(siteFor)
        .filter((v): v is Site => !!v)
      if (live) setLandmarks(filtered)
    })
    return () => {
      live = false
    }
  }, [world, props.dataLayers?.landings, props.dataLayers?.rovers])
  sites.current = landmarks
  chosen.current = picked
  useEffect(() => {
    const area = host.current!
    const canvas = glCanvas.current!
    const overlay = overlayCanvas.current!
    const ctx = overlay.getContext('2d')!
    const gl = (canvas.getContext('webgl2', { antialias: true, alpha: true }) ??
      canvas.getContext('webgl', { antialias: true, alpha: true })) as WebGLRenderingContext | null
    if (!gl) {
      setGlError('WebGL is unavailable in this browser.')
      return
    }

    let disposed = false
    let width = 1
    let height = 1
    let dpr = 1
    const entry = navigation?.enter('solar')
    let az = entry?.angle?.az ?? -0.35
    let tilt = entry?.angle?.tilt ?? 0.62
    let zoom = entry?.value ?? 1
    let frameId = 0
    let dirty = true
    let lastEvents = reports.current
    let previous: Props | undefined
    let particles: Point3[] = []
    let sampleTime = -Infinity

    const starProg = createProgram(gl, STAR_VS, STAR_FS)
    const sphereProg = createProgram(gl, SPHERE_VS, SPHERE_FS)
    const ringProg = createProgram(gl, RING_VS, RING_FS)
    const lineProg = createProgram(gl, LINE_VS, LINE_FS)

    const sphere = buildSphereMesh(48, 80)
    const sphereVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo)
    gl.bufferData(gl.ARRAY_BUFFER, sphere.vertices, gl.STATIC_DRAW)
    const sphereIbo = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIbo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW)

    const ring = buildRingMesh(1.38, 2.38, 72)
    const ringVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, ringVbo)
    gl.bufferData(gl.ARRAY_BUFFER, ring.vertices, gl.STATIC_DRAW)
    const ringIbo = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ringIbo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ring.indices, gl.STATIC_DRAW)

    const stars = buildSolarStars(3200, 17)
    const starVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, starVbo)
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW)
    const starCount = stars.length / 5

    const dynVbo = gl.createBuffer()!

    // White 1x1 fallback texture + async planet textures
    const fallbackTex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, fallbackTex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]),
    )
    const textures = new Map<string, WebGLTexture>()
    let detailed: string | undefined
    let hd: WebGLTexture | undefined
    async function detail(name: string) {
      detailed = name
      const width = Math.min(gl!.getParameter(gl!.MAX_TEXTURE_SIZE), 4096)
      try {
        const response = await fetch('/solar/' + name + '8.jpg')
        if (!response.ok) return
        const bitmap = await createImageBitmap(await response.blob(), {
          resizeWidth: width,
          resizeHeight: width / 2,
          resizeQuality: 'high',
        })
        if (!disposed && detailed === name) {
          hd = gl!.createTexture()!
          gl!.bindTexture(gl!.TEXTURE_2D, hd)
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB, gl!.RGB, gl!.UNSIGNED_BYTE, bitmap)
          gl!.generateMipmap(gl!.TEXTURE_2D)
          gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR)
          dirty = true
        }
        bitmap.close()
      } catch {
        /* The overview texture remains usable offline. */
      }
    }
    for (const name of PLANET_TEXTURES) {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        if (disposed) return
        const tex = gl.createTexture()!
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        textures.set(name, tex)
        dirty = true
      }
      img.src = `/solar/${name}.jpg`
    }

    function resize() {
      width = Math.max(1, area.clientWidth)
      height = Math.max(1, area.clientHeight)
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      overlay.width = Math.round(width * dpr)
      overlay.height = Math.round(height * dpr)
      dirty = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(area)
    resize()

    let hits: ReturnType<typeof drawSites> = []
    let tap: { x: number; y: number } | undefined
    let lastSurface = false
    let priorTrack: Orbiter | undefined
    let priorSite: Site | undefined
    focusSite.current = (site) => {
      if (site) {
        const view = surfaceAngles(site)
        az = view.az
        tilt = view.tilt
      }
      zoom = site?.path ? 37 : 28
      pick(site)
      dirty = true
    }
    function adjust(n: number) {
      const current = last.current
      const next = zoom * n
      if (current.active.kind === 'Moon' || current.webbFrame) {
        if (next < 0.38) {
          const parent = current.catalog.map.get(current.active.parent ?? 'Earth')
          if (parent) current.select(parent)
          return
        }
      } else if (current.active.name === 'Earth' || next < 1) {
        if (navigation?.move('solar', next, { az, tilt })) return
      }
      zoom = clamp(next, 0.06, 84)
      dirty = true
    }
    function reset() {
      zoom = 1
      navigation?.move('solar', 1)
      az = -0.35
      tilt = 0.62
      dirty = true
    }
    props.camera.current = { zoom: adjust, reset }

    const pointers = new Map<number, { x: number; y: number }>()
    function start(e: PointerEvent) {
      if ((e.target as HTMLElement).closest('button,select,.surface-tools')) return
      tap = pointers.size ? undefined : { x: e.clientX, y: e.clientY }
      area.setPointerCapture(e.pointerId)
      area.classList.add('dragging')
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    function move(e: PointerEvent) {
      const p = pointers.get(e.pointerId)
      if (!p) return
      const x = e.clientX
      const y = e.clientY
      if (pointers.size === 1) {
        az -= (x - p.x) * 0.006
        tilt = clamp(tilt + (y - p.y) * 0.006, -1.48, 1.48)
        dirty = true
      } else {
        const other = [...pointers.values()].find((v) => v !== p)!
        adjust(
          Math.hypot(x - other.x, y - other.y) / Math.max(1, Math.hypot(p.x - other.x, p.y - other.y)),
        )
      }
      pointers.set(e.pointerId, { x, y })
    }
    function end(e: PointerEvent) {
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5) {
        const box = area.getBoundingClientRect()
        const hit = hits.find(
          (h) => Math.hypot(e.clientX - box.left - h.x, e.clientY - box.top - h.y) < 10,
        )
        if (hit) focusSite.current(hit.site)
      }
      tap = undefined
      pointers.delete(e.pointerId)
      if (!pointers.size) area.classList.remove('dragging')
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      adjust(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002))
    }
    area.addEventListener('pointerdown', start)
    area.addEventListener('pointermove', move)
    area.addEventListener('lostpointercapture', end)
    area.addEventListener('wheel', wheel, { passive: false })

    function drawLineData(
      mode: number,
      data: Float32Array,
      count: number,
      vp: Float32Array,
      color: [number, number, number, number],
      pointSize = 1,
      round = false,
    ) {
      if (count <= 0) return
      gl!.useProgram(lineProg.program)
      gl!.uniformMatrix4fv(lineProg.uniform('u_vp'), false, vp)
      gl!.uniform1f(lineProg.uniform('u_pointSize'), pointSize)
      gl!.uniform4fv(lineProg.uniform('u_color'), color)
      gl!.uniform1f(lineProg.uniform('u_round'), round ? 1 : 0)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, dynVbo)
      gl!.bufferData(gl!.ARRAY_BUFFER, data.subarray(0, count * 3), gl!.DYNAMIC_DRAW)
      const loc = lineProg.attrib('a_pos')
      gl!.enableVertexAttribArray(loc)
      gl!.vertexAttribPointer(loc, 3, gl!.FLOAT, false, 0, 0)
      gl!.drawArrays(mode, 0, count)
      gl!.disableVertexAttribArray(loc)
    }

    function drawSphere(
      vp: Float32Array,
      center: Vec3,
      radius: number,
      texKey: string | null,
      tint: [number, number, number],
      sunPos: Vec3,
      eye: Vec3,
      isSun: boolean,
      atmo: number,
      selected: boolean,
      spin: number,
    ) {
      const tex = texKey ? (texKey === detailed && hd ? hd : textures.get(texKey)) : undefined
      gl!.useProgram(sphereProg.program)
      gl!.uniformMatrix4fv(sphereProg.uniform('u_vp'), false, vp)
      gl!.uniform3f(sphereProg.uniform('u_center'), center[0], center[1], center[2])
      gl!.uniform1f(sphereProg.uniform('u_radius'), radius)
      gl!.uniform1f(sphereProg.uniform('u_spin'), spin)
      gl!.uniform3f(sphereProg.uniform('u_tint'), tint[0], tint[1], tint[2])
      gl!.uniform3f(sphereProg.uniform('u_sunPos'), sunPos[0], sunPos[1], sunPos[2])
      gl!.uniform3f(sphereProg.uniform('u_eye'), eye[0], eye[1], eye[2])
      gl!.uniform1f(sphereProg.uniform('u_isSun'), isSun ? 1 : 0)
      gl!.uniform1f(sphereProg.uniform('u_atmo'), atmo)
      gl!.uniform1f(sphereProg.uniform('u_selected'), selected ? 1 : 0)
      gl!.uniform1f(sphereProg.uniform('u_hasTex'), tex ? 1 : 0)
      gl!.activeTexture(gl!.TEXTURE0)
      gl!.bindTexture(gl!.TEXTURE_2D, tex ?? fallbackTex)
      gl!.uniform1i(sphereProg.uniform('u_tex'), 0)

      gl!.bindBuffer(gl!.ARRAY_BUFFER, sphereVbo)
      const locPos = sphereProg.attrib('a_pos')
      const locNorm = sphereProg.attrib('a_norm')
      const locUv = sphereProg.attrib('a_uv')
      gl!.enableVertexAttribArray(locPos)
      gl!.vertexAttribPointer(locPos, 3, gl!.FLOAT, false, 32, 0)
      gl!.enableVertexAttribArray(locNorm)
      gl!.vertexAttribPointer(locNorm, 3, gl!.FLOAT, false, 32, 12)
      gl!.enableVertexAttribArray(locUv)
      gl!.vertexAttribPointer(locUv, 2, gl!.FLOAT, false, 32, 24)
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, sphereIbo)
      gl!.drawElements(gl!.TRIANGLES, sphere.indices.length, gl!.UNSIGNED_SHORT, 0)
      gl!.disableVertexAttribArray(locPos)
      gl!.disableVertexAttribArray(locNorm)
      gl!.disableVertexAttribArray(locUv)
    }

    function drawRing(
      vp: Float32Array,
      center: Vec3,
      radius: number,
      tiltRad: number,
      color: [number, number, number],
      alpha: number,
    ) {
      gl!.useProgram(ringProg.program)
      gl!.uniformMatrix4fv(ringProg.uniform('u_vp'), false, vp)
      gl!.uniform3f(ringProg.uniform('u_center'), center[0], center[1], center[2])
      gl!.uniform1f(ringProg.uniform('u_radius'), radius)
      gl!.uniform1f(ringProg.uniform('u_tilt'), tiltRad)
      gl!.uniform3f(ringProg.uniform('u_color'), color[0], color[1], color[2])
      gl!.uniform1f(ringProg.uniform('u_alpha'), alpha)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, ringVbo)
      const locPos = ringProg.attrib('a_pos')
      const locUv = ringProg.attrib('a_uv')
      gl!.enableVertexAttribArray(locPos)
      gl!.vertexAttribPointer(locPos, 3, gl!.FLOAT, false, 20, 0)
      gl!.enableVertexAttribArray(locUv)
      gl!.vertexAttribPointer(locUv, 2, gl!.FLOAT, false, 20, 12)
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, ringIbo)
      gl!.drawElements(gl!.TRIANGLES, ring.indices.length, gl!.UNSIGNED_SHORT, 0)
      gl!.disableVertexAttribArray(locPos)
      gl!.disableVertexAttribArray(locUv)
    }

    function draw() {
      frameId = requestAnimationFrame(draw)
      const now = last.current
      if (
        !dirty &&
        priorTrack === trackRef.current &&
        now.objects === previous?.objects &&
        now.time === previous.time &&
        now.webbTrack === previous.webbTrack &&
        lastEvents === reports.current &&
        now.deepSpace === previous.deepSpace &&
        now.webbFrame === previous.webbFrame &&
        now.dataLayers === previous.dataLayers &&
        now.layers === previous.layers &&
        now.active === previous.active &&
        now.landing === previous.landing &&
        now.focus === previous.focus
      )
        return

      const { time, active, layers, objects, focus, catalog } = now
      const dl = now.dataLayers ?? allDataLayers
      if (
        previous &&
        (previous.focus !== focus ||
          previous.active !== active ||
          previous.webbFrame !== now.webbFrame ||
          previous.layers.linear !== layers.linear)
      ) {
        zoom = 1
        navigation?.move('solar', 1)
      }
      if (now.active !== previous?.active) pick(undefined)
      if (now.landing && now.landing !== priorSite) focusSite.current(now.landing)
      priorSite = now.landing
      if (trackRef.current && trackRef.current !== priorTrack) {
        const position = orbitSample(trackRef.current, time)
        if (position) {
          az = (position.lon * Math.PI) / 180 - Math.PI / 2
          tilt = (position.lat * Math.PI) / 180
        }
        zoom = trackRef.current.key === 'Orion' ? 13 : 20
        pick(undefined)
      }
      priorTrack = trackRef.current
      previous = now
      dirty = false
      const globe = active.name === 'Moon' || active.name === 'Mars'
      const near = globe && zoom >= 12
      if (detailed && (!globe || detailed !== active.name.toLowerCase())) {
        if (hd) gl!.deleteTexture(hd)
        hd = undefined
        detailed = undefined
      }
      if (globe && zoom > 4 && !detailed) detail(active.name.toLowerCase())
      if (near !== lastSurface) {
        lastSurface = near
        setSurface(near)
      }
      hits = []

      const t = days(time)
      const mobile = width <= 760
      const sidebar = mobile ? 0 : Math.min(365, Math.max(292, width * 0.255))
      const shiftX = mobile ? 0 : (sidebar - 28) / width
      const shiftY = mobile ? 0.08 : 0

      const webb = Boolean(now.webbFrame ?? active.id === 'JWST')
      const { webbPosition, webbTrack, deepSpace } = now
      const local = webb || active.kind === 'Moon'
      const primary = objects[0]
      const earthObj = catalog.map.get('Earth')
      const earthHelio = earthObj ? state(elements(earthObj, t)).point : { x: 1, y: 0, z: 0 }

      const states = objects.map((obj) => {
        if (obj === primary) return { obj, p: { x: 0, y: 0, z: 0 }, el: null }
        if (obj.kind === 'Spacecraft') {
          if (isDeepSpaceId(obj.id)) {
            const mission = deepSpace?.missions.find((m) => m.id === obj.id)
            let st = mission ? deepSpaceState(mission, time, earthHelio) : null
            if (mission && st && layers.lightTime)
              st = deepSpaceState(mission, time - st.lightTimeSec * 1000, earthHelio)
            return { obj, p: st?.point ?? { x: 0, y: 0, z: 0 }, el: null, hidden: !st?.inRange }
          }
          if (webb) return { obj, p: webbPosition?.point ?? l2, el: null, hidden: !webbPosition }
          const er = Math.max(0.001, norm(earthHelio))
          const l2OffsetAu = layers.linear ? 0.01 : 0.24
          const phase = (t / 168) * Math.PI * 2
          const ux = earthHelio.x / er
          const uy = earthHelio.y / er
          const vx = -uy
          const vy = ux
          const halo = layers.linear ? 0.004 : 0.055
          return {
            obj,
            p: {
              x: earthHelio.x + ux * l2OffsetAu + vx * Math.cos(phase) * halo,
              y: earthHelio.y + uy * l2OffsetAu + vy * Math.cos(phase) * halo,
              z: earthHelio.z + Math.sin(phase) * halo * 0.7,
            },
            el: null,
          }
        }
        let el = elements(obj, t),
          p = state(el).point
        if (layers.lightTime && !local && obj.name !== 'Earth') {
          for (let i = 0; i < 2; i++) {
            const au = Math.hypot(p.x - earthHelio.x, p.y - earthHelio.y, p.z - earthHelio.z)
            el = elements(obj, t - (au * 499.004784) / 86400)
            p = state(el).point
          }
        }
        return { obj, el, p }
      })

      const target = states.find((s) => s.obj.id === active.id) ?? states[0]
      const reference = local ? Math.max(1, norm(target.p)) : 1
      const scaledVal = (d: number) =>
        webb ? d : layers.linear ? d / reference : Math.log1p((4 * d) / reference)
      const extent = webb
        ? 1100000
        : local
          ? Math.max(1, ...states.map((s) => norm(s.p)))
          : Math.max(32, Math.min(200, norm(target.p) * 1.12))
      const worldScale = 24 / Math.max(0.0001, scaledVal(extent))

      const toWorld = (p: Point3): Vec3 => mapSolarWorld(p, reference, layers.linear, webb, worldScale)

      // Ease toward the selected world as its apparent radius grows.
      const weight = focus ? Math.min(1, zoom * 2) : centerWeight(zoom)
      const focusCenter: Vec3 =
        webb && (!focus || !webbPosition)
          ? toWorld({ x: 920000, y: 0, z: 0 })
          : (toWorld(target.p).map((v) => v * weight) as Vec3)
      const approach = active.name === 'Earth' ? Math.min(1, Math.max(0, (zoom - 1) / 7)) : 0
      const baseDist = focus ? 19 + 37 * approach : 56
      const camDist = globe
        ? Math.max(0.672, (focus ? 19 + 37 * Math.min(1, zoom / 12) : 56) / zoom)
        : clamp(baseDist / zoom, 2.2, 420)
      const viewAz = webb ? az + 0.53 : az
      const eye: Vec3 = [
        focusCenter[0] + camDist * Math.cos(tilt) * Math.sin(viewAz),
        focusCenter[1] + camDist * Math.sin(tilt),
        focusCenter[2] + camDist * Math.cos(tilt) * Math.cos(viewAz),
      ]
      const aspect = width / height
      const fovY = (aspect >= 1 ? 45 : 58) * (Math.PI / 180)
      const view = lookAtMat4(eye, focusCenter, [0, 1, 0])
      const proj = applyNdcShift(
        perspectiveMat4(fovY, aspect, near ? 0.012 : 0.25, 1800),
        shiftX,
        shiftY,
      )
      const vp = multiplyMat4(proj, view)

      // 1. WebGL Clear & Starfield
      gl!.viewport(0, 0, canvas.width, canvas.height)
      gl!.clearColor(0, 0, 0, 0)
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT)

      gl!.disable(gl!.DEPTH_TEST)
      gl!.enable(gl!.BLEND)
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
      gl!.useProgram(starProg.program)
      gl!.uniformMatrix4fv(starProg.uniform('u_view'), false, view)
      gl!.uniformMatrix4fv(starProg.uniform('u_proj'), false, proj)
      gl!.uniform1f(starProg.uniform('u_dpr'), dpr)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, starVbo)
      const sDir = starProg.attrib('a_dir')
      const sBr = starProg.attrib('a_bright')
      const sWm = starProg.attrib('a_warmth')
      gl!.enableVertexAttribArray(sDir)
      gl!.vertexAttribPointer(sDir, 3, gl!.FLOAT, false, 20, 0)
      gl!.enableVertexAttribArray(sBr)
      gl!.vertexAttribPointer(sBr, 1, gl!.FLOAT, false, 20, 12)
      gl!.enableVertexAttribArray(sWm)
      gl!.vertexAttribPointer(sWm, 1, gl!.FLOAT, false, 20, 16)
      gl!.drawArrays(gl!.POINTS, 0, starCount)
      gl!.disableVertexAttribArray(sDir)
      gl!.disableVertexAttribArray(sBr)
      gl!.disableVertexAttribArray(sWm)

      gl!.enable(gl!.DEPTH_TEST)
      gl!.depthFunc(gl!.LEQUAL)
      gl!.depthMask(false)

      // 2. Asteroid belt GPU point cloud
      if (!near && layers.belt && dl.asteroids && !local) {
        if (Math.abs(sampleTime - t) > 0.25) {
          particles = catalog.belt.map((b) => state(elements(b, t)).point)
          sampleTime = t
        }
        const beltVerts = new Float32Array(particles.length * 3)
        for (let j = 0; j < particles.length; j++) {
          const wp = toWorld(particles[j])
          beltVerts[j * 3] = wp[0]
          beltVerts[j * 3 + 1] = wp[1]
          beltVerts[j * 3 + 2] = wp[2]
        }
        drawLineData(
          gl!.POINTS,
          beltVerts,
          particles.length,
          vp,
          [0.88, 0.84, 0.76, 0.56],
          2.0 * dpr,
          true,
        )
      }

      // 3. GPU 3D Orbit Polylines & Deep Space / JWST Trajectories
      if (layers.paths && !near) {
        if (webb) {
          const l2W = toWorld(l2)
          drawLineData(
            gl!.LINES,
            new Float32Array([0, 0, 0, l2W[0], l2W[1], l2W[2]]),
            2,
            vp,
            [0.57, 0.74, 0.82, 0.52],
          )
          if (webbTrack && webbPosition) {
            const path = webbTrail(webbTrack, webbPosition)
            const verts = new Float32Array(path.length * 3)
            for (let i = 0; i < path.length; i++) {
              const wp = toWorld(path[i])
              verts[i * 3] = wp[0]
              verts[i * 3 + 1] = wp[1]
              verts[i * 3 + 2] = wp[2]
            }
            drawLineData(gl!.LINE_STRIP, verts, path.length, vp, hexToRgba(active.color, 0.94))
          }
        } else {
          for (const { obj, el, hidden } of states) {
            if (hidden) continue
            const current = obj.id === active.id
            if (el) {
              const e = local ? extent * 2 : Math.max(100, extent * 2)
              const pts = trajectory(el, e, current ? 480 : 200)
              const verts = new Float32Array(pts.length * 3)
              for (let i = 0; i < pts.length; i++) {
                const wp = toWorld(pts[i])
                verts[i * 3] = wp[0]
                verts[i * 3 + 1] = wp[1]
                verts[i * 3 + 2] = wp[2]
              }
              const col = current
                ? hexToRgba(obj.color, 0.96)
                : obj.kind === 'Planet'
                  ? ([0.55, 0.67, 0.8, 0.44] as [number, number, number, number])
                  : hexToRgba(obj.color, 0.58)
              drawLineData(gl!.LINE_STRIP, verts, pts.length, vp, col)
            } else if (obj.kind === 'Spacecraft' && isDeepSpaceId(obj.id) && deepSpace) {
              const mission = deepSpace.missions.find((m) => m.id === obj.id)
              if (mission) {
                const trail = deepSpaceTrail(mission)
                const verts = new Float32Array(trail.length * 3)
                for (let i = 0; i < trail.length; i++) {
                  const wp = toWorld(trail[i])
                  verts[i * 3] = wp[0]
                  verts[i * 3 + 1] = wp[1]
                  verts[i * 3 + 2] = wp[2]
                }
                drawLineData(
                  gl!.LINE_STRIP,
                  verts,
                  trail.length,
                  vp,
                  hexToRgba(mission.color, current ? 0.96 : 0.62),
                )
              }
            }
          }
          // JWST connector to Earth in heliocentric view
          if (!local && dl.jwst) {
            const earthSt = states.find((s) => s.obj.name === 'Earth')
            const jwstSt = states.find((s) => s.obj.id === 'JWST')
            if (earthSt && jwstSt) {
              const ew = toWorld(earthSt.p)
              const jw = toWorld(jwstSt.p)
              drawLineData(
                gl!.LINES,
                new Float32Array([ew[0], ew[1], ew[2], jw[0], jw[1], jw[2]]),
                2,
                vp,
                [1.0, 0.82, 0.45, 0.52],
              )
            }
          }
        }
      }

      // 4. 3D Textured Planet, Sun, Moon & Dwarf Spheres + Rings
      gl!.depthMask(true)
      gl!.enable(gl!.CULL_FACE)
      gl!.cullFace(gl!.BACK)
      gl!.disable(gl!.BLEND)

      const sunWorld: Vec3 = webb ? toWorld({ x: -1.5e8, y: 0, z: 0 }) : [0, 0, 0]
      const bodyRadiusScale = clamp(Math.pow(camDist / 56, 0.68), 0.18, 2.2)

      const projectedList: Array<{
        obj: SolarObject
        current: boolean
        world: Vec3
        worldR: number
        x: number
        y: number
        r: number
        depth: number
        hidden?: boolean
      }> = []

      for (const s of states) {
        const { obj, p } = s
        if (s.hidden || (near && s.obj !== active)) continue
        const current = obj.id === active.id
        const wp = toWorld(p)
        const baseR = webb
          ? obj.id === 'JWST'
            ? 0.48
            : 1.75
          : local
            ? obj === primary
              ? 1.85
              : 0.36
            : obj.kind === 'Spacecraft'
              ? 0.34
              : (sizes[obj.name] ?? (obj.kind === 'Comet' ? 0.24 : 0.28))
        const worldR =
          current && globe
            ? baseR * bodyRadiusScale * (1 - Math.min(1, zoom / 10)) + 0.62 * Math.min(1, zoom / 10)
            : current && obj.name === 'Earth'
              ? baseR * (bodyRadiusScale * (1 - approach) + 0.8 * approach)
              : baseR * bodyRadiusScale * (focus && current ? (obj.kind === 'Comet' ? 1.35 : 1.55) : 1)

        const isSun = obj.kind === 'Star'
        const isSpacecraft = obj.kind === 'Spacecraft'
        const texKey =
          !isSpacecraft && (PLANET_TEXTURES as readonly string[]).includes(textureName(obj))
            ? textureName(obj)
            : null
        const tintRgba = hexToRgba(obj.color, 1)
        const atmo =
          obj.name === 'Earth' ||
          obj.name === 'Venus' ||
          obj.name === 'Jupiter' ||
          obj.name === 'Saturn' ||
          obj.name === 'Uranus' ||
          obj.name === 'Neptune'
            ? 0.72
            : 0.16

        if (!isSpacecraft) {
          drawSphere(
            vp,
            wp,
            worldR,
            texKey,
            [tintRgba[0], tintRgba[1], tintRgba[2]],
            near && current ? eye : sunWorld,
            eye,
            isSun,
            atmo,
            current,
            current && globe ? 0 : (time / 86400000) * (isSun ? 0.18 : 0.45),
          )
        }

        // Major planetary moons in 3D when Moons layer is enabled
        if (!local && dl.moons && majorMoonNames[obj.name]) {
          const names = majorMoonNames[obj.name]
          const moons = catalog.moons.filter((m) => m.parent === obj.name && names.includes(m.name))
          moons.forEach((m, idx) => {
            const mel = elements(m, t)
            const orbitR = worldR * (1.75 + idx * 0.65)
            const ang = mel.mean + idx * 0.9
            const mx = wp[0] + Math.cos(ang) * orbitR
            const my = wp[1] + Math.sin(ang) * orbitR * 0.18
            const mz = wp[2] + Math.sin(ang) * orbitR
            drawSphere(
              vp,
              [mx, my, mz],
              Math.max(0.08 * bodyRadiusScale, worldR * 0.16),
              'moon',
              [0.85, 0.91, 1.0],
              sunWorld,
              eye,
              false,
              0.08,
              false,
              0,
            )
          })
        }

        const sp = projectSolarPoint(vp, wp, width, height)
        if (!sp) continue
        const distEye = Math.hypot(wp[0] - eye[0], wp[1] - eye[1], wp[2] - eye[2])
        const screenR = clamp(
          (worldR / Math.max(0.5, distEye)) * (height / (2 * Math.tan(fovY / 2))),
          5,
          68,
        )
        projectedList.push({
          obj,
          current,
          world: wp,
          worldR,
          x: sp.x,
          y: sp.y,
          r: screenR,
          depth: sp.depth,
        })
      }

      if (near && trackRef.current) {
        const body = projectedList.find((p) => p.current)
        const geometry = body && orbitGeometry(trackRef.current, time, body.world, body.worldR)
        if (geometry) {
          gl!.enable(gl!.DEPTH_TEST)
          drawLineData(
            gl!.LINE_STRIP,
            geometry.path,
            geometry.path.length / 3,
            vp,
            [1, 0.67, 0.17, 0.87],
          )
          drawLineData(gl!.POINTS, geometry.marker, 1, vp, [1, 0.9, 0.52, 1], 10 * dpr, true)
        }
      }
      lastEvents = reports.current
      if (!near && !local && dl.solarStorms) {
        gl!.enable(gl!.BLEND)
        gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE)
        gl!.depthMask(false)
        for (const r of lastEvents.rows) {
          const front = solarFront(r, time, Math.atan2(earthHelio.y, earthHelio.x))
          if (front)
            drawLineData(
              gl!.LINE_STRIP,
              new Float32Array(front.flatMap(toWorld)),
              front.length,
              vp,
              [1, 0.45, 0.11, 0.28],
            )
          if (r.source === 'flares' && r.at && Math.abs(time - Date.parse(r.at)) < 900000) {
            const f = 1 - Math.abs(time - Date.parse(r.at)) / 900000
            drawLineData(
              gl!.POINTS,
              new Float32Array(sunWorld),
              1,
              vp,
              [1, 0.5, 0.12, 0.34],
              (55 + 60 * f) * dpr,
              true,
            )
          }
        }
      }
      // 5. Transparent 3D Effects: Saturn & Uranus Rings, Earth Orbital Shells, Comet Tails
      gl!.disable(gl!.CULL_FACE)
      gl!.enable(gl!.BLEND)
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
      gl!.depthMask(false)

      for (const item of projectedList) {
        if (item.obj.name === 'Saturn') {
          drawRing(vp, item.world, item.worldR, 0.46, [0.92, 0.84, 0.66], 0.82)
        } else if (item.obj.name === 'Uranus') {
          drawRing(vp, item.world, item.worldR * 0.95, 1.42, [0.68, 0.9, 0.96], 0.48)
        }

        // Comet glowing anti-solar tail in 3D
        if (item.obj.kind === 'Comet') {
          const d = Math.hypot(item.world[0], item.world[1], item.world[2]) || 1
          const tailLen = item.worldR * 6.5
          const end: Vec3 = [
            item.world[0] + (item.world[0] / d) * tailLen,
            item.world[1] + (item.world[1] / d) * tailLen,
            item.world[2] + (item.world[2] / d) * tailLen,
          ]
          drawLineData(
            gl!.LINES,
            new Float32Array([item.world[0], item.world[1], item.world[2], end[0], end[1], end[2]]),
            2,
            vp,
            [0.45, 0.96, 0.86, 0.72],
          )
        }

        // Earth multi-layer orbital halo in Solar System view
        if (!local && item.obj.name === 'Earth' && hasAnyEarthLayer(dl)) {
          const shellColors: string[] = []
          if (dl.starlink) shellColors.push('#53e5ff')
          if (dl.satellites) shellColors.push('#bd98ff')
          if (dl.fragments) shellColors.push('#ffb65e')
          if (dl.rockets) shellColors.push('#ff7597')
          shellColors.forEach((col, idx) => {
            const sr = item.worldR * (1.42 + idx * 0.28)
            const segs = 36
            const verts = new Float32Array((segs + 1) * 3)
            const tiltR = 0.45 + idx * 0.35
            const cT = Math.cos(tiltR)
            const sT = Math.sin(tiltR)
            for (let i = 0; i <= segs; i++) {
              const a = (i / segs) * Math.PI * 2
              const x = Math.cos(a) * sr
              const z = Math.sin(a) * sr
              verts[i * 3] = item.world[0] + x
              verts[i * 3 + 1] = item.world[1] - z * sT
              verts[i * 3 + 2] = item.world[2] + z * cT
            }
            drawLineData(gl!.LINE_STRIP, verts, segs + 1, vp, hexToRgba(col, 0.65))
          })
        }
      }
      gl!.depthMask(true)

      // 6. Crisp 2D Canvas Overlay: Sun Corona Glow, Spacecraft Icons (JWST & Deep Space), L2 Pin
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // Sun radial corona glow
      const sunItem = projectedList.find((p) => p.obj.kind === 'Star')
      if (
        sunItem &&
        sunItem.x > -120 &&
        sunItem.x < width + 120 &&
        sunItem.y > -120 &&
        sunItem.y < height + 120
      ) {
        const glowR = Math.max(24, sunItem.r * 3.1)
        const grad = ctx.createRadialGradient(
          sunItem.x,
          sunItem.y,
          sunItem.r * 0.4,
          sunItem.x,
          sunItem.y,
          glowR,
        )
        grad.addColorStop(0, 'rgba(255, 224, 150, 0.55)')
        grad.addColorStop(0.35, 'rgba(255, 166, 64, 0.22)')
        grad.addColorStop(1, 'rgba(255, 130, 30, 0)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(sunItem.x, sunItem.y, glowR, 0, Math.PI * 2)
        ctx.fill()
      }

      // L2 marker in Webb rotating frame
      if (webb) {
        const l2Sp = projectSolarPoint(vp, toWorld(l2), width, height)
        if (l2Sp) {
          ctx.save()
          ctx.fillStyle = '#96ebff'
          ctx.beginPath()
          ctx.arc(l2Sp.x, l2Sp.y, 3.2, 0, Math.PI * 2)
          ctx.fill()
          if (layers.labels) {
            ctx.font = '600 12px "Inter Variable", sans-serif'
            ctx.textAlign = 'center'
            ctx.fillText('L2', l2Sp.x, l2Sp.y - 11)
          }
          ctx.restore()
        }
      }

      // Draw crisp diamond/hex beacons for Spacecraft (JWST + Deep Space probes)
      for (const item of projectedList) {
        if (item.obj.kind !== 'Spacecraft') continue
        ctx.save()
        ctx.translate(item.x, item.y)
        const sz = item.current ? 7.5 : 5.5
        ctx.fillStyle = item.obj.color
        ctx.strokeStyle = '#070c17'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(0, -sz)
        ctx.lineTo(sz * 0.85, 0)
        ctx.lineTo(0, sz)
        ctx.lineTo(-sz * 0.85, 0)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        if (item.current) {
          ctx.strokeStyle = item.obj.color
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.arc(0, 0, sz + 4.5, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.restore()
      }

      if (near) {
        const body = projectedList.find((x) => x.current)
        if (body) {
          const selection = chosen.current
          const list = selection
            ? [selection, ...sites.current.filter((s) => s.name !== selection.name)]
            : sites.current
          hits = drawSites(ctx, vp, eye, body.world, body.worldR, width, height, list, selection)
        }
        for (const marker of markers.current.values()) marker.style.display = 'none'
        return
      }
      // 7. Sync Accessible DOM Markers & Collision-Avoided Labels
      const shownIds = new Set<string>()
      const boxes = projectedList.map((p) => ({
        x: p.x - p.r,
        y: p.y - p.r,
        w: p.r * 2,
        h: p.r * 2,
      }))

      if (active.name === 'Earth')
        boxes.push({ x: width / 2 + sidebar / 2 - 175, y: mobile ? 50 : height - 90, w: 350, h: 90 })
      for (const { obj, x, y, r } of projectedList) {
        const marker = markers.current.get(obj.id)
        if (!marker) continue
        if (x < -12 || y < -12 || x > width + 12 || y > height + 12) {
          marker.style.display = 'none'
          continue
        }
        shownIds.add(obj.id)
        marker.style.display = ''
        marker.style.transform = `translate(${x}px,${y}px)`
        marker.style.setProperty('--diameter', Math.max(22, r * 2) + 'px')
      }
      for (const [id, marker] of markers.current.entries()) {
        if (!shownIds.has(id)) marker.style.display = 'none'
      }

      for (const { obj, current, x, y, r } of [...projectedList].sort(
        (a, b) => Number(b.current) - Number(a.current) || a.depth - b.depth,
      )) {
        const marker = markers.current.get(obj.id)
        if (!marker || marker.style.display === 'none') continue
        const label = marker.firstElementChild as HTMLElement
        label.style.display = layers.labels || current ? '' : 'none'
        if (!layers.labels && !current) continue
        const w = label.offsetWidth
        const h = label.offsetHeight
        const gap = r + (current ? 11 : 6)
        const candidates = [
          [x - w / 2, y + gap],
          [x - w / 2, y - gap - h],
          [x + gap, y - h / 2],
          [x - w - gap, y - h / 2],
          [x - w / 2, y + gap + 20],
          [x - w / 2, y - gap - h - 20],
        ]
        const best = candidates.find(
          ([a, b]) =>
            a > sidebar - 4 &&
            a + w < width &&
            b > 0 &&
            b + h < height &&
            !boxes.some((o) => a + w > o.x && a < o.x + o.w && b + h > o.y && b < o.y + o.h),
        )
        if (!best && !current) {
          label.style.display = 'none'
          continue
        }
        const [a, b] = best ?? [clamp(x - w / 2, 3, width - w - 3), clamp(y + gap, 0, height - h)]
        label.style.transform = `translate(${a - x}px,${b - y}px)`
        boxes.push({ x: a, y: b, w, h })
      }
    }

    draw()
    return () => {
      disposed = true
      if (hd) gl!.deleteTexture(hd)
      cancelAnimationFrame(frameId)
      observer.disconnect()
      area.removeEventListener('pointerdown', start)
      area.removeEventListener('pointermove', move)
      area.removeEventListener('lostpointercapture', end)
      area.removeEventListener('wheel', wheel)
      gl.deleteBuffer(sphereVbo)
      gl.deleteBuffer(sphereIbo)
      gl.deleteBuffer(ringVbo)
      gl.deleteBuffer(ringIbo)
      gl.deleteBuffer(starVbo)
      gl.deleteBuffer(dynVbo)
      gl.deleteTexture(fallbackTex)
      for (const tex of textures.values()) gl.deleteTexture(tex)
      props.camera.current = null
    }
  }, [])

  return (
    <div
      className="scene solar-scene solar-webgl"
      aria-label="Interactive 3D WebGL Solar System"
      ref={host}
    >
      <div className="galaxy" />
      {(props.webbFrame ?? props.active.id === 'JWST') && (
        <div className="webb-frame">
          Sun–Earth L2 <span>Rotating frame</span>
        </div>
      )}
      {props.layers.lightTime && !props.webbFrame && props.active.kind !== 'Moon' && (
        <span className="storm-note" style={{ bottom: 60 }}>
          Earth light delay · planets, minor bodies & probes
        </span>
      )}
      {!terrain && events.rows.some((r) => solarFront(r, props.time, 0)) && (
        <span className="storm-note">
          CME fronts · model{events.fallback.length ? ' · saved data' : ''}
        </span>
      )}
      {terrain && (
        <div className="surface-tools panel">
          {!surface ? (
            <button onClick={() => focusSite.current()}>Explore {world} surface</button>
          ) : (
            <>
              {props.dataLayers?.orbiters && (
                <select
                  aria-label={world + ' spacecraft'}
                  value={selectedTrack?.key || ''}
                  onChange={(e) => {
                    const next = orbiters.find((o) => o.key === e.target.value)
                    setCraft(next?.key)
                    if (next && !orbitSample(next, props.time)) props.seek(next.points[0][0])
                  }}
                >
                  <option value="">Spacecraft replay</option>
                  {orbiters
                    .filter((o) => o.world === world)
                    .map((o) => (
                      <option value={o.key} key={o.key}>
                        {o.name}
                      </option>
                    ))}
                </select>
              )}
              {selectedTrack && (
                <>
                  <input
                    type="range"
                    aria-label="Spacecraft sample"
                    min="0"
                    max={selectedTrack.points.length - 1}
                    value={Math.floor(selectedSample?.index ?? 0)}
                    onChange={(e) => props.seek(selectedTrack.points[+e.target.value][0])}
                  />
                  <small>
                    JPL Horizons ·{' '}
                    {selectedSample
                      ? Math.round(selectedSample.range).toLocaleString() + ' km from center'
                      : 'Outside saved range'}
                    {selectedTrack.key === 'Orion' ? ' · compressed distance' : ''}
                  </small>
                </>
              )}
              <select
                aria-label={world + ' landing site'}
                value={landmarks.findIndex((x) => x.name === picked?.name && x.lon === picked?.lon)}
                onChange={(e) => {
                  setCraft(undefined)
                  focusSite.current(landmarks[+e.target.value])
                }}
              >
                <option value="-1">
                  {world} · {landmarks.length} sites &amp; routes
                </option>
                {landmarks.map((x, i) => (
                  <option key={i} value={i}>
                    {x.name}
                    {x.path ? ' · route' : ''}
                  </option>
                ))}
              </select>
              {picked?.path && <Drive key={picked.name} data={picked.path} />}
              {picked && !picked.path && (
                <small>
                  {picked.lat.toFixed(3)}°, {picked.lon.toFixed(3)}° · {picked.info}
                </small>
              )}
              <button onClick={() => props.camera.current?.reset()}>Back to orbit</button>
            </>
          )}
        </div>
      )}
      <canvas ref={glCanvas} className="cesium-gl" />
      <canvas ref={overlayCanvas} className="cesium-overlay" />
      {glError && (
        <div className="loading" role="alert">
          {glError}
        </div>
      )}
      {props.objects.map((o) => (
        <button
          key={o.id}
          aria-label={'Select ' + o.name}
          style={{ '--color': o.color } as CSSProperties}
          ref={(node) => {
            if (node) markers.current.set(o.id, node)
            else markers.current.delete(o.id)
          }}
          onClick={() => props.select(o)}
          className={'solar-marker ' + (props.active.id === o.id ? 'highlight' : '')}
        >
          <span>{o.id === 'JWST' ? 'JWST' : o.name.split(' · ')[0]}</span>
        </button>
      ))}
    </div>
  )
}
