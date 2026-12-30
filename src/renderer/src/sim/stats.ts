import { CellType, Stage, cellType } from './cell'
import { CLANS, TRAITS, type Trait } from './genes'

export type CellName = keyof typeof CellType
export type Counts = Record<CellName, number>

/** Les animaux, dans l'ordre de leurs types : 3, 4, 5, 6. */
export const ANIMALS = ['Herbivore', 'Carnivore', 'Omnivore', 'Burrower'] as const
export type AnimalName = (typeof ANIMALS)[number]

// Découpage du tableau rempli par count.wgsl.
const SUMS_START = 32
const SUMS_STRIDE = 8
const CLANS_START = SUMS_START + ANIMALS.length * SUMS_STRIDE
export const HISTOGRAM_LENGTH = CLANS_START + ANIMALS.length * CLANS

/** À partir de cet effectif, on parle d'un groupe. */
export const GROUP_SIZE = 3

export interface Society {
  /** Moyenne de l'espèce, entre 0 et 15 pour chaque caractère. */
  traits: Record<Trait, number>
  generation: number
  /** Groupes d'au moins GROUP_SIZE membres. */
  groups: number
  largest: number
}

export interface Census {
  counts: Counts
  /** Nombre de cases d'un type à un stade de vie donné. */
  atStage: (name: CellName, stage: Stage) => number
  /** Groupes et caractères moyens d'une espèce ; null si elle a disparu. */
  society: (name: AnimalName) => Society | null
}

export function countTypes(cells: Uint32Array): Counts {
  const totals: number[] = Object.values(CellType).map(() => 0)
  for (const cell of cells) totals[cellType(cell)]++
  return Object.fromEntries(
    Object.entries(CellType).map(([name, type]) => [name, totals[type]])
  ) as Counts
}

/** Met en forme le tableau de count.wgsl. Les cases vides se déduisent du volume. */
export function censusFrom(histogram: Uint32Array, volume: number): Census {
  const at = (type: number, stage: number): number => histogram[type | (stage << 3)] ?? 0
  const counts = Object.fromEntries(
    Object.entries(CellType).map(([name, type]) => [
      name,
      at(type, 0) + at(type, 1) + at(type, 2) + at(type, 3)
    ])
  ) as Counts
  counts.Empty = 0
  counts.Empty = volume - Object.values(counts).reduce((sum, n) => sum + n, 0)

  const society = (name: AnimalName): Society | null => {
    const total = counts[name]
    if (total === 0) return null
    const species = ANIMALS.indexOf(name)
    const sums = SUMS_START + species * SUMS_STRIDE
    const first = CLANS_START + species * CLANS
    const clans = histogram.subarray(first, first + CLANS)
    return {
      generation: histogram[sums] / total,
      traits: Object.fromEntries(
        TRAITS.map((trait, i) => [trait, histogram[sums + 1 + i] / total])
      ) as Record<Trait, number>,
      groups: clans.filter((size) => size >= GROUP_SIZE).length,
      largest: Math.max(...clans)
    }
  }
  return { counts, atStage: (name, stage) => at(CellType[name], stage), society }
}
