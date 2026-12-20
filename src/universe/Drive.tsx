import { useState } from 'react'
export function Drive({ data }: { data: number[][] }) {
  const [index, set] = useState(data.length - 1)
  const line = data.map(([, x, y]) => [x * Math.cos((data[0][2] * Math.PI) / 180), y])
  const left = Math.min(...line.map((p) => p[0])),
    top = Math.max(...line.map((p) => p[1]))
  const scale = Math.min(
    320 / (Math.max(...line.map((p) => p[0])) - left),
    164 / (top - Math.min(...line.map((p) => p[1]))),
  )
  const points = line.map(([x, y]) => [18 + (x - left) * scale, 18 + (top - y) * scale])
  const [sol, lon, lat, d] = data[index]
  return (
    <div className="obs-model drive">
      <svg viewBox="0 0 360 200">
        <polyline fill="none" stroke="#794846" strokeWidth="2" points={points.join(' ')} />
        <polyline
          fill="none"
          stroke="#ffad72"
          strokeWidth="2"
          points={points.slice(0, index + 1).join(' ')}
        />
        <circle cx={points[index][0]} cy={points[index][1]} r="5" fill="#fff" />
      </svg>
      <input
        aria-label="Drive waypoint"
        type="range"
        min="0"
        max={data.length - 1}
        value={index}
        onChange={(e) => set(+e.target.value)}
      />
      <small>
        Sol {sol} · {(d / 1000).toFixed(2)} km · {lat.toFixed(4)}°, {lon.toFixed(4)}°
      </small>
    </div>
  )
}
