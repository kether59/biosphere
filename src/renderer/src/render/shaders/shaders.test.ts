import { tgpu } from 'typegpu'
import { describe, expect, it } from 'vitest'
import { CellType } from '../../sim/cell'
import { buildBricks } from './bricks'
import { HAS_AIR, HAS_EARTH, HAS_WATER } from './layout'
import { postFragment } from './post'
import { traceFragment } from './trace'

describe('shaders TypeGPU', () => {
  it('se traduisent tous en WGSL', () => {
    expect(tgpu.resolve([buildBricks])).toContain('@compute')
    expect(tgpu.resolve([traceFragment])).toContain('@fragment')
    expect(tgpu.resolve([postFragment])).toContain('@fragment')
  })

  it("n'utilisent pas les bits des types d'organismes pour les milieux", () => {
    const media = HAS_EARTH | HAS_WATER | HAS_AIR
    for (const type of Object.values(CellType)) {
      if (type !== CellType.Empty) expect(media & (1 << type)).toBe(0)
    }
  })
})
