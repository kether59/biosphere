import { describe, expect, it } from 'vitest'
import { createPacing } from './pacing'

describe('rythme des ticks', () => {
  it('est au bout du mouvement avant tout tick', () => {
    expect(createPacing().progress(1000)).toBe(1)
  })

  it('va de 0 à 1 entre deux ticks réguliers', () => {
    const pacing = createPacing()
    for (let now = 0; now <= 4000; now += 200) pacing.tick(now)
    expect(pacing.progress(4000)).toBe(0)
    expect(pacing.progress(4100)).toBeCloseTo(0.5, 1)
    expect(pacing.progress(4500)).toBe(1)
  })

  it('garde une durée courte pour un pas isolé', () => {
    const pacing = createPacing()
    pacing.tick(0)
    pacing.tick(60_000)
    expect(pacing.progress(60_450)).toBe(1)
  })
})
