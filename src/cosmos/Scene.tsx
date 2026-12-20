import { filamentLines } from '../universe/fields'
import { pointCloud } from '../universe/pointCloud'
import type { DataLayers } from '../layers'
import { useNavigation } from '../universe/Navigation'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import {
  cosmicWorldPosition,
  voidOutline,
  exoplanetPosition,
  type CosmicObject,
  type Exoplanet,
  type Vec3,
} from './catalog'
import { applyNdcShift } from '../cesiumMath'
import {
  buildRingMesh,
  buildSolarStars,
  buildSphereMesh,
  lookAtMat4,
  multiplyMat4,
  perspectiveMat4,
  projectSolarPoint,
} from '../solar/webgl'

export type CosmosCamera = { zoom: (n: number) => void; reset: () => void }
export type CosmosViewMode = 'map' | 'system' | 'blackhole'

type Props = {
  layers: DataLayers
  scale: import('./catalog').CosmicScale
  objects: CosmicObject[]
  active: CosmicObject
  activePlanet: Exoplanet | null
  mode: CosmosViewMode
  time: number
  showPaths: boolean
  showLabels: boolean
  selectObject: (obj: CosmicObject) => void
  selectPlanet: (planet: Exoplanet) => void
  onEnterSolar?: () => void
  camera: RefObject<CosmosCamera | null>
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

// --- WebGL Shaders ---

const POINT_VS = `
attribute vec3 a_pos;
attribute vec4 a_col;
attribute float a_size;
uniform mat4 u_vp;
uniform float u_dpr;
uniform float u_scale;
varying vec4 v_col;
void main() {
  gl_Position = u_vp * vec4(a_pos, 1.0);
  float dist = max(6.0, gl_Position.w);
  gl_PointSize = clamp((a_size * u_scale / dist) * u_dpr, 1.2 * u_dpr, 26.0 * u_dpr);
  v_col = a_col;
}`

const POINT_FS = `
precision mediump float;
varying vec4 v_col;
void main() {
  float r = length(gl_PointCoord - vec2(0.5));
  if (r > 0.5) discard;
  float soft = pow(smoothstep(0.5, 0.0, r), 1.6);
  gl_FragColor = vec4(v_col.rgb, v_col.a * soft);
}`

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
  gl_PointSize = (1.0 + a_bright * 1.8) * u_dpr;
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
  vec3 tint = mix(vec3(0.75, 0.87, 1.0), vec3(1.0, 0.9, 0.76), v_warmth);
  gl_FragColor = vec4(tint * v_bright, soft * 0.92);
}`

const SPHERE_VS = `
attribute vec3 a_pos;
attribute vec3 a_norm;
attribute vec2 a_uv;
uniform mat4 u_vp;
uniform vec3 u_center;
uniform float u_radius;
varying vec3 v_worldPos;
varying vec3 v_norm;
void main() {
  vec3 wp = u_center + a_pos * u_radius;
  v_worldPos = wp;
  v_norm = normalize(a_norm);
  gl_Position = u_vp * vec4(wp, 1.0);
}`

const SPHERE_FS = `
precision highp float;
uniform vec3 u_color;
uniform vec3 u_lightPos;
uniform vec3 u_eye;
uniform float u_emissive;
uniform float u_blackhole;
uniform float u_selected;
varying vec3 v_worldPos;
varying vec3 v_norm;
void main() {
  vec3 n = normalize(v_norm);
  vec3 toEye = normalize(u_eye - v_worldPos);
  float facing = max(dot(n, toEye), 0.0);

  if (u_blackhole > 0.5) {
    // Event horizon black core + razor-thin Einstein photon ring at limb
    float photon = pow(1.0 - facing, 5.5);
    vec3 ring = vec3(1.0, 0.74, 0.34) * photon * 2.2;
    gl_FragColor = vec4(ring, 1.0);
    return;
  }

  if (u_emissive > 0.5) {
    float core = pow(facing, 0.45);
    vec3 hot = mix(u_color * 0.8, vec3(1.0, 0.98, 0.92), core * 0.72);
    gl_FragColor = vec4(hot, 1.0);
    return;
  }

  vec3 toLight = normalize(u_lightPos - v_worldPos);
  float ndl = dot(n, toLight);
  float diff = smoothstep(-0.18, 0.88, ndl);
  vec3 col = u_color * (0.22 + 0.88 * diff);
  float rim = pow(1.0 - facing, 2.4);
  col += mix(u_color, vec3(0.55, 0.85, 1.0), 0.4) * rim * (0.35 + 0.55 * diff);
  col += u_color * rim * u_selected * 0.6;
  gl_FragColor = vec4(col, 1.0);
}`

const DISK_VS = `
attribute vec3 a_pos;
attribute vec2 a_uv;
uniform mat4 u_vp;
uniform vec3 u_center;
uniform float u_radius;
uniform float u_tiltX;
uniform float u_tiltZ;
varying vec2 v_uv;
varying vec3 v_local;
void main() {
  float cx = cos(u_tiltX), sx = sin(u_tiltX);
  float cz = cos(u_tiltZ), sz = sin(u_tiltZ);
  vec3 p = a_pos;
  p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);
  v_uv = a_uv;
  v_local = a_pos;
  gl_Position = u_vp * vec4(u_center + p * u_radius, 1.0);
}`

const DISK_FS = `
precision highp float;
uniform vec3 u_innerColor;
uniform vec3 u_outerColor;
uniform float u_alpha;
uniform float u_phase;
uniform float u_doppler;
varying vec2 v_uv;
varying vec3 v_local;
void main() {
  float r = v_uv.x;
  float ang = atan(v_local.z, v_local.x);
  float fade = smoothstep(0.0, 0.14, r) * (1.0 - smoothstep(0.72, 1.0, r));
  float swirl = 0.72 + 0.28 * sin(ang * 3.0 - r * 14.0 + u_phase);
  float beam = 1.0 + u_doppler * 0.45 * cos(ang + 0.6);
  vec3 col = mix(u_innerColor, u_outerColor, pow(r, 0.75)) * swirl * beam;
  gl_FragColor = vec4(col, fade * u_alpha);
}`

const LINE_VS = `
attribute vec3 a_pos;
uniform mat4 u_vp;
void main() {
  gl_Position = u_vp * vec4(a_pos, 1.0);
}`

const LINE_FS = `
precision mediump float;
uniform vec4 u_color;
void main() {
  gl_FragColor = u_color;
}`

type Prog = {
  program: WebGLProgram
  attrib: (name: string) => number
  uniform: (name: string) => WebGLUniformLocation | null
}

function makeProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): Prog {
  const program = gl.createProgram()!
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vsSrc],
    [gl.FRAGMENT_SHADER, fsSrc],
  ] as const) {
    const sh = gl.createShader(type)!
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(`Cosmos WebGL shader error: ${gl.getShaderInfoLog(sh)}`)
    }
    gl.attachShader(program, sh)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Cosmos WebGL link error: ${gl.getProgramInfoLog(program)}`)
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

