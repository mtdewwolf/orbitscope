import { useEffect, useMemo, useRef, useState } from 'react'
import type { Datum } from './catalog'
import { mappable } from '../universe/fields'

export function Distribution({
  rows,
  selected,
  pick,
  galaxies,
  maxZ = 0.1,
  initial = 0.05,
}: {
  rows: Datum[]
  selected: Datum
  pick: (r: Datum) => void
  galaxies: boolean
  maxZ?: number
  initial?: number
}) {
  const map = useRef<HTMLCanvasElement>(null)
  const [limit, change] = useState(initial)
  const points = useMemo(
    () =>
      rows.flatMap((row) => {
        if (!mappable(row)) return []
        if (galaxies && (!row.ly || !row.redshift || row.redshift > limit)) return []
        const angle = (row.ra! * Math.PI) / 180
        const depth = (row.redshift || 0) / limit
        // Galaxy distance and RA in polar coordinates. Transients use a rectangular sky chart.
        const x = galaxies ? 360 - 166 * depth * Math.sin(angle) : 720 - 2 * row.ra!
        const y = galaxies ? 180 - 166 * depth * Math.cos(angle) : 180 - 2 * row.dec!
        return [{ row, x, y }]
      }),
    [rows, limit, galaxies],
  )
  useEffect(() => {
    const ctx = map.current!.getContext('2d')!
    ctx.clearRect(0, 0, 720, 360)
    ctx.strokeStyle = '#293957'
    ctx.beginPath()
    if (galaxies) {
      for (let i = 1; i <= 4; i++) {
        const r = i * 41.5
        ctx.moveTo(360 + r, 180)
        ctx.arc(360, 180, r, 0, Math.PI * 2)
      }
    } else {
      for (let x = 90; x < 720; x += 90) {
        ctx.moveTo(x, 0)
        ctx.lineTo(x, 360)
      }
      for (let y = 60; y < 360; y += 60) {
        ctx.moveTo(0, y)
        ctx.lineTo(720, y)
      }
    }
    ctx.stroke()
    for (const { row, x, y } of points) {
      ctx.fillStyle = galaxies ? '#ffe2a591' : row.kind === 'Gamma-ray burst' ? '#f99b6c' : '#6be1ff'
      const r = galaxies ? 1.1 : 3
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    const hit = points.find((p) => p.row === selected)
    if (hit) {
      ctx.strokeStyle = '#71ffb6'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(hit.x, hit.y, 10, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.lineWidth = 1
    }
  }, [points, selected, galaxies])
  return (
    <div className="obs-model">
      <canvas
        width={720}
        height={360}
        style={{ width: '100%', cursor: 'crosshair', background: '#071121' }}
        ref={map}
        aria-label={galaxies ? 'Redshift distribution' : 'Transient sky map'}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const x = (720 * (e.clientX - rect.left)) / rect.width,
            y = (360 * (e.clientY - rect.top)) / rect.height
          let best = 22,
            match
          for (const p of points) {
            const d = Math.hypot(p.x - x, p.y - y)
            if (d < best) {
              match = p.row
              best = d
            }
          }
          if (match) pick(match)
        }}
      />
      {galaxies && (
        <label>
          Maximum redshift · {limit.toFixed(3)}
          <input
            aria-label="Maximum redshift"
            type="range"
            min={Math.min(0.001, maxZ / 1000)}
            max={maxZ}
            step={maxZ / 500}
            value={limit}
            onChange={(e) => change(+e.target.value)}
          />
        </label>
      )}
      <small>
        {points.length.toLocaleString()}{' '}
        {galaxies
          ? 'galaxies, clusters or quasars · angle shows right ascension, radius shows redshift. Sampling gaps can resemble voids.'
          : 'candidate positions · north up, right ascension increases to the left. Orange marks gamma-ray bursts.'}{' '}
        Select a point to inspect it.
      </small>
    </div>
  )
}
