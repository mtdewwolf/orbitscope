import { acquireCatalogWorker } from './workerClient'
import { fieldKeys, pickPoint, type FieldKey } from './fields'
import type { CosmicObject, CosmicScale } from '../cosmos/catalog'
import type { DataLayers } from '../layers'
type Cloud = {
  vertices: Float32Array
  lookup: Uint32Array
  buffer: WebGLBuffer
  lines?: WebGLBuffer
  lineCount: number
}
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
  let lease: ReturnType<typeof acquireCatalogWorker> | undefined,
    scope: CosmicScale = 'all',
    layers: DataLayers,
    matrix: Float32Array | undefined
  let start: { x: number; y: number } | undefined
  function disposeCloud(f: Cloud) {
    gl.deleteBuffer(f.buffer)
    if (f.lines) gl.deleteBuffer(f.lines)
  }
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
    if (!lease) {
      lease = acquireCatalogWorker()
      lease.client.onmessage = ({ data }) => {
        if (data.request) return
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
        if (previous) disposeCloud(previous)
        let lines
        if (data.lines?.length) {
          lines = gl.createBuffer()!
          gl.bindBuffer(gl.ARRAY_BUFFER, lines)
          gl.bufferData(gl.ARRAY_BUFFER, data.lines, gl.STATIC_DRAW)
        }
        // Only retain XYZ on the CPU for picking. Color and size are already on the GPU.
        const vertices = new Float32Array(data.lookup.length * 3)
        for (let i = 0, j = 0; i < data.vertices.length; i += 8) {
          vertices[j++] = data.vertices[i]
          vertices[j++] = data.vertices[i + 1]
          vertices[j++] = data.vertices[i + 2]
        }
        buffers.set(k, {
          vertices,
          lookup: data.lookup,
          buffer,
          lines,
          lineCount: (data.lines?.length ?? 0) / 3,
        })
        redraw()
        status()
      }
      lease.client.onerror = () => {
        for (const k of pending) errors.add(k)
        pending.clear()
        status()
      }
    }
    lease.client.postMessage({ key, scale: scope })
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
        3,
      )
      if (match.index !== -1) {
        radius = match.radius
        best = { key, row: f.lookup[match.index] }
      }
    }
    if (best) lease?.client.postMessage(best)
  }
  host.addEventListener('pointerdown', begin)
  host.addEventListener('pointerup', end)
  return {
    draw(
      next: DataLayers,
      scale: CosmicScale,
      vp: Float32Array | undefined,
      render: (buffer: WebGLBuffer, n: number) => void,
      renderLines: (buffer: WebGLBuffer, n: number) => void,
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
            if (cloud) disposeCloud(cloud)
            buffers.delete(key)
            pending.delete(key)
            errors.delete(key)
          }
          if (layers[key] && !buffers.has(key) && !pending.has(key) && !errors.has(key)) load(key)
        }
        status()
      }
      for (const cloud of buffers.values()) {
        if (cloud.lines) renderLines(cloud.lines, cloud.lineCount)
        render(cloud.buffer, cloud.lookup.length)
      }
    },
    dispose() {
      if (lease) {
        lease.client.onmessage = null
        lease.client.onerror = null
        lease.release()
      }
      for (const f of buffers.values()) disposeCloud(f)
      host.removeEventListener('pointerdown', begin)
      host.removeEventListener('pointerup', end)
    },
  }
}
