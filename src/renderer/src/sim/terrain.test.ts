import { describe, expect, it } from 'vitest'
import { createTerrain } from './terrain'

const DIMS = { x: 160, y: 72, z: 96 }
const SEEDS = Array.from({ length: 60 }, (_, i) => (i * 16_661) % 1_000_000)

const wetShare = (seed: number, percent: number, dims = DIMS): number => {
  const { heights, waterLevel } = createTerrain(dims, seed, percent)
  return heights.filter((h) => h < waterLevel).length / heights.length
}

describe('terrain de départ', () => {
  it('garde la part immergée demandée quelle que soit la graine', () => {
    for (const seed of SEEDS) {
      for (const percent of [10, 35, 70]) {
        expect(Math.abs(wetShare(seed, percent) - percent / 100)).toBeLessThan(0.005)
      }
      expect(Math.abs(wetShare(seed, 35, { x: 64, y: 48, z: 64 }) - 0.35)).toBeLessThan(0.005)
    }
  })

  it('donne un relief différent pour chaque graine, et le même pour la même graine', () => {
    const reliefs = SEEDS.map((seed) => createTerrain(DIMS, seed, 35).heights.join())
    expect(new Set(reliefs).size).toBe(SEEDS.length)
    expect(createTerrain(DIMS, SEEDS[1], 35).heights.join()).toBe(reliefs[1])
  })

  it('a toujours un vrai fond, de vraies collines, et de la place au-dessus', () => {
    for (const seed of SEEDS) {
      const { heights, waterLevel } = createTerrain(DIMS, seed, 35)
      const low = Math.min(...heights)
      const high = Math.max(...heights)
      expect(low).toBeGreaterThanOrEqual(3)
      expect(waterLevel - low).toBeGreaterThan(DIMS.y * 0.15)
      expect(high - waterLevel).toBeGreaterThan(DIMS.y * 0.15)
      expect(high).toBeLessThanOrEqual(DIMS.y - 8)
    }
  })
})
