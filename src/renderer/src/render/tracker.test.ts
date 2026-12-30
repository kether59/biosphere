import { describe, expect, it } from 'vitest'
import { actorsFrom, type Actor } from '../sim/actors'
import { CellType, Medium, encodeCell } from '../sim/cell'
import { createLandscape } from './landscape'
import { createTracker, recognise } from './tracker'

const dims = { x: 128, y: 64, z: 128 }
const land = createLandscape(dims, {
  heights: new Uint32Array(dims.x * dims.z).fill(20),
  waterLevel: 15
})
const animal = (changes: Partial<Actor> = {}): Actor => ({
  x: 50, y: 20, z: 50, kind: CellType.Herbivore, medium: Medium.Air, age: 100, clan: 7, lineage: 1234,
  ...changes
})

describe('actorsFrom', () => {
  it('relit la position, la case et les gènes, sans dépasser la liste', () => {
    const cell = encodeCell(CellType.Burrower, 9, Medium.Earth, 1, 321)
    const index = 5 + (6 + 7 * dims.y) * dims.x
    const [actor, ...rest] = actorsFrom(new Uint32Array([index, cell, 0xab_2a_12_34]), 99, dims)
    expect(rest).toHaveLength(0)
    expect(actor).toEqual({
      x: 5, y: 6, z: 7, kind: CellType.Burrower, medium: Medium.Earth, age: 321, clan: 0x2a, lineage: 0xab001234
    })
  })
})

describe('recognise', () => {
  it('retrouve un animal qui a bougé, vieilli et changé de groupe', () => {
    const moved = animal({ x: 53, age: 104, clan: 9 })
    const closer = animal({ x: 50, age: 100, lineage: 99 })
    expect(recognise(animal(), 4, [closer, moved])).toBe(moved)
  })

  it('ne le confond ni avec un autre âge ni avec un sosie trop loin', () => {
    expect(recognise(animal(), 4, [animal({ age: 103 }), animal({ x: 60, age: 104 })])).toBeNull()
  })
})

describe('createTracker', () => {
  it('suit un organisme puis se rabat sur groupe, espèce, n’importe quel animal, puis rien', () => {
    const tracker = createTracker(land, () => 0)
    expect(tracker.aim()).toBeNull()
    tracker.observe({ tick: 0, actors: [animal()] })
    const same = animal({ x: 70, lineage: 2 })
    const kind = animal({ x: 52, clan: 8, lineage: 3 })
    const other = animal({ x: 51, kind: CellType.Carnivore, lineage: 4 })
    tracker.observe({ tick: 5, actors: [kind, other, same] })
    expect(tracker.aim()!.point[0]).toBe(70.5)
    tracker.observe({ tick: 10, actors: [kind, other] })
    expect(tracker.aim()!.point[0]).toBe(52.5)
    tracker.observe({ tick: 15, actors: [other] })
    expect(tracker.aim()!.point[0]).toBe(51.5)
    tracker.observe({ tick: 20, actors: [] })
    expect(tracker.aim()).toBeNull()
    tracker.observe({ tick: 25, actors: [same] })
    expect(tracker.aim()!.point[0]).toBe(70.5)
  })

  it('suit le centre d’un groupe sans viser le vide entre deux foyers', () => {
    const tracker = createTracker(land, () => 0)
    tracker.setKind('group')
    const herd = [10, 12, 14].map((x) => animal({ x }))
    tracker.observe({ tick: 0, actors: [...herd, animal({ x: 120 })] })
    expect(tracker.aim()!.point[0]).toBeCloseTo(12.5)
  })

  it('choisit un autre groupe quand le sien s’éteint', () => {
    const tracker = createTracker(land, () => 0)
    tracker.setKind('group')
    tracker.observe({ tick: 0, actors: [10, 12, 14].map((x) => animal({ x })) })
    const before = tracker.subject()
    tracker.observe({ tick: 5, actors: [80, 82, 84].map((x) => animal({ x, clan: 9 })) })
    expect(tracker.aim()!.point[0]).toBeCloseTo(82.5)
    expect(tracker.subject()).not.toBe(before)
  })

  it('vise une zone même sans aucun animal, et la croit enterrée sous le sol seulement', () => {
    const tracker = createTracker(land)
    tracker.setKind('zone')
    tracker.setZone([40, 30, 40])
    expect(tracker.aim()).toMatchObject({ point: [40, 30, 40], underground: false })
    tracker.setZone('underground')
    expect(tracker.aim()!.underground).toBe(true)
  })
})