/** Build a procedural 3D Milky Way spiral particle cloud centered around Sagittarius A*'s map coordinates. */
function buildMilkyWayCloud(center: Vec3, count = 3400): Float32Array {
  let seed = 1337
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 0xffffffff
  }
  // Stride 8: x, y, z, r, g, b, a, size
  const out = new Float32Array(count * 8)
  const diskRadius = 21.5
  const tilt = 0.42
  const ct = Math.cos(tilt)
  const st = Math.sin(tilt)
  for (let i = 0; i < count; i++) {
    const arm = i % 4
    const t = Math.pow(rand(), 0.72)
    const r = t * diskRadius
    const angle = (arm * Math.PI) / 2 + t * 4.4 + (rand() - 0.5) * (0.55 + t * 0.45)
    const thickness = (1 - t * 0.65) * 1.45 * (rand() + rand() - 1)
    const lx = Math.cos(angle) * r
    const lz = Math.sin(angle) * r
    const ly = thickness
    const wx = center[0] + lx
    const wy = center[1] + ly * ct - lz * st
    const wz = center[2] + ly * st + lz * ct
    const coreFactor = Math.exp(-r / 4.8)
    const red = 0.56 + coreFactor * 0.44
    const grn = 0.74 + coreFactor * 0.22
    const blu = 0.98 - coreFactor * 0.25
    const alpha = 0.14 + coreFactor * 0.34 + rand() * 0.12
    const size = 24 + coreFactor * 26 + rand() * 14
    const k = i * 8
    out[k] = wx
    out[k + 1] = wy
    out[k + 2] = wz
    out[k + 3] = red
    out[k + 4] = grn
    out[k + 5] = blu
    out[k + 6] = alpha
    out[k + 7] = size
  }
  return out
}

/** Build procedural 3D particle clouds for all visible galaxies & nebulae in Cosmic Map mode. */
function buildCosmicParticles(objects: CosmicObject[]): Float32Array {
  const data: number[] = []
  let seed = 9001
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 0xffffffff
  }

  for (const obj of objects) {
    if (obj.archive) continue
    const c = cosmicWorldPosition(obj)
    const col1 = hexToRgb(obj.color)
    const col2 = hexToRgb(obj.accent ?? obj.color)

    if (obj.kind === 'Galaxy') {
      const count = obj.id === 'gal-milkyway' ? 80 : 170
      const rad = obj.id === 'gal-andromeda' ? 3.2 : obj.id === 'gal-ic1101' ? 3.4 : 2.1
      const tilt = ((obj.tiltDeg ?? 45) * Math.PI) / 180
      const ct = Math.cos(tilt)
      const st = Math.sin(tilt)
      const yaw = (obj.raDeg * Math.PI) / 180
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)

      for (let i = 0; i < count; i++) {
        let lx = 0
        let ly = 0
        let lz = 0
        const t = Math.pow(rand(), 0.75)
        if (obj.morphology === 'elliptical') {
          const u = rand() * Math.PI * 2
          const v = Math.acos(2 * rand() - 1)
          const rr = Math.pow(rand(), 1.6) * rad * 0.9
          lx = rr * Math.sin(v) * Math.cos(u) * 1.2
          ly = rr * Math.cos(v) * 0.75
          lz = rr * Math.sin(v) * Math.sin(u)
        } else if (obj.morphology === 'ring') {
          const a = rand() * Math.PI * 2
          const rr = i < count * 0.25 ? rand() * rad * 0.35 : rad * (0.78 + (rand() - 0.5) * 0.24)
          lx = Math.cos(a) * rr
          lz = Math.sin(a) * rr
          ly = (rand() - 0.5) * 0.22
        } else if (obj.morphology === 'irregular' || obj.morphology === 'merger') {
          const lobe = i % 2 === 0 ? -0.55 : 0.55
          const a = rand() * Math.PI * 2
          const rr = rand() * rad * 0.85
          lx = lobe + Math.cos(a) * rr
          lz = Math.sin(a) * rr
          ly = (rand() - 0.5) * rad * 0.45
        } else {
          // Spiral / barred spiral
          const arm = i % 2
          const r = t * rad
          const a = arm * Math.PI + t * 3.8 + (rand() - 0.5) * 0.55
          lx = Math.cos(a) * r
          lz = Math.sin(a) * r
          ly = (rand() - 0.5) * 0.25 * (1 - t * 0.5)
        }
        // Rotate by tilt + yaw
        const ty = ly * ct - lz * st
        const tz = ly * st + lz * ct
        const rx = lx * cy - tz * sy
        const rz = lx * sy + tz * cy
        const mixK = Math.min(1, t * 1.2)
        const rCol = col2[0] * (1 - mixK) + col1[0] * mixK
        const gCol = col2[1] * (1 - mixK) + col1[1] * mixK
        const bCol = col2[2] * (1 - mixK) + col1[2] * mixK
        data.push(
          c[0] + rx,
          c[1] + ty,
          c[2] + rz,
          rCol,
          gCol,
          bCol,
          0.52 + (1 - mixK) * 0.48,
          62 + (1 - mixK) * 52,
        )
      }
    } else if (obj.id === 'neb-hand') {
      // Illustrative synchrotron filaments extending from the pulsar at the wrist.
      const fingers = [[-1.15, 1.42], [-0.58, 2.45], [0, 2.85], [0.52, 2.58], [1.04, 2.03]]
      for (const [x,y] of fingers) {
        for (let i=0; i<90; i++) {
          const t=rand()
          const width=0.08+0.28*Math.sin(Math.PI*t)
          const a=x*t**1.4 + width*(rand()-0.5)
          const b=y*t + width*(rand()-0.5)
          data.push(c[0]+0.88*a+0.47*b, c[1]+0.88*b-0.47*a, c[2]+0.22*Math.sin(t*6+x)+width*(rand()-0.5),
            0.26+0.55*t, 0.73-0.42*t, 1, 0.28+0.3*rand(), 65+42*rand())
        }
      }
    } else if (obj.kind === 'Nebula') {
      const count = 115
      const rad = 2.05
      for (let i = 0; i < count; i++) {
        const u = rand() * Math.PI * 2
        const v = Math.acos(2 * rand() - 1)
        const rr = Math.pow(rand(), 0.7) * rad
        const lx = rr * Math.sin(v) * Math.cos(u) * (0.85 + 0.35 * Math.sin(u * 2))
        const ly = rr * Math.cos(v) * 0.9
        const lz = rr * Math.sin(v) * Math.sin(u)
        const m = rand()
        const rCol = col1[0] * m + col2[0] * (1 - m)
        const gCol = col1[1] * m + col2[1] * (1 - m)
        const bCol = col1[2] * m + col2[2] * (1 - m)
        data.push(
          c[0] + lx,
          c[1] + ly,
          c[2] + lz,
          rCol,
          gCol,
          bCol,
          0.42 + (1 - rr / rad) * 0.45,
          96 + rand() * 82,
        )
      }
    }
  }
  return new Float32Array(data)
}

