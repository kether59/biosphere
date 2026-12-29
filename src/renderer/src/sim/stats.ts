import { CellType, Stage, cellType } from './cell'

export type CellName = keyof typeof CellType
export type Counts = Record<CellName, number>

/** Taille du tableau rempli par count.wgsl : 8 types × 4 stades. */
export const HISTOGRAM_LENGTH = 32

export interface Census {
  counts: Counts
  /** Nombre de cases d'un type à un stade de vie donné. */
  atStage: (name: CellName, stage: Stage) => number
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
  return { counts, atStage: (name, stage) => at(CellType[name], stage) }
}
