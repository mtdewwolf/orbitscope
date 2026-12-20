import { fieldKeys, pickPoint, type FieldKey } from './fields'
import type { CosmicObject, CosmicScale } from '../cosmos/catalog'
import type { DataLayers } from '../layers'
type Cloud = { vertices: Float32Array; lookup: Uint32Array; buffer: WebGLBuffer }
export function pointCloud(
  gl: WebGLRenderingContext,
  host: HTMLElement,
  redraw: () => void,
  select: (object: CosmicObject) => void,
  report: (s: string) => void,
) {
  const buffers = new Map<FieldKey, Cloud>(),
    pending = new Set<FieldKey>(),
    errors = new Set<FieldKey>()
  let worker: Worker | undefined,
    scope: CosmicScale = 'all',
    layers: DataLayers,
    matrix: Float32Array | undefined
  let start: { x: number; y: number } | undefined
  function status() {
    const count = [...buffers.values()].reduce((n, f) => n + f.lookup.length, 0)
    report(
      (count ? count.toLocaleString() + ' catalog points' : '') +
        (pending.size ? ' · loading…' : '') +
        (errors.size ? ' · unavailable ' + [...errors].join(', ') : ''),
    )
  }
  function load(key: FieldKey) {
    pending.add(key)
    if (!worker) {
      worker = new Worker(new URL('./field.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        const k: FieldKey = data.key
        if (!layers[k]) return
        if (data.object) {
          if (matrix) select(data.object)
          return
        }
        if (data.failed) {
          errors.add(k)
          pending.delete(k)
          status()
          return
        }
        if (scope !== data.scale) return
        pending.delete(k)
        const buffer = gl.createBuffer()!
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW)
        const previous = buffers.get(k)
        if (previous) gl.deleteBuffer(previous.buffer)
        buffers.set(k, { vertices: data.vertices, lookup: data.lookup, buffer })
        redraw()
        status()
      }
      worker.onerror = () => {
        for (const k of pending) errors.add(k)
        pending.clear()
        status()
      }
    }
    worker.postMessage({ key, scale: scope })
  }
  function begin(e: PointerEvent) {
    start = (e.target as Element).closest('button') ? undefined : { x: e.clientX, y: e.clientY }
  }
  function end(e: PointerEvent) {
    if (!start || !matrix || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return
    start = undefined
    const box = host.getBoundingClientRect()
    let radius = e.pointerType === 'touch' ? 10 : 5,
      best
    for (const [key, f] of buffers) {
      const match = pickPoint(
        f.vertices,
        matrix,
        box.width,
        box.height,
        e.clientX - box.left,
        e.clientY - box.top,
        radius,
      )
      if (match.index !== -1) {
        radius = match.radius
        best = { key, row: f.lookup[match.index] }
      }
    }
    if (best) worker?.postMessage(best)
  }
  host.addEventListener('pointerdown', begin)
  host.addEventListener('pointerup', end)
  return {
    draw(
      next: DataLayers,
      scale: CosmicScale,
      vp: Float32Array | undefined,
      render: (buffer: WebGLBuffer, n: number) => void,
    ) {
      matrix = vp
      if (!vp) return
      if (next !== layers || scale !== scope) {
        const changed = scale !== scope
        scope = scale
        layers = next
        for (const key of fieldKeys) {
          if (!layers[key] || changed) {
            const cloud = buffers.get(key)
            if (cloud) gl.deleteBuffer(cloud.buffer)
            buffers.delete(key)
            pending.delete(key)
            errors.delete(key)
          }
          if (layers[key] && !buffers.has(key) && !pending.has(key) && !errors.has(key)) load(key)
        }
        status()
      }
      for (const cloud of buffers.values()) render(cloud.buffer, cloud.lookup.length)
    },
    dispose() {
      worker?.terminate()
      for (const f of buffers.values()) gl.deleteBuffer(f.buffer)
      host.removeEventListener('pointerdown', begin)
      host.removeEventListener('pointerup', end)
    },
  }
}
