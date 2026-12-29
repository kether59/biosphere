import { CellType, cellType } from './cell'

export type Counts = Record<keyof typeof CellType, number>

const emptyCounts = (): Counts =>
  Object.fromEntries(Object.keys(CellType).map((name) => [name, 0])) as Counts

export function countTypes(cells: Uint32Array): Counts {
  const totals: number[] = Object.values(CellType).map(() => 0)
  for (const cell of cells) totals[cellType(cell)]++
  return Object.fromEntries(
    Object.entries(CellType).map(([name, type]) => [name, totals[type]])
  ) as Counts
}

export function sampleCountTypes(cells: Uint32Array, stride: number): Counts {
  if (stride <= 1) return countTypes(cells)
  const totals: number[] = Object.values(CellType).map(() => 0)
  let seen = 0
  for (let i = 0; i < cells.length; i += stride) {
    totals[cellType(cells[i]!)]++
    seen++
  }
  if (seen === 0) return emptyCounts()

  const scale = cells.length / seen
  const result = emptyCounts()
  for (const [name, type] of Object.entries(CellType)) {
    result[name as keyof Counts] = Math.round(totals[type]! * scale)
  }
  const sumOthers = Object.entries(result)
    .filter(([k]) => k !== 'Empty')
    .reduce((s, [, n]) => s + n, 0)
  result.Empty = Math.max(0, cells.length - sumOthers)
  return result
}

export function recommendedStride(volume: number): number {
  const target = 250_000
  if (volume <= target) return 1
  return Math.ceil(volume / target)
}
