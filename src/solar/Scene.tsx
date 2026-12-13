import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { webbTrail, l2, type WebbTrack, type WebbState } from './webb'
import { starField } from '../earth'
import { days, elements, state, trajectory, type SolarObject, type Point3 } from './dynamics'
import { drawObject, loadSprites } from './paint'
import type { Catalog } from './catalog'
import { allDataLayers, hasAnyEarthLayer, type DataLayers } from '../layers'

export const solarLayers = { paths: true, labels: true, belt: true, linear: false }
export type SolarLayers = typeof solarLayers
export type SolarCamera = { zoom: (n: number) => void; reset: () => void }
type Props = {
  webbPosition: WebbState | null
  webbTrack?: WebbTrack | null
  webbFrame?: boolean
  dataLayers?: DataLayers
  catalog: Catalog
  objects: SolarObject[]
  active: SolarObject
  time: number
  layers: SolarLayers
  select: (obj: SolarObject) => void
  camera: RefObject<SolarCamera | null>
  focus: boolean
}
const sizes: Record<string, number> = {
  Sun: 32,
  Mercury: 5,
  Venus: 9,
  Earth: 10,
  Mars: 7,
  Jupiter: 23,
  Saturn: 17,
  Uranus: 13,
  Neptune: 14,
  Pluto: 6,
  Ceres: 5,
  Eris: 5.5,
  Haumea: 5,
  Makemake: 5,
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

export function SolarScene(props: Props) {
  const host = useRef<HTMLDivElement>(null),
    sky = useRef<HTMLCanvasElement>(null),
    scene = useRef<HTMLCanvasElement>(null)
  const markers = useRef(new Map<string, HTMLButtonElement>())
  const last = useRef(props)
  last.current = props
  useEffect(() => {
    const area = host.current!,
      canvas = scene.current!,
      ctx = canvas.getContext('2d')!
    let width = 0,
      height = 0,
      dpr = 1,
      az = -0.23,
      tilt = 0.66,
      zoom = 1,
      frame = 0,
      dirty = true
    let previous: Props | undefined
    let particles: Point3[] = [],
      sampleTime = -Infinity
    function resize() {
      width = area.clientWidth
      height = area.clientHeight
      dpr = Math.min(devicePixelRatio, 2)
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      starField(sky.current!, width, height, dpr)
      dirty = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(area)
    resize()
    loadSprites(() => {
      dirty = true
    })
    function adjust(n: number) {
      zoom = clamp(zoom * n, 0.03, 80)
      dirty = true
    }
    function reset() {
      zoom = 1
      az = -0.23
      tilt = 0.66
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
      const x = e.clientX,
        y = e.clientY
      if (pointers.size === 1) {
        az += (x - p.x) * 0.006
        tilt = clamp(tilt + (y - p.y) * 0.006, -1.57, 1.57)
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

    function draw() {
      frame = requestAnimationFrame(draw)
      const now = last.current
      if (
        !dirty &&
        now.objects === previous?.objects &&
        now.time === previous.time &&
        now.webbTrack === previous.webbTrack &&
        now.webbFrame === previous.webbFrame &&
        now.dataLayers === previous.dataLayers &&
        now.layers === previous.layers &&
        now.active === previous.active &&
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
      )
        zoom = 1
      previous = now
      dirty = false
      const t = days(time)
      const mobile = width <= 760
      const sidebar = mobile ? 0 : Math.min(365, Math.max(292, width * 0.255))
      const cx = (width + sidebar) / 2 - (mobile ? 0 : 14),
        cy = height * (mobile ? 0.43 : 0.5)
      const maxR = Math.min(
        (width - sidebar) * (mobile ? 0.43 : 0.421),
        height * (mobile ? 0.35 : 0.615),
      )
      const webb = Boolean(now.webbFrame ?? active.kind === 'Spacecraft')
      const { webbPosition, webbTrack } = now
      const local = webb || active.kind === 'Moon'
      const primary = objects[0]
      const earthObj = catalog.map.get('Earth')
      const earthHelio = earthObj ? state(elements(earthObj, t)).point : { x: 1, y: 0, z: 0 }
      const states = objects.map((obj) => {
        if (obj === primary) return { obj, p: { x: 0, y: 0, z: 0 }, el: null }
        if (obj.kind === 'Spacecraft') {
          if (webb) return { obj, p: webbPosition?.point ?? l2, el: null }
          // In heliocentric Solar System view, place JWST outside Earth along the anti-Sun L2 axis.
          const er = Math.max(0.001, norm(earthHelio))
          const l2OffsetAu = layers.linear ? 0.01 : 0.24
          const phase = (t / 168) * Math.PI * 2
          const ux = earthHelio.x / er,
            uy = earthHelio.y / er
          const vx = -uy,
            vy = ux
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
        const el = elements(obj, t)
        return { obj, el, p: state(el).point }
      })
      const target = states.find((s) => s.obj.id === active.id) ?? states[0]
      // Log spacing keeps the terrestrial planets readable alongside Neptune.
      const reference = local ? Math.max(1, norm(target.p)) : 1
      const scaled = (d: number) =>
        webb ? d : layers.linear ? d / reference : Math.log1p((4 * d) / reference)
      const extent = webb
        ? 1100000
        : local
          ? Math.max(...states.map((s) => norm(s.p)))
          : Math.max(32, norm(target.p) * 1.07)
      const unit = (maxR * zoom * (focus ? 2.1 : 1)) / scaled(extent)
      const angle = mobile ? clamp(tilt * 1.34, -1.57, 1.57) : tilt
      const viewAngle = webb ? az - 0.53 : az
      const ca = Math.cos(viewAngle),
        sa = Math.sin(viewAngle),
        ct = Math.cos(angle),
        st = Math.sin(angle)
      function rotate(p: Point3) {
        const d = norm(p)
        const scale = d ? (unit * scaled(d)) / d : 0
        const y = p.y * ca + p.x * sa
        return {
          x: (p.x * ca - p.y * sa) * scale,
          y: (-y * st - p.z * ct) * scale,
          z: (p.z * st - y * ct) * scale,
        }
      }
      const offset =
        focus && (!webb || webbPosition)
          ? rotate(target.p)
          : webb
            ? rotate({ x: 920000, y: 0, z: 0 })
            : { x: 0, y: 0 }
      function project(p: Point3) {
        const q = rotate(p)
        return { x: cx + q.x - offset.x, y: cy + q.y - offset.y, z: q.z }
      }
      ctx.clearRect(0, 0, width, height)
      const sizeScale = clamp(maxR / 408, 0.59, 1.3) * clamp(zoom ** 0.3, 0.5, 2.1)
      const center = project(states[0].p)
      const sprites = states.map(({ obj, p, el }) => {
        const current = obj.id === active.id
        const size = webb
          ? current
            ? 26
            : 51
          : local
            ? obj === primary
              ? 41
              : 8
            : obj.kind === 'Spacecraft'
              ? 9
              : (sizes[obj.name] ?? (obj.kind === 'Comet' ? 5 : 6))
        const r = Math.max(
          3.5,
          (focus && current ? Math.max(size * 2, obj.kind === 'Comet' ? 18 : 33) : size) * sizeScale,
        )
        return { obj, el, current, r, ...project(p) }
      })
      if (webb) {
        const anchor = project(l2)
        ctx.save()
        if (layers.paths) {
          ctx.setLineDash([4, 6])
          ctx.strokeStyle = '#91bdd188'
          ctx.beginPath()
          ctx.moveTo(center.x, center.y)
          ctx.lineTo(anchor.x, anchor.y)
          ctx.stroke()
          ctx.setLineDash([])
          if (webbTrack && webbPosition) {
            const path = webbTrail(webbTrack, webbPosition)
            ctx.beginPath()
            for (const p of path) {
              const v = project(p)
              ctx.lineTo(v.x, v.y)
            }
            ctx.strokeStyle = active.color
            ctx.lineWidth = 2
            ctx.shadowColor = '#ffb339'
            ctx.shadowBlur = 6
            ctx.stroke()
            ctx.shadowBlur = 0
          }
        }
        ctx.fillStyle = '#96ebff'
        ctx.beginPath()
        ctx.arc(anchor.x, anchor.y, 3, 0, 2 * Math.PI)
        ctx.fill()
        if (layers.labels) {
          ctx.font = '600 12px "Inter Variable", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('L2', anchor.x, anchor.y - 11)
        }
        ctx.restore()
      }
      if (layers.belt && dl.asteroids && !local) {
        if (Math.abs(sampleTime - t) > 0.25) {
          particles = catalog.belt.map((b) => state(elements(b, t)).point)
          sampleTime = t
        }
        for (let j = 0; j < particles.length; j++) {
          const p = project(particles[j])
          const s = (j % 9 === 0 ? 1.7 : 1) * sizeScale
          ctx.fillStyle = j % 4 === 0 ? '#ebdccaab' : '#c0cadd69'
          ctx.fillRect(p.x, p.y, s, s)
        }
      }
      if (layers.paths)
        for (const { obj, el, current } of sprites) {
          if (!el) continue
          const e = local ? extent * 2 : Math.max(100, extent * 2)
          const points = trajectory(el, e, current ? 600 : 240)
          ctx.beginPath()
          for (const p of points) {
            const pos = project(p)
            ctx.lineTo(pos.x, pos.y)
          }
          ctx.lineWidth = current ? 1.8 : 1
          ctx.strokeStyle = current
            ? obj.color
            : obj.kind === 'Planet'
              ? '#8daacd73'
              : obj.color + '96'
          if (obj.kind === 'Comet' || obj.kind === 'Asteroid') ctx.setLineDash([5, 5])
          if (current) {
            ctx.shadowColor = obj.color
            ctx.shadowBlur = 5
          }
          ctx.stroke()
          ctx.setLineDash([])
          ctx.shadowBlur = 0
        }

      // Draw JWST connector & halo ring around Earth in heliocentric overview when JWST layer is on.
      if (!local && dl.jwst) {
        const earthSprite = sprites.find((s) => s.obj.name === 'Earth')
        const jwstSprite = sprites.find((s) => s.obj.kind === 'Spacecraft')
        if (earthSprite && jwstSprite && layers.paths) {
          ctx.save()
          ctx.setLineDash([3, 4])
          ctx.strokeStyle = '#ffd17477'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(earthSprite.x, earthSprite.y)
          ctx.lineTo(jwstSprite.x, jwstSprite.y)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.restore()
        }
      }

      // Icons are exaggerated. Preserve the selected marker at conjunctions.
      const ordered = sprites.sort((a, b) => Number(a.current) - Number(b.current) || a.z - b.z)
      const selected = ordered.find((sprite) => sprite.current)
      const boxes = ordered.map((p) => ({ x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 }))
      for (const { obj, current, x, y, r } of ordered) {
        const marker = markers.current.get(obj.id)
        if (!marker) continue
        if (
          (webb && obj.kind === 'Spacecraft' && !webbPosition) ||
          x < 0 ||
          y < 0 ||
          x > width ||
          y > height
        ) {
          marker.style.display = 'none'
          continue
        }
        const overlapped =
          selected && !current && Math.hypot(selected.x - x, selected.y - y) < selected.r + r
        ctx.globalAlpha = overlapped ? 0.28 : 1
        drawObject(ctx, obj, x, y, r, Math.atan2(y - center.y, x - center.x), current)

        // Major planetary moons overlay in heliocentric Solar System view when Moons layer is ON
        if (!local && dl.moons && majorMoonNames[obj.name]) {
          const names = majorMoonNames[obj.name]
          const moons = catalog.moons.filter(
            (m) => m.parent === obj.name && names.includes(m.name),
          )
          ctx.save()
          moons.forEach((m, idx) => {
            const el = elements(m, t)
            const orbitR = r + 5 + idx * 3.8 * Math.min(1.4, sizeScale)
            if (layers.paths) {
              ctx.beginPath()
              ctx.ellipse(x, y, orbitR, orbitR * 0.42, -0.18, 0, Math.PI * 2)
              ctx.strokeStyle = '#bfd7fc38'
              ctx.lineWidth = 0.7
              ctx.stroke()
            }
            const ang = el.mean + idx * 0.9
            const mx = x + Math.cos(ang) * orbitR
            const my = y + Math.sin(ang) * orbitR * 0.42
            ctx.fillStyle = '#dceaff'
            ctx.beginPath()
            ctx.arc(mx, my, Math.max(1.3, 1.7 * Math.min(1.2, sizeScale)), 0, Math.PI * 2)
            ctx.fill()
          })
          ctx.restore()
        }

        // Earth orbital layer shell (Starlink, Satellites, Debris, Rockets, Launches) in Solar view
        if (!local && obj.name === 'Earth' && hasAnyEarthLayer(dl)) {
          const activeEarthColors: string[] = []
          if (dl.starlink) activeEarthColors.push('#53e5ff')
          if (dl.satellites) activeEarthColors.push('#bd98ff')
          if (dl.fragments) activeEarthColors.push('#ffb65e')
          if (dl.rockets) activeEarthColors.push('#ff7597')
          ctx.save()
          activeEarthColors.forEach((col, idx) => {
            const shellR = r + 4.5 + idx * 2.6
            ctx.beginPath()
            ctx.ellipse(x, y, shellR, shellR * 0.56, 0.32 + idx * 0.25, 0, Math.PI * 2)
            ctx.strokeStyle = col + '77'
            ctx.lineWidth = 1
            ctx.stroke()
            const dots = 6
            ctx.fillStyle = col
            for (let d = 0; d < dots; d++) {
              const a = (d / dots) * Math.PI * 2 + (time / 4000) * (idx % 2 ? -1 : 1) + idx
              const rx = Math.cos(a) * shellR
              const ry = Math.sin(a) * shellR * 0.56
              const rot = 0.32 + idx * 0.25
              const px = x + rx * Math.cos(rot) - ry * Math.sin(rot)
              const py = y + rx * Math.sin(rot) + ry * Math.cos(rot)
              ctx.fillRect(px - 0.9, py - 0.9, 1.8, 1.8)
            }
          })
          if (dl.launches) {
            const pulse = (Math.sin(performance.now() / 420) + 1) * 0.5
            ctx.beginPath()
            ctx.arc(x + r * 0.58, y - r * 0.52, 2.2 + pulse * 1.4, 0, Math.PI * 2)
            ctx.fillStyle = '#55e7b0'
            ctx.fill()
          }
          ctx.restore()
        }

        ctx.globalAlpha = 1
        marker.style.display = ''
        marker.style.transform = 'translate(' + x + 'px,' + y + 'px)'
        marker.style.setProperty('--diameter', Math.max(20, r * 2) + 'px')
      }
      for (const { obj, current, x, y, r } of [...ordered].sort(
        (a, b) => Number(b.current) - Number(a.current),
      )) {
        const marker = markers.current.get(obj.id)
        if (!marker || marker.style.display === 'none') continue
        const label = marker.firstElementChild as HTMLElement
        label.style.display = layers.labels ? '' : 'none'
        if (!layers.labels) continue
        const w = label.offsetWidth,
          h = label.offsetHeight,
          gap = r + (current ? 11 : 5)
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
        if (!best && mobile && !current) {
          label.style.display = 'none'
          continue
        }
        const [a, b] = best ?? [
          clamp(x - w / 2, 3, width - w - 3),
          clamp(y + gap, 0, height - h),
        ]
        label.style.transform = 'translate(' + (a - x) + 'px,' + (b - y) + 'px)'
        boxes.push({ x: a, y: b, w, h })
      }
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      area.removeEventListener('pointerdown', start)
      area.removeEventListener('pointermove', move)
      area.removeEventListener('lostpointercapture', end)
      area.removeEventListener('wheel', wheel)
      props.camera.current = null
    }
  }, [])
  return (
    <div className="scene solar-scene" aria-label="Interactive 3D Solar System" ref={host}>
      <div className="galaxy" />
      {(props.webbFrame ?? props.active.kind === 'Spacecraft') && (
        <div className="webb-frame">
          Sun–Earth L2 <span>Rotating frame</span>
        </div>
      )}
      <canvas ref={sky} />
      <canvas ref={scene} />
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
          <span>{o.kind === 'Spacecraft' ? 'JWST' : o.name.split(' · ')[0]}</span>
        </button>
      ))}
    </div>
  )
}
