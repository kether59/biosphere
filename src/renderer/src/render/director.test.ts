import { describe, expect, it } from 'vitest'
import type { Actor } from '../sim/actors'
import { CellType, Medium } from '../sim/cell'
import { createTerrain } from '../sim/terrain'
import { basis, pixelRay, project } from './camera'
import { createCameraRig } from './cameraRig'
import { SHOT, createDirector } from './director'
import { createLandscape, groundHit } from './landscape'
import { createTracker } from './tracker'

const dims = { x: 160, y: 96, z: 128 }
const setup = () => {
  const land = createLandscape(dims, createTerrain(dims, 42, 35))
  const tracker = createTracker(land, () => 0)
  const rig = createCameraRig(dims, land, tracker)
  const director = createDirector(rig, tracker, () => 0)
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 20; i++) {
      director.update(1 / 20)
      rig.update(1 / 20)
    }
  }
  const hare: Actor = {
    x: 40, y: land.ground(40, 40), z: 40,
    kind: CellType.Herbivore, medium: Medium.Air, age: 1, clan: 1, lineage: 1
  }
  return { land, tracker, rig, director, run, hare }
}

describe('caméra automatique', () => {
  it('alterne balade et suivi', () => {
    const { tracker, rig, director, run, hare } = setup()
    tracker.observe({ tick: 0, actors: [hare] })
    director.setAuto(true)
    expect(rig.mode).toBe('tour')
    run(SHOT.tour + 1)
    expect(rig.mode).toBe('follow')
    run(SHOT.follow)
    expect(rig.mode).toBe('tour')
  })

  it('repart vite en balade s’il n’y a aucun animal', () => {
    const { rig, director, run } = setup()
    director.setAuto(true)
    run(SHOT.tour + 1)
    expect(rig.mode).toBe('follow')
    run(4)
    expect(rig.mode).toBe('tour')
  })

  it('attend tant que l’utilisateur a la main, et garde la vue en passant en manuel', () => {
    const { rig, director, run } = setup()
    director.setAuto(true)
    run(5)
    rig.grab()
    rig.drag(30, 0)
    expect(rig.paused).toBe(true)
    run(SHOT.tour * 2)
    expect(rig.mode).toBe('tour')
    const { eye } = basis(rig.orbit)
    director.setAuto(false)
    expect(rig.mode).toBe('orbit')
    basis(rig.orbit).eye.forEach((value, i) => expect(value).toBeCloseTo(eye[i], 5))
  })
})

describe('viser le sol', () => {
  it('le point touché se projette sur le pixel visé', () => {
    const { land, rig } = setup()
    const [width, height] = [1600, 900]
    for (const [x, y] of [[800, 450], [700, 500], [930, 420]]) {
      const hit = groundHit(land, basis(rig.orbit).eye, pixelRay(rig.orbit, x, y, width, height))
      expect(hit).not.toBeNull()
      const screen = project(rig.orbit, hit!, width, height)!
      expect(screen[0]).toBeCloseTo(x, 3)
      expect(screen[1]).toBeCloseTo(y, 3)
    }
  })

  it('ne touche rien dans le ciel', () => {
    const { land, rig } = setup()
    expect(groundHit(land, basis(rig.orbit).eye, pixelRay(rig.orbit, 800, 0, 1600, 900))).toBeNull()
  })
})
