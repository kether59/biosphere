import { describe, expect, it } from 'vitest'
import {
  CellType,
  MAX_AGE,
  MAX_ENERGY,
  Medium,
  Stage,
  cellAge,
  cellFacing,
  cellLastAction,
  cellStage,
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

  it('stocke le stade de vie et l’âge sans altérer le reste', () => {
    const cell = encodeCell(CellType.Omnivore, 31, Medium.Air, Stage.Old, 5000)
    expect(cellStage(cell)).toBe(Stage.Old)
    expect(cellAge(cell)).toBe(MAX_AGE)
    expect(cellType(cell)).toBe(CellType.Omnivore)
    expect(cellEnergy(cell)).toBe(31)
    expect(cellMedium(cell)).toBe(Medium.Air)
    expect(cellFacing(cell)).toBe(0)
    expect(cellLastAction(cell)).toBe(0)
  })

  it('relit orientation et dernière action quand les bits hauts sont utilisés', () => {
    const cell = (encodeCell(CellType.Carnivore, 9) | (13 << 23) | (4 << 27) | (3 << 30)) >>> 0
    expect(cellFacing(cell)).toBe(13)
    expect(cellLastAction(cell)).toBe(4)
    expect(cellEnergy(cell)).toBe(9)
    expect(cellAge(cell)).toBe(0)
  })
})
