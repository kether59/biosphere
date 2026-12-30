import { expect, it } from 'vitest'
import shaderCode from '../../../shaders/garden.wgsl?raw'
import { TOOLS } from '../game/tools'
import { CellType, MAX_AGE, MAX_ENERGY } from './cell'
import { adultAges, gardenParams } from './garden'
import { DEFAULT_RULES } from './rules'

const names = shaderCode
  .match(/struct Params \{([^}]*)\}/)![1]
  .replace(/\/\/.*/g, '')
  .split(',')
  .map((line) => line.split(':')[0].trim())
  .filter(Boolean)

it('remplit les champs de Params dans garden.wgsl', () => {
  const tool = TOOLS.find(({ id }) => id === 'carnivores')!
  const packed = gardenParams({ x: 10, y: 20, z: 30 }, tool, [4.7, 8.2], DEFAULT_RULES, 99)
  expect(packed.length).toBe(names.length)
  const at = (name: string): number => packed[names.indexOf(name)]
  expect(at('size_z')).toBe(30)
  expect(at('center_x')).toBe(4)
  expect(at('center_z')).toBe(8)
  expect(at('kind')).toBe(CellType.Carnivore)
  expect(at('count')).toBe(tool.count)
  expect(at('social')).toBe(tool.social)
})

it('pose des adultes, dont l’âge et l’énergie tiennent dans une case', () => {
  for (const { kind, energy } of TOOLS) {
    expect(energy).toBeLessThanOrEqual(MAX_ENERGY)
    const { min, span } = adultAges(kind, DEFAULT_RULES)
    expect(min + span).toBeLessThan(MAX_AGE)
    if (kind !== CellType.Nutrient) expect(min).toBeGreaterThan(0)
  }
  expect(adultAges(CellType.Nutrient, DEFAULT_RULES)).toEqual({ min: 0, span: 0 })
})
