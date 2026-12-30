import { describe, expect, it } from 'vitest'
import { CellType, Stage } from './cell'
import { HISTOGRAM_LENGTH, censusFrom } from './stats'

describe('recensement', () => {
  it('additionne les stades et déduit les cases vides', () => {
    const histogram = new Uint32Array(HISTOGRAM_LENGTH)
    histogram[CellType.Herbivore | (Stage.Young << 3)] = 3
    histogram[CellType.Herbivore | (Stage.Adult << 3)] = 5
    histogram[CellType.Herbivore | (Stage.Old << 3)] = 2
    histogram[CellType.Omnivore | (Stage.Adult << 3)] = 4
    const census = censusFrom(histogram, 100)
    expect(census.counts.Herbivore).toBe(10)
    expect(census.counts.Omnivore).toBe(4)
    expect(census.counts.Empty).toBe(86)
    expect(census.atStage('Herbivore', Stage.Old)).toBe(2)
  })
})
