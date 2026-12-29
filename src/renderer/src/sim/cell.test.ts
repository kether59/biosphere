import { describe, expect, it } from 'vitest'
import {
  CellType,
  MAX_ENERGY,
  Medium,
  cellEnergy,
  cellMedium,
  cellType,
  encodeCell
} from './cell'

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

  it('représente une case vide terrestre par zéro', () => {
    expect(encodeCell(CellType.Empty)).toBe(0)
  })

  it('stocke le milieu sans altérer type ni énergie', () => {
    const cell = encodeCell(CellType.Herbivore, 12, Medium.Water)
    expect(cellType(cell)).toBe(CellType.Herbivore)
    expect(cellEnergy(cell)).toBe(12)
    expect(cellMedium(cell)).toBe(Medium.Water)
  })
})
