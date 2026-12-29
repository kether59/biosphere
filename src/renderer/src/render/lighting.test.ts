import { describe, expect, it } from 'vitest'
import { lightingAt } from './lighting'

const rules = { dayLength: 400, dayPercent: 60 }
const strength = (tick: number): number => Math.max(...lightingAt(tick, rules).lightColor)

describe('lightingAt', () => {
  it('éclaire tout le jour de la simulation', () => {
    for (let tick = 0; tick < 240; tick++) expect(strength(tick)).toBeGreaterThan(0.8)
  })

  it('fait nuit au milieu de la nuit, avec une lune plus faible que le soleil', () => {
    const night = lightingAt(320, rules)
    expect(night.night).toBe(1)
    expect(Math.max(...night.lightColor)).toBeLessThan(1)
    expect(Math.max(...night.lightColor)).toBeGreaterThan(0.3)
  })

  it("reste continu d'un tick à l'autre, y compris au passage du cycle", () => {
    for (let tick = 0; tick < 800; tick++) {
      expect(Math.abs(strength(tick + 1) - strength(tick))).toBeLessThan(0.4)
    }
  })

  it("garde l'astre au-dessus de l'horizon et une direction unitaire", () => {
    for (let tick = 0; tick < 400; tick++) {
      const { lightDir } = lightingAt(tick, rules)
      expect(lightDir[1]).toBeGreaterThan(0)
      expect(Math.hypot(...lightDir)).toBeCloseTo(1)
    }
  })

  it('accepte les réglages extrêmes sans NaN', () => {
    for (const extreme of [
      { dayLength: 1, dayPercent: 100 },
      { dayLength: 0, dayPercent: 0 },
      { dayLength: 50, dayPercent: 10 }
    ]) {
      const values = Object.values(lightingAt(7, extreme)).flat()
      expect(values.every(Number.isFinite)).toBe(true)
    }
  })
})
