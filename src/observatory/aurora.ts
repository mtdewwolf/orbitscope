import { useEffect, useState } from 'react'
import { stamp } from './catalog.ts'

// Equirectangular, west to east with row zero at the north pole, matching globe and tile UVs.
export function ovalTexture(grid: number[][]) {
  const pixels = new Uint8Array(360 * 181 * 4)
  for (const [lon, lat, value] of grid) {
    const n = 4 * ((90 - lat) * 360 + ((lon + 540) % 360))
    if (value < 3) continue
    const t = Math.min(1, value / 55)
    pixels[n] = Math.round(220 * t * t)
    pixels[n + 1] = Math.round(245 * Math.sqrt(t))
    pixels[n + 2] = Math.round(160 * Math.sqrt(t) * (1 - t))
    pixels[n + 3] = 255
  }
  return pixels
}

export function useAurora(enabled: boolean) {
  const [forecast, show] = useState<{ data?: Uint8Array; label: string }>({ label: 'Loading aurora…' })
  useEffect(() => {
    if (!enabled) return
    let active = true
    async function load() {
      try {
        const { requestBatch } = await import('./feeds.ts')
        const { rows, fallback } = await requestBatch('aurora')
        if (!active) return
        if (!rows[0]?.series) throw Error()
        show({
          data: ovalTexture(rows[0].series),
          label: (fallback.length ? 'Saved · ' : '') + 'NOAA aurora · ' + stamp(rows[0].at),
        })
      } catch {
        if (active) show({ label: 'Aurora unavailable' })
      }
    }
    load()
    const id = setInterval(load, 300000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [enabled])
  return forecast
}
