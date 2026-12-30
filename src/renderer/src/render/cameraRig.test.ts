import { describe, expect, it } from 'vitest'
import type { Actor } from '../sim/actors'
import { CellType, Medium } from '../sim/cell'
import { createTerrain } from '../sim/terrain'
import { basis, type Vec3 } from './camera'
import { createCameraRig } from './cameraRig'
import { createLandscape, findBiome } from './landscape'
import { createTracker } from './tracker'

const dims = { x: 160, y: 96, z: 128 }
const FRAME = 1 / 60

const setup = (seed = 42) => {
  const land = createLandscape(dims, createTerrain(dims, seed, 35))
  const tracker = createTracker(land, () => 0)
  return { land, tracker, rig: createCameraRig(dims, land, tracker) }
}
const animal = (land: ReturnType<typeof setup>['land'], x: number, z: number): Actor => ({
  x, y: land.ground(x, z), z, kind: CellType.Herbivore, medium: Medium.Air, age: 1, clan: 1, lineage: 1
})
const run = (rig: ReturnType<typeof setup>['rig'], seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) rig.update(FRAME)
}
const gap = (a: Vec3, b: Vec3): number => Math.hypot(...a.map((v, i) => v - b[i]))

describe('suivi', () => {
  it('rejoint sa cible en douceur, puis ne bouge plus', () => {
    const { land, tracker, rig } = setup()
    tracker.observe({ tick: 0, actors: [animal(land, 40, 40)] })
    rig.setMode('follow')
    let previous = basis(rig.orbit).eye
    let largest = 0
    for (let i = 0; i < 600; i++) {
      rig.update(FRAME)
      const { eye } = basis(rig.orbit)
      largest = Math.max(largest, gap(eye, previous))
      previous = eye
    }
    expect(gap(rig.orbit.target, tracker.aim()!.point)).toBeLessThan(0.1)
    expect(largest).toBeLessThan(15)
    run(rig, 5)
    expect(rig.update(FRAME)).toBe(false)
  })

  it('garde l’œil hors du sol, quel que soit l’endroit suivi', () => {
    for (const seed of [1, 42, 777]) {
      const { land, tracker, rig } = setup(seed)
      for (const [x, z] of [[10, 10], [80, 64], [150, 20], [30, 110]]) {
        tracker.reset(land)
        tracker.observe({ tick: 0, actors: [animal(land, x, z)] })
        rig.setMode('follow')
        run(rig, 8)
        const [ex, ey, ez] = basis(rig.orbit).eye
        const inside = ex >= 0 && ez >= 0 && ex < dims.x && ez < dims.z
        if (inside) expect(ey).toBeGreaterThan(land.ground(ex, ez))
      }
    }
  })

  it('laisse la main après un grand glissement, puis reprend', () => {
    const { land, tracker, rig } = setup()
    tracker.observe({ tick: 0, actors: [animal(land, 40, 40)] })
    rig.setMode('follow')
    run(rig, 5)
    rig.grab()
    rig.drag(30, 5)
    expect(rig.paused).toBe(false)
    for (let i = 0; i < 20; i++) rig.drag(20, 0)
    expect(rig.paused).toBe(true)
    run(rig, 1)
    expect(rig.update(FRAME)).toBe(false)
    rig.resume()
    expect(rig.paused).toBe(false)
  })

  it('reste valide quand il n’y a rien à suivre', () => {
    const { tracker, rig } = setup()
    rig.setMode('follow')
    tracker.observe({ tick: 0, actors: [] })
    run(rig, 1)
    expect(rig.orbit.target.every(Number.isFinite)).toBe(true)
  })
})

describe('balade', () => {
  const inside = ({ land, rig }: ReturnType<typeof setup>): void => {
    const [x, y, z] = basis(rig.orbit).eye
    expect(x).toBeGreaterThan(0)
    expect(x).toBeLessThan(dims.x)
    expect(z).toBeGreaterThan(0)
    expect(z).toBeLessThan(dims.z)
    expect(y).toBeLessThan(dims.y)
    expect(y).toBeGreaterThan(land.ground(x, z))
  }

  it('guidée : reste dans le terrarium et avance sans arrêt', () => {
    for (const seed of [1, 42, 777]) {
      const world = setup(seed)
      world.rig.setMode('tour')
      run(world.rig, 10)
      for (let second = 0; second < 90; second++) {
        const before = basis(world.rig.orbit).eye
        run(world.rig, 1)
        inside(world)
        expect(gap(before, basis(world.rig.orbit).eye)).toBeGreaterThan(1)
      }
    }
  })

  it('libre : les touches prennent la main et les parois arrêtent la caméra', () => {
    const world = setup()
    const { rig } = world
    rig.setMode('tour')
    run(rig, 8)
    rig.thrust({ forward: 1, right: 0, up: 0, fast: true })
    expect(rig.paused).toBe(true)
    run(rig, 10)
    inside(world)
    const still = basis(rig.orbit).eye
    rig.thrust({ forward: 0, right: 0, up: 0, fast: false })
    rig.drag(300, 50)
    expect(gap(basis(rig.orbit).eye, still)).toBeLessThan(1e-6)
  })

  it('en sortant, l’œil reste où il est', () => {
    const { rig } = setup()
    rig.setMode('tour')
    run(rig, 10)
    const { eye } = basis(rig.orbit)
    rig.setMode('orbit')
    expect(gap(basis(rig.orbit).eye, eye)).toBeLessThan(1e-6)
  })
})

describe('findBiome', () => {
  it('trouve un lac sous l’eau, une berge à la surface et un sous-sol enterré', () => {
    for (const seed of [1, 42, 777, 90210]) {
      const { land } = setup(seed)
      const [lx, ly, lz] = findBiome(land, 'lake')
      expect(land.ground(lx, lz)).toBeLessThan(land.waterLevel)
      expect(ly).toBeLessThan(land.waterLevel)
      expect(findBiome(land, 'bank')[1]).toBeGreaterThanOrEqual(land.waterLevel)
      const [ux, uy, uz] = findBiome(land, 'underground')
      expect(uy).toBeLessThan(land.ground(ux, uz))
    }
  })
})
