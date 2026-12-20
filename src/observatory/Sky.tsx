import { useEffect, useRef, useState, useMemo } from 'react'
import { Camera, LocateFixed, VideoOff } from 'lucide-react'
import {
  HorizonFromVector,
  RotateVector,
  Rotation_EQJ_HOR,
  Spherical,
  VectorFromSphere,
} from 'astronomy-engine'
import { observer, skyBodies } from './calculate'
import { type Body, deg } from '../orbits'
import { lookAtTime, presetLocations, type ObserverLocation } from '../passes'
import { archive } from './feeds'
import type { Datum } from './catalog'
type Props = {
  location: ObserverLocation
  setLocation: (o: ObserverLocation) => void
  time: number
  selected?: Datum
  watch: Datum[]
  satellites: Body[]
}
export function Sky({ location: o, setLocation, time, selected, watch, satellites }: Props) {
  const [stars, setStars] = useState<Datum[]>([])
  const [heading, turn] = useState(180),
    [pitch, tilt] = useState(32)
  const [cal, setCal] = useState(() => {
    try {
      const { yaw, pitch, fov } = JSON.parse(localStorage.getItem('skyCalibration') || '{}')
      if (Math.abs(yaw) <= 180 && Math.abs(pitch) <= 90 && fov >= 30 && fov <= 110)
        return { yaw: Number(yaw), pitch: Number(pitch), fov: Number(fov) }
    } catch {}
    return { yaw: 0, pitch: 0, fov: 90 }
  })
  useEffect(() => {
    localStorage.setItem('skyCalibration', JSON.stringify(cal))
  }, [cal])
  const [camera, toggle] = useState(false),
    [note, message] = useState('')
  const [layers, setLayers] = useState({ Stars: true, Planets: true, Tracked: true, Watchlist: true })
  const [tick, tock] = useState(Date.now)
  useEffect(() => {
    if (!layers.Tracked || !satellites.length) return
    const id = setInterval(() => tock(Date.now()), 1000)
    return () => clearInterval(id)
  }, [layers.Tracked, satellites.length])
  const directions = useMemo(() => {
    const date = new Date(time)
    const rotation = Rotation_EQJ_HOR(date, observer(o))
    const points = [...stars, ...watch, ...(selected ? [selected] : [])]
    return points.flatMap((star) => {
      if (star.ra == null || star.dec == null) return []
      const vector = VectorFromSphere(new Spherical(star.dec, star.ra, 1), date)
      const { lon, lat } = HorizonFromVector(RotateVector(rotation, vector), 'normal')
      return [{ star, azimuth: lon, altitude: lat, saved: watch.includes(star) }]
    })
  }, [stars, watch, selected, time, o])
  const planets = useMemo(() => skyBodies(time, o), [time, o])
  const target = selected ? directions.find((x) => x.star === selected) : undefined
  useEffect(() => {
    if (target) {
      turn(target.azimuth)
      tilt(target.altitude)
    }
  }, [selected, o])
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    archive('bright')
      .then(setStars)
      .catch(() => message('Star archive unavailable'))
  }, [])
  useEffect(() => {
    if (!camera) return
    let active = true,
      stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach((x) => x.stop())
    const hide = () => {
      if (document.hidden) toggle(false)
    }
    function orient(e: DeviceOrientationEvent) {
      if (e.alpha == null || e.beta == null || e.gamma == null) return
      const rad = Math.PI / 180,
        a = e.alpha * rad,
        b = e.beta * rad,
        c = e.gamma * rad
      turn(
        (360 +
          Math.atan2(
            -Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c),
            -Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c),
          ) /
            rad) %
          360,
      )
      tilt(Math.asin(-Math.cos(b) * Math.cos(c)) / rad)
      message('Approximate compass overlay · hold upright in portrait')
    }
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (!active) {
          stop()
          return
        }
        video.current!.srcObject = stream
        window.addEventListener('deviceorientationabsolute', orient as EventListener)
        message('Use sliders if your device has no absolute compass.')
      } catch {
        message('Camera unavailable. Use the manual sky view.')
        toggle(false)
      }
    }
    open()
    document.addEventListener('visibilitychange', hide)
    return () => {
      active = false
      stop()
      window.removeEventListener('deviceorientationabsolute', orient as EventListener)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [camera])
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.clearRect(0, 0, 900, 560)
    const labels: { x: number; y: number }[] = []
    const elevation = Math.min(90, Math.max(-90, pitch + (camera ? cal.pitch : 0))) * deg
    const focal = 450 / Math.tan((cal.fov * deg) / 2)
    function place(az: number, alt: number, label: string, r: number, color: string, force = false) {
      const dx = (az - heading - (camera ? cal.yaw : 0)) * deg
      const up = Math.sin(alt * deg),
        north = Math.cos(alt * deg) * Math.cos(dx)
      const depth = north * Math.cos(elevation) + up * Math.sin(elevation)
      if (depth <= 0) return
      const x = 450 + (focal * Math.cos(alt * deg) * Math.sin(dx)) / depth,
        y = 280 - (focal * (up * Math.cos(elevation) - north * Math.sin(elevation))) / depth
      if (x < 0 || x > 900 || y < 0 || y > 560) return
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.fill()
      if (label && (force || !labels.some((p) => Math.abs(x - p.x) < 130 && Math.abs(y - p.y) < 34))) {
        ctx.font = '600 21px sans-serif'
        ctx.textAlign = x > 710 ? 'right' : 'left'
        ctx.lineWidth = 4
        ctx.strokeStyle = '#040916'
        const tx = x + (x > 710 ? -10 : 10)
        ctx.strokeText(label, tx, y + 6)
        ctx.fillText(label, tx, y + 6)
        labels.push({ x, y })
      }
    }
    const horizon = Math.max(-1, Math.min(561, 280 + focal * Math.tan(elevation)))
    ctx.fillStyle = '#23546655'
    ctx.fillRect(0, horizon, 900, 560)
    ctx.fillStyle = '#7fc4cf'
    ctx.fillRect(0, horizon, 900, 1)
    if (layers.Planets) for (const p of planets) place(p.azimuth, p.altitude, p.name, 6, '#ffcc77', true)
    if (layers.Tracked)
      for (const satellite of satellites) {
        const pos = lookAtTime(
          satellite,
          { longitude: o.lon * deg, latitude: o.lat * deg, height: o.heightKm || 0 },
          tick,
        )
        if (pos && pos.elevationDeg >= 0)
          place(pos.azimuthDeg, pos.elevationDeg, satellite.name, 5, '#ff91c7', true)
      }
    for (const { star, azimuth, altitude, saved } of directions) {
      const highlight = star === selected || saved
      if (star !== selected && !(saved ? layers.Watchlist : layers.Stars)) continue
      place(
        azimuth,
        altitude,
        highlight || (star.mag ?? 9) < 2.7 ? star.name : '',
        highlight ? 6 : Math.max(1, 4 - (star.mag ?? 4) * 0.6),
        highlight ? '#65ffcd' : '#d2ebff',
        highlight,
      )
    }
  }, [directions, planets, o, heading, pitch, selected, tick, satellites, layers, cal, camera])
  function gps() {
    if (!navigator.geolocation) {
      message('Location unavailable')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setLocation({ lat: coords.latitude, lon: coords.longitude, label: 'My location' }),
      () => message('Location unavailable. Choose a city or set coordinates in Passes.'),
    )
  }
  return (
    <div className="obs-sky">
      <div className="obs-actions">
        <select
          aria-label="Observer"
          value={o.label}
          onChange={(e) => setLocation(presetLocations.find((p) => p.label === e.target.value)!)}
        >
          {![...presetLocations].some((p) => p.label === o.label) && <option>{o.label}</option>}
          {presetLocations.map((p) => (
            <option key={p.label}>{p.label}</option>
          ))}
        </select>
        <button onClick={gps}>
          <LocateFixed />
          Locate me
        </button>
        <button onClick={() => toggle(!camera)}>
          {camera ? <VideoOff /> : <Camera />}
          {camera ? 'Stop camera' : 'Camera overlay'}
        </button>
      </div>
      <div className="obs-actions" style={{ marginTop: 10 }}>
        {(Object.keys(layers) as (keyof typeof layers)[]).map((key) => (
          <button
            key={key}
            aria-pressed={layers[key]}
            onClick={() => setLayers({ ...layers, [key]: !layers[key] })}
          >
            {key}
          </button>
        ))}
      </div>
      {target && (
        <p>
          {selected?.name} · Az {target.azimuth.toFixed(1)}° · Alt {target.altitude.toFixed(1)}°{' '}
          {target.altitude < 0 ? ' · below horizon' : ''}
        </p>
      )}
      <div className="obs-view">
        <video autoPlay muted playsInline ref={video} />
        <canvas ref={canvas} width="900" height="560" />
      </div>
      <label>
        Azimuth {Math.round(heading)}°
        <input type="range" min={0} max={360} value={heading} onChange={(e) => turn(+e.target.value)} />
      </label>
      <label>
        Altitude {Math.round(pitch)}°
        <input type="range" min={-90} max={90} value={pitch} onChange={(e) => tilt(+e.target.value)} />
      </label>
      <details>
        <summary>Calibrate camera and field of view</summary>
        <small>
          Hold the camera upright. Align a known star or landmark. Compass offsets apply while the camera
          is on.
        </small>
        {(['yaw', 'pitch', 'fov'] as const).map((key) => (
          <label key={key}>
            {key === 'yaw' ? 'Heading offset' : key === 'pitch' ? 'Altitude offset' : 'Horizontal field'}{' '}
            {cal[key]}°
            <input
              type="range"
              min={key === 'yaw' ? -180 : key === 'pitch' ? -90 : 30}
              max={key === 'yaw' ? 180 : key === 'pitch' ? 90 : 110}
              value={cal[key]}
              onChange={(e) => setCal({ ...cal, [key]: +e.target.value })}
            />
          </label>
        ))}
        <button onClick={() => setCal({ yaw: 0, pitch: 0, fov: 90 })}>Reset calibration</button>
      </details>
      {layers.Tracked && (
        <small>
          Pink markers show estimated tracked orbits above the horizon, including objects too faint to
          see.{' '}
        </small>
      )}
      <small>
        {note ||
          'Approximate view · blue shading is below the horizon. Camera video stays on this device.'}
      </small>
    </div>
  )
}
