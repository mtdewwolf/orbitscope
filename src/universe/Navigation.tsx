import { createContext, useLayoutEffect, useContext, useRef, type RefObject } from 'react'
import type { Frame } from '../layers'
import { atScale, bounds, clampScale, home, localZoom, scaleName, scaleFor } from './navigation'
type Angle = { az: number; tilt: number }
type Entry = { frame: Frame; value: number; angle?: Angle }
type Axis = { entry?: Entry; scale: number; frame: Frame }
type Link = {
  enter: (frame: Frame) => Entry | undefined
  sync: (frame: Frame, value: number) => void
  move: (frame: Frame, value: number, angle?: Angle) => boolean
  jump: (s: number) => void
  slider: RefObject<HTMLInputElement | null>
  label: RefObject<HTMLOutputElement | null>
}
export const Navigation = createContext<Link | null>(null)
export const useNavigation = () => useContext(Navigation)
export function useScale(
  frame: Frame,
  switchAt: (f: Frame) => void,
  control: RefObject<{ zoom: (n: number) => void; reset: () => void } | null>,
) {
  const state = useRef<Axis>({ scale: home[frame], frame })
  const change = useRef(switchAt)
  change.current = switchAt
  const slider = useRef<HTMLInputElement>(null)
  const label = useRef<HTMLOutputElement>(null)
  if (state.current.frame !== frame && state.current.entry?.frame !== frame)
    state.current = { scale: home[frame], frame }
  function display(s: number) {
    state.current.scale = s
    if (slider.current) slider.current.value = String(s)
    if (label.current) label.current.value = scaleName(s)
  }
  function transfer(next: Frame, s: number, angle?: Angle) {
    state.current.entry = { frame: next, value: localZoom(next, s), angle }
    state.current.frame = next
    change.current(next)
  }
  const link: Link = {
    slider,
    label,
    enter(f) {
      const entry = state.current.entry
      if (entry?.frame === f) {
        state.current.entry = undefined
        return entry
      }
      return undefined
    },
    sync(f, n) {
      if (state.current.frame === f && n > 0) display(clampScale(scaleFor(f, n)))
    },
    move(f, n, angle) {
      if (f !== frame || state.current.frame !== frame || !(n > 0)) return false
      const s = clampScale(scaleFor(f, n))
      display(s)
      const next = atScale(s)
      if (next === frame) return false
      transfer(next, s, angle)
      return true
    },
    jump(raw) {
      const s = clampScale(raw),
        next = atScale(s)
      if (next !== frame) {
        display(s)
        transfer(next, s)
        return
      }
      // The scale control always follows the Earth–Sun route.
      if (Math.abs(state.current.scale - s) < 0.001) return
      control.current?.zoom(2 ** (s - state.current.scale))
    },
  }
  // Capture two-finger gestures on the persistent parent so changing WebGL
  // renderers in the middle of a pinch does not lose the gesture.
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const map = touches.current
  function end(e: React.PointerEvent) {
    map.delete(e.pointerId)
  }
  const gestures = {
    onPointerDownCapture(e: React.PointerEvent<HTMLElement>) {
      if (e.pointerType !== 'touch' || !(e.target as HTMLElement).closest('.scene')) return
      map.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (map.size === 2) {
        for (const id of map.keys())
          if (e.currentTarget.ownerDocument.hasFocus() && e.currentTarget.isConnected) {
            try {
              e.currentTarget.setPointerCapture(id)
            } catch {}
          }
        e.stopPropagation()
      }
    },
    onPointerMoveCapture(e: React.PointerEvent<HTMLElement>) {
      const old = map.get(e.pointerId)
      if (!old) return
      if (map.size === 2) {
        const other = [...map.values()].find((x) => x !== old)!
        const before = Math.hypot(old.x - other.x, old.y - other.y),
          after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
        if (before > 4 && after > 4) control.current?.zoom(after / before)
        e.stopPropagation()
      }
      map.set(e.pointerId, { x: e.clientX, y: e.clientY })
    },
    onPointerUpCapture: end,
    onPointerCancelCapture: end,
  }
  return { link, gestures, scale: state.current.scale }
}
export function ScaleRail({ scale }: { scale: number }) {
  const link = useNavigation()!
  useLayoutEffect(() => {
    if (link.slider.current) link.slider.current.value = String(scale)
  }, [scale])
  return (
    <div className="universe-scale panel">
      <output ref={link.label}>{scaleName(scale)}</output>
      <div>
        <span>Cosmos</span>
        <input
          ref={link.slider}
          type="range"
          aria-label="Universe zoom"
          min={bounds.min}
          max={bounds.max}
          step=".01"
          defaultValue={scale}
          onChange={(e) => link.jump(Number(e.target.value))}
        />
        <span>Earth</span>
      </div>
    </div>
  )
}
