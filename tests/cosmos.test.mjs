import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cosmicById,
  cosmicCatalog,
  cosmicWorldPosition,
  exoplanetPosition,
  formatLightYears,
  formatSolarMass,
  matchCosmic,
  matchesScale,
  raDecToDirection,
  totalExoplanetCount,
} from '../src/cosmos/catalog.ts'

test('cosmic catalog spans star systems, exoplanets, nebulae, black holes, and galaxies with valid metadata', () => {
  const systems = cosmicCatalog.filter((o) => o.kind === 'Star system')
  const nebulae = cosmicCatalog.filter((o) => o.kind === 'Nebula')
  const blackholes = cosmicCatalog.filter((o) => o.kind === 'Black hole')
  const galaxies = cosmicCatalog.filter((o) => o.kind === 'Galaxy')

  assert.ok(systems.length >= 10)
  assert.ok(nebulae.length >= 10)
  assert.ok(blackholes.length >= 8)
  assert.ok(galaxies.length >= 12)
  assert.ok(totalExoplanetCount() >= 25)

  for (const obj of cosmicCatalog) {
    assert.ok(obj.id && obj.name && obj.summary && obj.fact && obj.sourceUrl.startsWith('https://'))
    assert.ok(obj.raDeg >= 0 && obj.raDeg <= 360)
    assert.ok(obj.decDeg >= -90 && obj.decDeg <= 90)
    assert.ok(obj.distanceLy >= 0)
  }
})

test('cosmic J2000 sky vectors and logarithmic distance shells stay monotonic across 10 orders of magnitude', () => {
  const dir = raDecToDirection(266.417, -29.008)
  assert.ok(Math.abs(Math.hypot(dir[0], dir[1], dir[2]) - 1) < 1e-6)

  const orderedIds = [
    'sys-sol',
    'sys-proxima',
    'neb-orion',
    'bh-sgra',
    'gal-andromeda',
    'bh-m87',
    'bh-ton618',
    'gal-gnz11',
  ]
  const radii = orderedIds.map((id) => {
    const p = cosmicWorldPosition(cosmicById.get(id))
    return Math.hypot(p[0], p[1], p[2])
  })
  assert.equal(radii[0], 0)
  for (let i = 1; i < radii.length; i++) {
    assert.ok(radii[i] > radii[i - 1], `Expected ${orderedIds[i]} radius > ${orderedIds[i - 1]}`)
  }
})

test('exoplanet Keplerian propagation orbits smoothly around host star', () => {
  const trap = cosmicById.get('sys-trappist1')
  assert.ok(trap && trap.planets.length === 7)
  const trapE = trap.planets.find((p) => p.id === 'trap-e')
  assert.ok(trapE && trapE.habitableZone)
  const p0 = exoplanetPosition(trapE, 0)
  const pHalf = exoplanetPosition(trapE, (trapE.periodDays / 2) * 86400000)
  const r0 = Math.hypot(p0[0], p0[1], p0[2])
  const rHalf = Math.hypot(pHalf[0], pHalf[1], pHalf[2])
  assert.ok(Math.abs(r0 - trapE.semiMajorAu) < 0.002)
  assert.ok(Math.abs(rHalf - trapE.semiMajorAu) < 0.002)
  // Half an orbit later, the planet should be on the opposite side of its star
  assert.ok(p0[0] * pHalf[0] + p0[2] * pHalf[2] < 0)
})

test('cosmic search and scale filters find exoplanets, black holes, nebulae, and galaxies', () => {
  assert.ok(matchCosmic('trappist-1 e').some((h) => h.planet?.id === 'trap-e'))
  assert.ok(matchCosmic('sagittarius').some((h) => h.object.id === 'bh-sgra'))
  assert.ok(matchCosmic('andromeda').some((h) => h.object.id === 'gal-andromeda'))
  assert.ok(matchCosmic('pillars of creation').some((h) => h.object.id === 'neb-eagle'))

  assert.equal(matchesScale(cosmicById.get('sys-proxima'), 'local'), true)
  assert.equal(matchesScale(cosmicById.get('gal-andromeda'), 'local'), false)
  assert.equal(matchesScale(cosmicById.get('gal-andromeda'), 'extragalactic'), true)
  assert.equal(formatLightYears(2.537e6), '2.54M ly')
  assert.equal(formatSolarMass(6.5e9), '6.50B M☉')
})
