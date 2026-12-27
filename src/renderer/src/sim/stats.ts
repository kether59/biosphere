import { CellType, cellType } from './cell'

export type Counts = Record<keyof typeof CellType, number>

export function countTypes(cells: Uint32Array): Counts {
    const totals: number[] = Object.values(CellType).map(() => 0)
    for (const cell of cells) totals[cellType(cell)]++
    return Object.fromEntries(
        Object.entries(CellType).map(([name, type]) => [name, totals[type]])
    ) as Counts
}