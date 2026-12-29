// Une cellule tient dans un u32 :
//   bits 0-2   type
//   bits 3-7   énergie (0–31) — ou âge pour un nutriment
//   bits 8-9   milieu (terre / eau / air)
// Le même découpage est repris dans les shaders WGSL.

export const CellType = {
  Empty: 0,
  Plant: 1,
  Nutrient: 2,
  Herbivore: 3,
  Carnivore: 4,
  Obstacle: 5
} as const

export type CellType = (typeof CellType)[keyof typeof CellType]

export const Medium = {
  Earth: 0,
  Water: 1,
  Air: 2
} as const

export type Medium = (typeof Medium)[keyof typeof Medium]

export const MAX_ENERGY = 31

const TYPE_MASK = 0b111
const ENERGY_SHIFT = 3
const ENERGY_MASK = 0b11111
const MEDIUM_SHIFT = 8
const MEDIUM_MASK = 0b11

export function encodeCell(type: CellType, energy = 0, medium: Medium = Medium.Earth): number {
  const e = Math.min(MAX_ENERGY, Math.max(0, Math.trunc(energy)))
  const m = medium & MEDIUM_MASK
  return type | (e << ENERGY_SHIFT) | (m << MEDIUM_SHIFT)
}

export function cellType(cell: number): CellType {
  return (cell & TYPE_MASK) as CellType
}

export function cellEnergy(cell: number): number {
  return (cell >>> ENERGY_SHIFT) & ENERGY_MASK
}

export function cellMedium(cell: number): Medium {
  return ((cell >>> MEDIUM_SHIFT) & MEDIUM_MASK) as Medium
}
