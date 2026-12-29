import type { Grid } from '../sim/grid'
import { readGrid } from '../sim/grid'
import {
  recommendedStride,
  sampleCountTypes,
  type Counts
} from '../sim/stats'
import { createCollapsible } from './collapsible'

const LABELS: { key: keyof Counts; label: string; color: string }[] = [
  { key: 'Plant', label: 'Plantes', color: '#5dca5d' },
  { key: 'Nutrient', label: 'Nutriments', color: '#c4a06a' },
  { key: 'Herbivore', label: 'Herbivores', color: '#6aa8ff' },
  { key: 'Carnivore', label: 'Carnivores', color: '#ff6b6b' },
  { key: 'Obstacle', label: 'Obstacles', color: '#9a9a9a' },
  { key: 'Empty', label: 'Vides', color: '#666' }
]

export interface PopulationsPanel {
  refresh: () => void
  getCounts: () => Counts | null
}

export function createPopulationsPanel(
  device: GPUDevice,
  grid: Grid
): PopulationsPanel {
  const host = document.querySelector<HTMLDivElement>('#pops')!
  const body = createCollapsible(host, 'Populations', {
    id: 'populations',
    defaultOpen: true
  })

  const rows = new Map<keyof Counts, HTMLSpanElement>()
  const table = document.createElement('div')
  table.className = 'pop-table'

  for (const { key, label, color } of LABELS) {
    const row = document.createElement('div')
    row.className = 'pop-row'
    const name = document.createElement('span')
    name.className = 'pop-name'
    name.style.color = color
    name.textContent = label
    const val = document.createElement('span')
    val.className = 'pop-value'
    val.textContent = '—'
    row.append(name, val)
    table.append(row)
    rows.set(key, val)
  }

  const note = document.createElement('div')
  note.className = 'pop-note'
  note.textContent = 'Mise à jour ~1,5 s'

  const living = document.createElement('div')
  living.className = 'pop-living'
  living.textContent = 'Vivants : —'

  body.append(table, living, note)

  let latest: Counts | null = null
  let busy = false
  let timer: number | undefined

  const apply = (counts: Counts, sampled: boolean): void => {
    latest = counts
    for (const { key } of LABELS) {
      const el = rows.get(key)
      if (el) el.textContent = counts[key].toLocaleString('fr-FR')
    }
    const alive =
      counts.Plant + counts.Nutrient + counts.Herbivore + counts.Carnivore
    living.textContent = `Vivants : ${alive.toLocaleString('fr-FR')}`
    note.textContent = sampled
      ? 'Estimation (échantillon) · ~1,5 s'
      : 'Comptage exact · ~1,5 s'
  }

  const refresh = (): void => {
    if (busy) return
    busy = true
    const stride = recommendedStride(grid.volume)
    readGrid(device, grid)
      .then((cells) => {
        apply(sampleCountTypes(cells, stride), stride > 1)
      })
      .catch((err: unknown) => {
        console.warn('populations: readback failed', err)
      })
      .finally(() => {
        busy = false
      })
  }

  refresh()
  timer = window.setInterval(refresh, 1500)
  window.addEventListener('beforeunload', () => {
    if (timer !== undefined) window.clearInterval(timer)
  })

  return { refresh, getCounts: () => latest }
}