export function CosmosScene(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const glCanvas = useRef<HTMLCanvasElement>(null)
  const overlayCanvas = useRef<HTMLCanvasElement>(null)
  const objMarkers = useRef(new Map<string, HTMLButtonElement>())
  const planetMarkers = useRef(new Map<string, HTMLButtonElement>())
  const navigation = useNavigation()
  const last = useRef(props)
  last.current = props
  const [fieldStatus, status] = useState('')
  const [glError, setGlError] = useState('')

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

    let width = 1
    let height = 1
    let dpr = 1
    const entry = navigation?.enter('cosmos')
    let az = entry?.angle?.az ?? 0.52
    let tilt = entry?.angle?.tilt ?? 0.44
    let zoom = entry?.value ?? 1
    let frameId = 0
    let dirty = true
    let previous: Props | undefined
    const fields = pointCloud(
      gl,
      area,
      () => {
        dirty = true
      },
      (obj) => last.current.selectObject(obj),
      status,
    )
    let focusTarget: Vec3 = [0, 0, 0]

    const starProg = makeProgram(gl, STAR_VS, STAR_FS)
    const pointProg = makeProgram(gl, POINT_VS, POINT_FS)
    const sphereProg = makeProgram(gl, SPHERE_VS, SPHERE_FS)
    const diskProg = makeProgram(gl, DISK_VS, DISK_FS)
    const lineProg = makeProgram(gl, LINE_VS, LINE_FS)

    const sphere = buildSphereMesh(24, 36)
    const sphereVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo)
    gl.bufferData(gl.ARRAY_BUFFER, sphere.vertices, gl.STATIC_DRAW)
    const sphereIbo = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIbo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW)

    const disk = buildRingMesh(1.18, 4.4, 96)
    const diskVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, diskVbo)
    gl.bufferData(gl.ARRAY_BUFFER, disk.vertices, gl.STATIC_DRAW)
    const diskIbo = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, diskIbo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, disk.indices, gl.STATIC_DRAW)

    const stars = buildSolarStars(3600, 99)
    const starVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, starVbo)
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW)
    const starCount = stars.length / 5

    // Milky Way ambient spiral disk centered toward Sagittarius A*
    const mwCenter = cosmicWorldPosition({ raDeg: 266.417, decDeg: -29.008, distanceLy: 26670 })
    const mwData = buildMilkyWayCloud(mwCenter, 3400)
    const mwVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, mwVbo)
    gl.bufferData(gl.ARRAY_BUFFER, mwData, gl.STATIC_DRAW)
    const mwCount = mwData.length / 8

    const cosmicVbo = gl.createBuffer()!
    let cosmicCount = 0
    let cachedObjectsRef: CosmicObject[] | null = null

    const lineVbo = gl.createBuffer()!
    let outlineSelection: CosmicObject | undefined
    let boundary: Float32Array = new Float32Array()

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
    const ro = new ResizeObserver(resize)
    ro.observe(area)
    resize()

    function adjust(n: number) {
      const next = zoom * n
      const current = last.current
      if (
        current.mode === 'map' &&
        current.active.id === 'sys-sol' &&
        navigation?.move('cosmos', next, { az, tilt })
      )
        return
      zoom = clamp(next, 0.31, 15)
      dirty = true
    }
    function reset() {
      zoom = 1
      navigation?.move('cosmos', 1)
      az = 0.52
      tilt = 0.44
      dirty = true
    }
    props.camera.current = { zoom: adjust, reset }

    const pointers = new Map<number, { x: number; y: number }>()
    function start(e: PointerEvent) {
      if ((e.target as HTMLElement).closest('button')) return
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
        tilt = clamp(tilt + (y - p.y) * 0.006, -1.45, 1.45)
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
      pointers.delete(e.pointerId)
      if (!pointers.size) {area.classList.remove('dragging'); dirty = true}
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      adjust(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002))
    }
    area.addEventListener('pointerdown', start)
    area.addEventListener('pointermove', move)
    area.addEventListener('lostpointercapture', end)
    area.addEventListener('wheel', wheel, { passive: false })

    function drawPoints(vbo: WebGLBuffer, count: number, vp: Float32Array, scale: number) {
      if (count <= 0) return
      gl!.useProgram(pointProg.program)
      gl!.uniformMatrix4fv(pointProg.uniform('u_vp'), false, vp)
      gl!.uniform1f(pointProg.uniform('u_dpr'), dpr)
      gl!.uniform1f(pointProg.uniform('u_scale'), scale)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, vbo)
      const locPos = pointProg.attrib('a_pos')
      const locCol = pointProg.attrib('a_col')
      const locSize = pointProg.attrib('a_size')
      gl!.enableVertexAttribArray(locPos)
      gl!.vertexAttribPointer(locPos, 3, gl!.FLOAT, false, 32, 0)
      gl!.enableVertexAttribArray(locCol)
      gl!.vertexAttribPointer(locCol, 4, gl!.FLOAT, false, 32, 12)
      gl!.enableVertexAttribArray(locSize)
      gl!.vertexAttribPointer(locSize, 1, gl!.FLOAT, false, 32, 28)
      gl!.drawArrays(gl!.POINTS, 0, count)
      gl!.disableVertexAttribArray(locPos)
      gl!.disableVertexAttribArray(locCol)
      gl!.disableVertexAttribArray(locSize)
    }

    function drawLine(
      mode: number,
      verts: Float32Array | WebGLBuffer,
      count: number,
      vp: Float32Array,
      col: [number, number, number, number],
    ) {
      if (count <= 0) return
      gl!.useProgram(lineProg.program)
      gl!.uniformMatrix4fv(lineProg.uniform('u_vp'), false, vp)
      gl!.uniform4fv(lineProg.uniform('u_color'), col)
      if(verts instanceof Float32Array){
        gl!.bindBuffer(gl!.ARRAY_BUFFER, lineVbo)
        gl!.bufferData(gl!.ARRAY_BUFFER, verts.subarray(0, count * 3), gl!.DYNAMIC_DRAW)
      } else gl!.bindBuffer(gl!.ARRAY_BUFFER,verts)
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
      color: [number, number, number],
      lightPos: Vec3,
      eye: Vec3,
      emissive: boolean,
      blackhole: boolean,
      selected: boolean,
    ) {
      gl!.useProgram(sphereProg.program)
      gl!.uniformMatrix4fv(sphereProg.uniform('u_vp'), false, vp)
      gl!.uniform3f(sphereProg.uniform('u_center'), center[0], center[1], center[2])
      gl!.uniform1f(sphereProg.uniform('u_radius'), radius)
      gl!.uniform3f(sphereProg.uniform('u_color'), color[0], color[1], color[2])
      gl!.uniform3f(sphereProg.uniform('u_lightPos'), lightPos[0], lightPos[1], lightPos[2])
      gl!.uniform3f(sphereProg.uniform('u_eye'), eye[0], eye[1], eye[2])
      gl!.uniform1f(sphereProg.uniform('u_emissive'), emissive ? 1 : 0)
      gl!.uniform1f(sphereProg.uniform('u_blackhole'), blackhole ? 1 : 0)
      gl!.uniform1f(sphereProg.uniform('u_selected'), selected ? 1 : 0)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, sphereVbo)
      const locPos = sphereProg.attrib('a_pos')
      const locNorm = sphereProg.attrib('a_norm')
      gl!.enableVertexAttribArray(locPos)
      gl!.vertexAttribPointer(locPos, 3, gl!.FLOAT, false, 32, 0)
      gl!.enableVertexAttribArray(locNorm)
      gl!.vertexAttribPointer(locNorm, 3, gl!.FLOAT, false, 32, 12)
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, sphereIbo)
      gl!.drawElements(gl!.TRIANGLES, sphere.indices.length, gl!.UNSIGNED_SHORT, 0)
      gl!.disableVertexAttribArray(locPos)
      gl!.disableVertexAttribArray(locNorm)
    }

    function drawDisk(
      vp: Float32Array,
      center: Vec3,
      radius: number,
      tiltX: number,
      tiltZ: number,
      innerColor: [number, number, number],
      outerColor: [number, number, number],
      alpha: number,
      phase: number,
      doppler: number,
    ) {
      gl!.useProgram(diskProg.program)
      gl!.uniformMatrix4fv(diskProg.uniform('u_vp'), false, vp)
      gl!.uniform3f(diskProg.uniform('u_center'), center[0], center[1], center[2])
      gl!.uniform1f(diskProg.uniform('u_radius'), radius)
      gl!.uniform1f(diskProg.uniform('u_tiltX'), tiltX)
      gl!.uniform1f(diskProg.uniform('u_tiltZ'), tiltZ)
      gl!.uniform3f(diskProg.uniform('u_innerColor'), innerColor[0], innerColor[1], innerColor[2])
      gl!.uniform3f(diskProg.uniform('u_outerColor'), outerColor[0], outerColor[1], outerColor[2])
      gl!.uniform1f(diskProg.uniform('u_alpha'), alpha)
      gl!.uniform1f(diskProg.uniform('u_phase'), phase)
      gl!.uniform1f(diskProg.uniform('u_doppler'), doppler)
      gl!.bindBuffer(gl!.ARRAY_BUFFER, diskVbo)
      const locPos = diskProg.attrib('a_pos')
      const locUv = diskProg.attrib('a_uv')
      gl!.enableVertexAttribArray(locPos)
      gl!.vertexAttribPointer(locPos, 3, gl!.FLOAT, false, 20, 0)
      gl!.enableVertexAttribArray(locUv)
      gl!.vertexAttribPointer(locUv, 2, gl!.FLOAT, false, 20, 12)
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, diskIbo)
      gl!.drawElements(gl!.TRIANGLES, disk.indices.length, gl!.UNSIGNED_SHORT, 0)
      gl!.disableVertexAttribArray(locPos)
      gl!.disableVertexAttribArray(locUv)
    }

    function draw(nowMs: number) {
      frameId = requestAnimationFrame(draw)
      const current = last.current
      const animateAlways = current.mode === 'blackhole' || current.mode === 'system'
      if (
        !dirty &&
        !animateAlways &&
        previous &&
        current.objects === previous.objects &&
        current.layers === previous.layers &&
        current.scale === previous.scale &&
        current.active === previous.active &&
        current.activePlanet === previous.activePlanet &&
        current.mode === previous.mode &&
        current.showPaths === previous.showPaths &&
        current.showLabels === previous.showLabels
      )
        return

      if (previous && (previous.mode !== current.mode || previous.active.id !== current.active.id)) {
        if (current.active.id === 'sys-sol' || previous.active.id === 'sys-sol') {
          zoom = 1
          navigation?.move('cosmos', 1)
        }
        if (previous.mode !== current.mode) {
          zoom = 1
          tilt = current.mode === 'blackhole' ? 0.24 : 0.44
        }
      }
      previous = current
      dirty = false

      if (current.objects !== cachedObjectsRef) {
        cachedObjectsRef = current.objects
        const cloud = buildCosmicParticles(current.objects)
        gl!.bindBuffer(gl!.ARRAY_BUFFER, cosmicVbo)
        gl!.bufferData(gl!.ARRAY_BUFFER, cloud, gl!.STATIC_DRAW)
        cosmicCount = cloud.length / 8
      }

      const mobile = width <= 760
      const sidebar = mobile ? 0 : Math.min(365, Math.max(292, width * 0.255))
      const shiftX = mobile ? 0 : (sidebar - 28) / width
      const shiftY = mobile ? 0.08 : 0

      // Smoothly pan focusTarget in map mode toward active object
      const desiredTarget: Vec3 =
        current.mode === 'map'
          ? current.active.distanceLy > 0 || current.active.directionOnly
            ? cosmicWorldPosition(current.active)
            : [0, 0, 0]
          : [0, 0, 0]
      if (current.mode === 'map') {
        const dx = desiredTarget[0] - focusTarget[0]
        const dy = desiredTarget[1] - focusTarget[1]
        const dz = desiredTarget[2] - focusTarget[2]
        if (Math.hypot(dx, dy, dz) > 0.05) {
          focusTarget = [
            focusTarget[0] + dx * 0.14,
            focusTarget[1] + dy * 0.14,
            focusTarget[2] + dz * 0.14,
          ]
          dirty = true
        } else {
          focusTarget = desiredTarget
        }
      } else {
        focusTarget = [0, 0, 0]
      }

      const baseDist = current.mode === 'blackhole' ? 16 : current.mode === 'system' ? 32 : 68
      const camDist = clamp(baseDist / zoom, 4.5, 220)
      const eye: Vec3 = [
        focusTarget[0] + camDist * Math.cos(tilt) * Math.sin(az),
        focusTarget[1] + camDist * Math.sin(tilt),
        focusTarget[2] + camDist * Math.cos(tilt) * Math.cos(az),
      ]
      const aspect = width / height
      const fovY = (aspect >= 1 ? 46 : 58) * (Math.PI / 180)
      const view = lookAtMat4(eye, focusTarget, [0, 1, 0])
      const proj = applyNdcShift(perspectiveMat4(fovY, aspect, 0.25, 1600), shiftX, shiftY)
      const vp = multiplyMat4(proj, view)

      gl!.viewport(0, 0, canvas.width, canvas.height)
      gl!.clearColor(0, 0, 0, 0)
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT)

      // 1. Deep 3D Starfield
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

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      if (current.mode !== 'map') fields.draw(current.layers, current.scale, undefined, () => {}, () => {})
      // ===================== MODE A: BLACK HOLE RELATIVISTIC CLOSE-UP =====================
      if (current.mode === 'blackhole') {
        const bh = current.active
        const phase = nowMs * 0.0018
        const innerRgb = hexToRgb(bh.accent ?? '#ffe4a0')
        const outerRgb = hexToRgb(bh.color ?? '#ff6e27')

        gl!.enable(gl!.DEPTH_TEST)
        gl!.depthMask(true)
        gl!.disable(gl!.BLEND)
        drawSphere(vp, [0, 0, 0], 1.75, [0, 0, 0], [0, 0, 0], eye, false, true, false)

        // Relativistic accretion disk + gravitationally-lensed upper/lower photon halo
        gl!.enable(gl!.BLEND)
        gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE)
        gl!.depthMask(false)
        drawDisk(vp, [0, 0, 0], 1.75, 0.1, 0, [1.0, 0.94, 0.78], outerRgb, 0.95, phase, 1.0)
        // Lensed vertical halo ring (Gargantua-style light bending over the poles)
        drawDisk(vp, [0, 0, 0], 1.38, Math.PI / 2, az, innerRgb, outerRgb, 0.62, -phase * 0.7, 0.35)

        // Relativistic polar plasma jets emerging cleanly from north & south poles
        if (bh.hasJets) {
          const jetLen = 13.5
          const pole = 1.78
          const jetVerts = new Float32Array([0, pole, 0, 0, jetLen, 0, 0, -pole, 0, 0, -jetLen, 0])
          drawLine(gl!.LINES, jetVerts, 4, vp, [0.45, 0.88, 1.0, 0.82])
          // Subtle glowing jet cones on 2D overlay starting outside event horizon poles
          const pTop = projectSolarPoint(vp, [0, jetLen, 0], width, height)
          const pNorth = projectSolarPoint(vp, [0, pole, 0], width, height)
          const pSouth = projectSolarPoint(vp, [0, -pole, 0], width, height)
          const pBot = projectSolarPoint(vp, [0, -jetLen, 0], width, height)
          if (pTop && pNorth && pSouth && pBot) {
            ctx.save()
            const g1 = ctx.createLinearGradient(pNorth.x, pNorth.y, pTop.x, pTop.y)
            g1.addColorStop(0, 'rgba(130, 230, 255, 0.72)')
            g1.addColorStop(1, 'rgba(80, 180, 255, 0)')
            ctx.strokeStyle = g1
            ctx.lineWidth = 6
            ctx.beginPath()
            ctx.moveTo(pNorth.x, pNorth.y)
            ctx.lineTo(pTop.x, pTop.y)
            ctx.stroke()
            const g2 = ctx.createLinearGradient(pSouth.x, pSouth.y, pBot.x, pBot.y)
            g2.addColorStop(0, 'rgba(130, 230, 255, 0.72)')
            g2.addColorStop(1, 'rgba(80, 180, 255, 0)')
            ctx.strokeStyle = g2
            ctx.beginPath()
            ctx.moveTo(pSouth.x, pSouth.y)
            ctx.lineTo(pBot.x, pBot.y)
            ctx.stroke()
            ctx.restore()
          }
        }
        gl!.depthMask(true)

        // Hide map & exoplanet markers
        for (const m of objMarkers.current.values()) m.style.display = 'none'
        for (const m of planetMarkers.current.values()) m.style.display = 'none'
        return
      }

      // ===================== MODE B: INTERACTIVE 3D EXOPLANET SYSTEM =====================
      if (current.mode === 'system') {
        const sys = current.active
        const planets = sys.planets ?? []
        const maxAu = Math.max(0.05, ...planets.map((p) => p.semiMajorAu), sys.habitableOuterAu ?? 0)
        const scaleAu = (auVal: number) => 3.2 + 12.0 * (Math.log1p((auVal / maxAu) * 7) / Math.log1p(8))
        const mapOrbitPt = (pt: Vec3): Vec3 => {
          const d = Math.hypot(pt[0], pt[1], pt[2])
          if (!d) return [0, 0, 0]
          const r = scaleAu(d)
          return [(pt[0] / d) * r, (pt[1] / d) * r, (pt[2] / d) * r]
        }

        // Habitable Zone emerald annulus
        if (sys.habitableInnerAu && sys.habitableOuterAu && current.showPaths) {
          const rIn = scaleAu(sys.habitableInnerAu)
          const rOut = scaleAu(sys.habitableOuterAu)
          gl!.enable(gl!.DEPTH_TEST)
          gl!.depthMask(false)
          gl!.enable(gl!.BLEND)
          gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
          // Draw HZ inner & outer boundary circles
          for (const rr of [rIn, rOut]) {
            const segs = 96
            const v = new Float32Array((segs + 1) * 3)
            for (let i = 0; i <= segs; i++) {
              const a = (i / segs) * Math.PI * 2
              v[i * 3] = Math.cos(a) * rr
              v[i * 3 + 1] = 0
              v[i * 3 + 2] = Math.sin(a) * rr
            }
            drawLine(gl!.LINE_STRIP, v, segs + 1, vp, [0.33, 0.91, 0.65, 0.36])
          }
          // Subtle translucent green HZ band
          drawDisk(vp, [0, 0, 0], rIn / 1.18, 0, 0, [0.24, 0.85, 0.58], [0.24, 0.85, 0.58], 0.14, 0, 0)
        }

        // Host Star glowing 3D sphere
        gl!.enable(gl!.DEPTH_TEST)
        gl!.depthMask(true)
        gl!.disable(gl!.BLEND)
        const starRgb = hexToRgb(sys.color)
        drawSphere(vp, [0, 0, 0], 1.65, starRgb, [0, 0, 0], eye, true, false, false)

        // Pulsar spinning beams for PSR B1257+12
        if (sys.spectralType?.startsWith('PSR')) {
          const spin = nowMs * 0.008
          const bx = Math.cos(spin) * 9
          const bz = Math.sin(spin) * 9
          drawLine(
            gl!.LINES,
            new Float32Array([-bx, -5.5, -bz, bx, 5.5, bz]),
            2,
            vp,
            [0.5, 0.95, 1.0, 0.72],
          )
        }

        // Star corona glow on 2D overlay
        const starSp = projectSolarPoint(vp, [0, 0, 0], width, height)
        if (starSp) {
          const g = ctx.createRadialGradient(starSp.x, starSp.y, 12, starSp.x, starSp.y, 76)
          g.addColorStop(0, sys.color + 'aa')
          g.addColorStop(0.45, sys.color + '33')
          g.addColorStop(1, sys.color + '00')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(starSp.x, starSp.y, 76, 0, Math.PI * 2)
          ctx.fill()
        }

        // Exoplanet orbits & 3D spheres
        // Speed up exoplanet motion smoothly so orbits feel alive
        const simTime = current.time + nowMs * 600
        const shownPlanetIds = new Set<string>()
        for (const pl of planets) {
          const isActive = current.activePlanet?.id === pl.id
          if (current.showPaths) {
            const segs = 96
            const verts = new Float32Array((segs + 1) * 3)
            for (let i = 0; i <= segs; i++) {
              const pt = mapOrbitPt(exoplanetPosition(pl, (pl.periodDays * 86400000 * i) / segs))
              verts[i * 3] = pt[0]
              verts[i * 3 + 1] = pt[1]
              verts[i * 3 + 2] = pt[2]
            }
            const rgb = hexToRgb(pl.color)
            drawLine(gl!.LINE_STRIP, verts, segs + 1, vp, [
              rgb[0],
              rgb[1],
              rgb[2],
              isActive ? 0.95 : 0.45,
            ])
          }

          const wp = mapOrbitPt(exoplanetPosition(pl, simTime))
          const pRadius =
            clamp(0.28 + Math.log1p(pl.radiusEarth) * 0.24, 0.34, 1.05) * (isActive ? 1.25 : 1)
          const pRgb = hexToRgb(pl.color)
          gl!.depthMask(true)
          gl!.disable(gl!.BLEND)
          drawSphere(vp, wp, pRadius, pRgb, [0, 0, 0], eye, pl.type === 'Lava world', false, isActive)

          const sp = projectSolarPoint(vp, wp, width, height)
          const marker = planetMarkers.current.get(pl.id)
          if (marker && sp && sp.x > -10 && sp.x < width + 10 && sp.y > -10 && sp.y < height + 10) {
            shownPlanetIds.add(pl.id)
            marker.style.display = ''
            marker.style.transform = `translate(${sp.x}px,${sp.y}px)`
            marker.style.setProperty('--diameter', '28px')
            const label = marker.firstElementChild as HTMLElement | null
            if (label) {
              label.style.display = current.showLabels || isActive ? '' : 'none'
              label.style.transform = `translate(-50%, 16px)`
            }
          }
        }
        for (const [id, m] of planetMarkers.current.entries()) {
          if (!shownPlanetIds.has(id)) m.style.display = 'none'
        }
        for (const m of objMarkers.current.values()) m.style.display = 'none'
        return
      }

      // ===================== MODE C: 3D COSMIC MAP (STARS, NEBULAE, BLACK HOLES, GALAXIES) =====================
      for (const m of planetMarkers.current.values()) m.style.display = 'none'

      gl!.enable(gl!.DEPTH_TEST)
      gl!.depthMask(false)
      gl!.enable(gl!.BLEND)

      // Logarithmic distance reference rings centered on Sol (10 ly, 1k ly, 100k ly, 10M ly, 1B ly)
      if (current.showPaths) {
        gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
        for (const distLy of [10, 1000, 100000, 10e6, 1e9]) {
          const r = 4.4 * Math.log10(1 + distLy * 1.4)
          const segs = 96
          const verts = new Float32Array((segs + 1) * 3)
          for (let i = 0; i <= segs; i++) {
            const a = (i / segs) * Math.PI * 2
            verts[i * 3] = Math.cos(a) * r
            verts[i * 3 + 1] = 0
            verts[i * 3 + 2] = Math.sin(a) * r
          }
          drawLine(gl!.LINE_STRIP, verts, segs + 1, vp, [0.46, 0.64, 0.86, 0.16])
        }
      }

      // Milky Way spiral galaxy particle backdrop + all visible galaxies & nebulae clouds (additive glow!)
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE)
      if (current.layers.galaxies) drawPoints(mwVbo, mwCount, vp, 1.15)
      const preview = dirty || pointers.size > 0
      fields.draw(current.layers, current.scale, vp, (vbo, count) => {
        // A representative subset during pans, with full density on the settled frame.
        const n = preview && count > 100000 ? Math.ceil(count/32) : count
        drawPoints(vbo, n, vp, 0.8)
      }, (vbo,count) => drawLine(gl!.LINES, vbo, count, vp, [0.61,0.54,1,0.34]))
      drawPoints(cosmicVbo, cosmicCount, vp, 1.55)
      if (current.active !== outlineSelection) {
        outlineSelection = current.active
        boundary = current.active.spine ? filamentLines([current.active]) : voidOutline(current.active)
      }
      if (boundary.length && current.active.spine && current.layers.filaments) {
        drawLine(gl!.LINES, boundary, boundary.length / 3, vp, [1, 0.84, 0.44, 1])
      } else if (boundary.length && !current.active.spine && current.layers.voids) {
        drawLine(gl!.LINES, boundary, boundary.length / 3, vp, [0.45, 0.96, 0.84, 0.72])
      }

      // Render individual Star System & Black Hole 3D markers + relativistic mini-jets
      const projected: Array<{
        obj: CosmicObject
        x: number
        y: number
        depth: number
        active: boolean
      }> = []

      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA)
      for (const obj of current.objects) {
        const wp = cosmicWorldPosition(obj)
        const isActive = obj.id === current.active.id
        const rgb = hexToRgb(obj.color)

        if (obj.kind === 'Star system') {
          gl!.depthMask(true)
          gl!.disable(gl!.BLEND)
          const rad =
            obj.id === 'sys-sol' && isActive
              ? 0.36 / Math.max(1, zoom * 0.42)
              : 0.42 * (isActive ? 1.45 : 1)
          drawSphere(vp, wp, rad, rgb, wp, eye, true, false, isActive)
        } else if (obj.kind === 'Black hole') {
          gl!.depthMask(true)
          gl!.disable(gl!.BLEND)
          const rad = isActive ? 0.68 : 0.46
          drawSphere(vp, wp, rad, [0, 0, 0], wp, eye, false, true, isActive)
          gl!.depthMask(false)
          gl!.enable(gl!.BLEND)
          gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE)
          drawDisk(vp, wp, rad * 0.9, 0.45, 0, [1, 0.9, 0.65], rgb, 0.88, 0, 0.5)
          if (obj.hasJets) {
            drawLine(
              gl!.LINES,
              new Float32Array([wp[0], wp[1] - 2.3, wp[2], wp[0], wp[1] + 2.3, wp[2]]),
              2,
              vp,
              [0.45, 0.88, 1.0, 0.72],
            )
          }
        }

        const sp = projectSolarPoint(vp, wp, width, height)
        if (!sp || sp.x < -20 || sp.x > width + 20 || sp.y < -20 || sp.y > height + 20) continue
        projected.push({ obj, x: sp.x, y: sp.y, depth: sp.depth, active: isActive })

        // Subtle glow halo for stars & selection reticle on 2D overlay
        if (obj.kind === 'Star system' || isActive) {
          ctx.save()
          if (obj.kind === 'Star system') {
            const g = ctx.createRadialGradient(sp.x, sp.y, 2, sp.x, sp.y, isActive ? 24 : 15)
            g.addColorStop(0, obj.color + '99')
            g.addColorStop(1, obj.color + '00')
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, isActive ? 24 : 15, 0, Math.PI * 2)
            ctx.fill()
          }
          if (isActive) {
            ctx.strokeStyle = obj.color
            ctx.lineWidth = 1.6
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2)
            ctx.stroke()
          }
          ctx.restore()
        }
      }
      gl!.depthMask(true)

      // Sync accessible DOM markers + collision-avoided labels
      const shownIds = new Set<string>()
      const boxes: Array<{ x: number; y: number; w: number; h: number }> = []
      const sorted = [...projected].sort(
        (a, b) => Number(b.active) - Number(a.active) || a.depth - b.depth,
      )
      for (const item of sorted) {
        const marker = objMarkers.current.get(item.obj.id)
        if (!marker) continue
        shownIds.add(item.obj.id)
        marker.style.display = ''
        marker.style.transform = `translate(${item.x}px,${item.y}px)`
        marker.style.setProperty('--diameter', item.active ? '34px' : '24px')
        const label = marker.firstElementChild as HTMLElement | null
        if (!label) continue
        if (!current.showLabels && !item.active) {
          label.style.display = 'none'
          continue
        }
        label.style.display = ''
        const lw = label.offsetWidth || 84
        const lh = label.offsetHeight || 18
        const lx = item.x - lw / 2
        const ly = item.y + (item.active ? 20 : 14)
        const collides = boxes.some(
          (b) => lx + lw > b.x - 4 && lx < b.x + b.w + 4 && ly + lh > b.y - 3 && ly < b.y + b.h + 3,
        )
        if (collides && !item.active) {
          label.style.display = 'none'
          continue
        }
        label.style.transform = `translate(-50%, ${item.active ? 20 : 14}px)`
        boxes.push({ x: lx, y: ly, w: lw, h: lh })
      }
      for (const [id, marker] of objMarkers.current.entries()) {
        if (!shownIds.has(id)) marker.style.display = 'none'
      }
    }

    draw(performance.now())
    return () => {
      cancelAnimationFrame(frameId)
      ro.disconnect()
      area.removeEventListener('pointerdown', start)
      area.removeEventListener('pointermove', move)
      area.removeEventListener('lostpointercapture', end)
      area.removeEventListener('wheel', wheel)
      gl.deleteBuffer(sphereVbo)
      gl.deleteBuffer(sphereIbo)
      gl.deleteBuffer(diskVbo)
      gl.deleteBuffer(diskIbo)
      gl.deleteBuffer(starVbo)
      fields.dispose()
      gl.deleteBuffer(mwVbo)
      gl.deleteBuffer(cosmicVbo)
      gl.deleteBuffer(lineVbo)
      props.camera.current = null
    }
  }, [])

  const systemPlanets = props.mode === 'system' ? (props.active.planets ?? []) : []

  return (
    <div
      className="scene solar-scene solar-webgl cosmos-scene"
      aria-label="Interactive 3D Universe: Star Systems, Nebulae, Black Holes and Galaxies"
      ref={host}
    >
      <div className="galaxy" />
      <canvas ref={glCanvas} className="cesium-gl" />
      <canvas ref={overlayCanvas} className="cesium-overlay" />
      {fieldStatus && props.mode === 'map' && <div className="field-status">{fieldStatus}</div>}
      {glError && (
        <div className="loading" role="alert">
          {glError}
        </div>
      )}
      {props.mode === 'system' && (
        <div className="webb-frame">
          {props.active.name} <span>{props.active.spectralType ?? 'Exoplanet system'}</span>
        </div>
      )}
      {props.mode === 'blackhole' && (
        <div className="webb-frame">
          {props.active.name} <span>Relativistic event horizon &amp; accretion disk</span>
        </div>
      )}
      {props.objects.map((o) => (
        <button
          key={o.id}
          aria-label={'Select ' + o.name}
          style={{ '--color': o.color } as CSSProperties}
          ref={(node) => {
            if (node) objMarkers.current.set(o.id, node)
            else objMarkers.current.delete(o.id)
          }}
          onClick={() => props.selectObject(o)}
          className={'solar-marker cosmos-marker ' + (props.active.id === o.id ? 'highlight' : '')}
        >
          <span>{o.name.split(' (')[0]}</span>
        </button>
      ))}
      {systemPlanets.map((pl) => (
        <button
          key={pl.id}
          aria-label={'Select exoplanet ' + pl.name}
          style={{ '--color': pl.color } as CSSProperties}
          ref={(node) => {
            if (node) planetMarkers.current.set(pl.id, node)
            else planetMarkers.current.delete(pl.id)
          }}
          onClick={() => props.selectPlanet(pl)}
          className={
            'solar-marker cosmos-marker ' + (props.activePlanet?.id === pl.id ? 'highlight' : '')
          }
        >
          <span>{pl.name}</span>
        </button>
      ))}
    </div>
  )
}
