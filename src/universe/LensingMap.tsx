import { useEffect, useRef, useState } from 'react'
import { archive } from '../observatory/feeds'
import './lensing.css'

const colors = [
  [6, 12, 35],
  [54, 54, 140],
  [179, 65, 160],
  [255, 149, 91],
  [255, 252, 198],
]
const clamp = (n: number) => Math.max(0, Math.min(127, n))
export function LensingMap({ lens }: { lens: { id: string; arcmin: number } }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [map, set] = useState<number[] | null>()
  const [limit, adjust] = useState(2)
  const [point, select] = useState([64, 64])
  useEffect(() => {
    let active = true
    archive('lens-' + lens.id)
      .then((grid) => {
        if (active) set(grid)
      })
      .catch(() => {
        if (active) set(null)
      })
    return () => {
      active = false
    }
  }, [lens.id])
  useEffect(() => {
    if (!map) return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const pixels = ctx.createImageData(128, 128)
    map.forEach((value, i) => {
      const v = Math.min(4, Math.max(0, value / limit) * 4)
      const n = Math.min(3, Math.floor(v))
      for (let c = 0; c < 3; c++)
        pixels.data[i * 4 + c] = colors[n][c] + (colors[n + 1][c] - colors[n][c]) * (v - n)
      pixels.data[i * 4 + 3] = 255
    })
    ctx.putImageData(pixels, 0, 0)
  }, [map, limit])
  if (!map) return <p>{map === null ? 'Mass map unavailable.' : 'Loading mass map…'}</p>
  const [x, y] = point
  return (
    <figure className="lens-map">
      <figcaption>Projected mass · {lens.arcmin}′ across</figcaption>
      <div className="lens-image">
        <canvas
          width="128"
          height="128"
          ref={canvas}
          tabIndex={0}
          aria-label="Lensing convergence. Tap or use the arrow keys to sample the map."
          onKeyDown={(e) => {
            const shift: Record<string, number[]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowDown: [0, 1],
              ArrowUp: [0, -1],
            }
            const move = shift[e.key]
            if (!move) return
            e.preventDefault()
            select([clamp(x + move[0]), clamp(y + move[1])])
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            select([
              clamp(Math.floor(((e.clientX - rect.left) * 128) / rect.width)),
              clamp(Math.floor(((e.clientY - rect.top) * 128) / rect.height)),
            ])
          }}
        />
        <i style={{ left: (x + 0.5) / 1.28 + '%', top: (y + 0.5) / 1.28 + '%' }} />
      </div>
      <div className="lens-scale" />
      <div className="lens-legend">
        <span>0</span>
        <strong aria-live="polite">κ {map[128 * y + x].toFixed(3)}</strong>
        <span>≥ {limit.toFixed(1)}</span>
      </div>
      <label>
        Color scale maximum
        <input
          type="range"
          min="0.2"
          max="10"
          step=".1"
          value={limit}
          onChange={(e) => adjust(+e.target.value)}
        />
      </label>
      <small>
        North up · East left. Tap or use arrow keys to sample convergence (κ). Bright regions have
        more projected mass, including dark and ordinary matter. Values are 4 × 4 pixel averages from
        the Diego v4 model.
      </small>
    </figure>
  )
}
