import type { Frame } from '../layers.ts'

// The solar overview is zero. One step doubles the apparent magnification.
// A change of spatial units happens only at the two shared boundaries.
export const EARTH_EDGE = 3
export const COSMOS_EDGE = -2.5
export const EARTH_RANGE = 112e6
export const COSMOS_ZOOM = 12
export const bounds = {
  min: COSMOS_EDGE + Math.log2(0.31 / COSMOS_ZOOM),
  max: EARTH_EDGE + Math.log2(EARTH_RANGE / 18e3),
}
export const home = {
  earth: EARTH_EDGE + Math.log2(EARTH_RANGE / 25.5e6),
  solar: 0,
  cosmos: COSMOS_EDGE - Math.log2(COSMOS_ZOOM),
}
export const scaleFor = (frame: Frame, n: number) =>
  frame === 'earth'
    ? EARTH_EDGE + Math.log2(EARTH_RANGE / n)
    : frame === 'solar'
      ? Math.log2(n)
      : COSMOS_EDGE + Math.log2(n / COSMOS_ZOOM)
export const localZoom = (frame: Frame, s: number) =>
  frame === 'earth'
    ? EARTH_RANGE * 2 ** (EARTH_EDGE - s)
    : frame === 'solar'
      ? 2 ** s
      : COSMOS_ZOOM * 2 ** (s - COSMOS_EDGE)
export const atScale = (s: number): Frame =>
  s > EARTH_EDGE ? 'earth' : s < COSMOS_EDGE ? 'cosmos' : 'solar'
export const clampScale = (s: number) => Math.max(bounds.min, Math.min(bounds.max, s))
export function centerWeight(zoom: number) {
  const t = Math.max(0, Math.min(1, (Math.log2(zoom) - 0.05) / 1.95))
  return t * t * (3 - 2 * t)
}
export function scaleName(s: number) {
  return s < -6.5
    ? 'Distant galaxies'
    : s < -4.6
      ? 'Milky Way'
      : s < COSMOS_EDGE
        ? 'Nearby stars'
        : s < -0.8
          ? 'Outer planets'
          : s < 1.1
            ? 'Solar System'
            : s <= EARTH_EDGE
              ? 'Earth vicinity'
              : s < 6
                ? 'Earth orbit'
                : s < 9
                  ? 'Earth'
                  : 'Surface'
}
