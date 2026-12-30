import { describe, expect, it } from 'vitest'
import shaderCode from '../../../shaders/tick.wgsl?raw'
import {
  DEFAULT_RULES,
  PARAMS_BYTE_LENGTH,
  RULES_OFFSET_BYTES,
  RULE_FIELDS,
  packRules
} from './rules'

const fields = shaderCode
  .match(/struct Params \{([^}]*)\}/)![1]
  .replace(/\/\/.*/g, '')
  .split(',')
  .map((line) => line.split(':')[0].trim())
  .filter(Boolean)

describe('règles envoyées au shader', () => {
  it('occupe exactement les champs de Params dans tick.wgsl', () => {
    const first = RULES_OFFSET_BYTES / 4
    expect(fields.slice(first)).toEqual(RULE_FIELDS.map(([, name]) => name))
    expect(RULE_FIELDS.map(([key]) => key).sort()).toEqual(Object.keys(DEFAULT_RULES).sort())
    expect(packRules(DEFAULT_RULES).length).toBe(fields.length - first)
    expect(PARAMS_BYTE_LENGTH).toBeGreaterThanOrEqual(fields.length * 4)
  })

  it('place les racines et la hauteur au bon endroit', () => {
    const packed = packRules({ ...DEFAULT_RULES, rootDepth: 7, plantMaxHeight: 23 })
    const at = (name: string): number => packed[fields.indexOf(name) - RULES_OFFSET_BYTES / 4]
    expect(at('root_depth')).toBe(7)
    expect(at('max_height')).toBe(23)
  })
})
