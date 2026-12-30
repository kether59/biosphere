import { describe, expect, it } from 'vitest'
import { FIELDS } from '../ui/rulesPanel'
import { KNOBS, NORMAL, PRESETS, applyKnob, knobLevel, presetRules } from './knobs'
import { DEFAULT_RULES, type Rules } from './rules'

const fields = FIELDS.flatMap((section) => section.fields)

describe('réglages simples', () => {
  it('au milieu, redonnent les règles par défaut', () => {
    for (const knob of KNOBS) {
      expect(applyKnob(DEFAULT_RULES, knob, NORMAL)).toEqual(DEFAULT_RULES)
      expect(knobLevel(DEFAULT_RULES, knob)).toBe(NORMAL)
    }
    expect(presetRules(PRESETS[0])).toEqual(DEFAULT_RULES)
  })

  it('ne se marchent pas dessus', () => {
    const keys = KNOBS.flatMap((knob) => Object.keys(knob.values))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('restent dans les limites des réglages détaillés', () => {
    for (const knob of KNOBS) {
      for (const [key, values] of Object.entries(knob.values)) {
        const { min, max, step = 1 } = fields.find((field) => field.key === key)!
        for (const value of values) {
          expect(value).toBeGreaterThanOrEqual(min)
          expect(value).toBeLessThanOrEqual(max)
          expect((value - min) % step).toBe(0)
        }
      }
    }
  })

  it('reconnaissent leur cran, et un réglage fait à la main', () => {
    for (const knob of KNOBS) {
      knob.levels.forEach((_, level) =>
        expect(knobLevel(applyKnob(DEFAULT_RULES, knob, level), knob)).toBe(level)
      )
    }
    expect(knobLevel({ ...DEFAULT_RULES, growthChance: 17 }, KNOBS[0])).toBeNull()
  })

  it('les ambiances ne citent que des curseurs existants', () => {
    const ids = KNOBS.map((knob) => knob.id)
    for (const { levels } of PRESETS) for (const id of Object.keys(levels)) expect(ids).toContain(id)
  })
})

it('chaque règle a un réglage détaillé, et un seul', () => {
  const keys = Object.keys(DEFAULT_RULES) as (keyof Rules)[]
  expect(fields.map((field) => field.key).sort()).toEqual(keys.sort())
})
