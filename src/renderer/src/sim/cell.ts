// Une cellule tient dans un u32 : bits 0-2 type, bits 3-7 énergie, le reste est réservé.
// Le même découpage devra être repris dans les shaders WGSL.
export const CellType = {
  Empty: 0,
  Plant: 1,
  Nutrient: 2,
  Herbivore: 3,
  Carnivore: 4,
  Obstacle: 5
} as const

export type CellType = (typeof CellType)[keyof typeof CellType]

export const MAX_ENERGY = 31

const TYPE_MASK = 0b111
const ENERGY_SHIFT = 3

export function encodeCell(type: CellType, energy = 0): number {
  const clamped = Math.min(MAX_ENERGY, Math.max(0, Math.trunc(energy)))
  return type | (clamped << ENERGY_SHIFT)
}

export function cellType(cell: number): CellType {
  return (cell & TYPE_MASK) as CellType
}

export function cellEnergy(cell: number): number {
  return (cell >>> ENERGY_SHIFT) & MAX_ENERGY
}
