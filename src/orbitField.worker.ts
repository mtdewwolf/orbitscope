import { json2satrec, propagate, type SatRec } from 'satellite.js'
import type { Entry } from './orbits'

let records: SatRec[] = []
self.onmessage = ({ data }: MessageEvent<Entry[] | number>) => {
  if (typeof data !== 'number') {
    records = data.map((entry) => json2satrec(entry))
    return
  }
  const date = new Date(data)
  const points = new Float32Array(records.length * 6)
  records.forEach((rec, i) => {
    const state = propagate(rec, date)
    if (!state) return
    const { position: p, velocity: v } = state
    const j = i * 6
    points[j] = p.x
    points[j + 1] = p.y
    points[j + 2] = p.z
    points[j + 3] = v.x
    points[j + 4] = v.y
    points[j + 5] = v.z
  })
  self.postMessage({ time: data, points }, { transfer: [points.buffer] })
}
