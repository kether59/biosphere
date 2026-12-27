import { describe, expect, it } from 'vitest'
import { CellType, MAX_ENERGY, cellEnergy, cellType, encodeCell } from './cell'

describe('encodage des cellules', () => {
  it('relit chaque type avec chaque niveau d’énergie', () => {
    for (const type of Object.values(CellType)) {
      for (let energy = 0; energy <= MAX_ENERGY; energy++) {
        const cell = encodeCell(type, energy)
        expect(cellType(cell)).toBe(type)
        expect(cellEnergy(cell)).toBe(energy)
      }
    }
  })

  it('borne l’énergie sans toucher au type', () => {
    expect(cellEnergy(encodeCell(CellType.Plant, 100))).toBe(MAX_ENERGY)
    expect(cellEnergy(encodeCell(CellType.Plant, -5))).toBe(0)
    expect(cellType(encodeCell(CellType.Plant, 100))).toBe(CellType.Plant)
  })

  it('représente une case vide par zéro', () => {
    expect(encodeCell(CellType.Empty)).toBe(0)
  })
})
