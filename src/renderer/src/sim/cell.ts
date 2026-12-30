// Une cellule tient dans un u32 :
//   bits 0-2    type
//   bits 3-7    énergie (0–31) : biomasse d'une plante, fraîcheur d'un nutriment ;
//               case de terre vide : galerie creusée (31 = fraîche, 0 = terre pleine)
//   bits 8-9    milieu (terre / eau / air)
//   bits 10-11  stade de vie (jeune / adulte / ancien), pour les plantes et les animaux
//   bits 12-22  âge en ticks (0–2047)
//   bits 23-26  orientation d'un animal : indice dans REACH (tick.wgsl)
//   bits 27-29  ce que l'animal a fait au dernier tick (voir LastAction)
//   bits 30-31  cap horizontal du tick précédent : 0 = +x, 1 = -x, 2 = +z, 3 = -z
// Le même découpage est repris dans les shaders WGSL.

export const CellType = {
  Empty: 0,
  Plant: 1,
  Nutrient: 2,
  Herbivore: 3,
  Carnivore: 4,
  Omnivore: 5,
  Burrower: 6
} as const

export type CellType = (typeof CellType)[keyof typeof CellType]

export const Medium = {
  Earth: 0,
  Water: 1,
  Air: 2
} as const

export type Medium = (typeof Medium)[keyof typeof Medium]

export const Stage = {
  Young: 0,
  Adult: 1,
  Old: 2
} as const

export type Stage = (typeof Stage)[keyof typeof Stage]

export const LastAction = {
  Rest: 0,
  Move: 1,
  Eat: 2,
  Birth: 3,
  Fall: 4
} as const

export type LastAction = (typeof LastAction)[keyof typeof LastAction]

export const MAX_ENERGY = 31
export const MAX_AGE = 2047

const TYPE_MASK = 0b111
const ENERGY_SHIFT = 3
const ENERGY_MASK = 0b11111
const MEDIUM_SHIFT = 8
const MEDIUM_MASK = 0b11
const STAGE_SHIFT = 10
const STAGE_MASK = 0b11
const AGE_SHIFT = 12

export function encodeCell(
  type: CellType,
  energy = 0,
  medium: Medium = Medium.Earth,
  stage: Stage = Stage.Young,
  age = 0
): number {
  const e = Math.min(MAX_ENERGY, Math.max(0, Math.trunc(energy)))
  const a = Math.min(MAX_AGE, Math.max(0, Math.trunc(age)))
  return (
    type |
    (e << ENERGY_SHIFT) |
    ((medium & MEDIUM_MASK) << MEDIUM_SHIFT) |
    ((stage & STAGE_MASK) << STAGE_SHIFT) |
    (a << AGE_SHIFT)
  )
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

export function cellStage(cell: number): Stage {
  return ((cell >>> STAGE_SHIFT) & STAGE_MASK) as Stage
}

export function cellAge(cell: number): number {
  return (cell >>> AGE_SHIFT) & MAX_AGE
}

/** Indice de direction dans REACH (tick.wgsl). */
export function cellFacing(cell: number): number {
  return (cell >>> 23) & 0b1111
}

export function cellLastAction(cell: number): LastAction {
  return ((cell >>> 27) & 0b111) as LastAction
}
