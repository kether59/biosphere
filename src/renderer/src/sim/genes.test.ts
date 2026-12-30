import { describe, expect, it } from 'vitest'
import initCode from '../../../shaders/init.wgsl?raw'
import tickCode from '../../../shaders/tick.wgsl?raw'
import { CellType } from './cell'
import { CLANS, TRAITS, decodeGenes } from './genes'
import { ANIMALS, HISTOGRAM_LENGTH, censusFrom } from './stats'

describe('gènes', () => {
  it('relit chaque caractère, le groupe et la génération', () => {
    const genes = (3 | (15 << 4) | (0 << 8) | (9 << 12) | (200 << 16) | (255 << 24)) >>> 0
    expect(decodeGenes(genes)).toEqual({
      sight: 3,
      wary: 15,
      social: 0,
      speed: 9,
      clan: 200,
      generation: 255
    })
  })

  it('range les caractères comme tick.wgsl', () => {
    TRAITS.forEach((trait, i) => {
      expect(tickCode).toContain(`const ${trait.toUpperCase()}: u32 = ${i * 4}u;`)
    })
  })

  it('numérote les espèces comme les shaders', () => {
    ANIMALS.forEach((name, i) => {
      expect(CellType[name]).toBe(CellType.Herbivore + i)
      const line = `const ${name.toUpperCase()}: u32 = ${CellType[name]}u;`
      expect(initCode).toContain(line)
      expect(tickCode).toContain(line)
    })
  })
})

describe('recensement des groupes', () => {
  it('donne les moyennes et ne compte que les groupes d’au moins 3', () => {
    const histogram = new Uint32Array(HISTOGRAM_LENGTH)
    const species = ANIMALS.indexOf('Burrower')
    histogram[CellType.Burrower | (1 << 3)] = 10
    histogram.set([20, 80, 90, 30, 100], 32 + species * 8)
    histogram.set([7, 2, 1], 64 + species * CLANS)
    const census = censusFrom(histogram, 100)
    expect(census.society('Burrower')).toEqual({
      generation: 2,
      traits: { sight: 8, wary: 9, social: 3, speed: 10 },
      groups: 1,
      largest: 7
    })
    expect(census.society('Herbivore')).toBeNull()
  })
})
