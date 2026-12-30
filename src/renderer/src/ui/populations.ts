import type { Grid } from '../sim/grid'
import { createCensus } from '../sim/census'
import { Stage } from '../sim/cell'
import type { Census, Counts } from '../sim/stats'
import { createCollapsible } from './collapsible'

const LABELS: { key: keyof Counts; label: string; color: string }[] = [
  { key: 'Plant', label: 'Plantes', color: '#5dca5d' },
  { key: 'Nutrient', label: 'Nutriments', color: '#c4a06a' },
  { key: 'Herbivore', label: 'Herbivores', color: '#6aa8ff' },
  { key: 'Omnivore', label: 'Omnivores', color: '#ffb347' },
  { key: 'Carnivore', label: 'Carnivores', color: '#ff6b6b' },
  { key: 'Empty', label: 'Vides', color: '#666' }
]

/** Types qui ont un âge : on détaille leurs stades de vie sous le total. */
const AGED: readonly (keyof Counts)[] = ['Herbivore', 'Omnivore', 'Carnivore']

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
  const stageRows = new Map<keyof Counts, HTMLDivElement>()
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
    if (AGED.includes(key)) {
      const stages = document.createElement('div')
      stages.className = 'pop-stages'
      table.append(stages)
      stageRows.set(key, stages)
    }
  }

  const note = document.createElement('div')
  note.className = 'pop-note'
  note.textContent = 'Mise à jour ~1,5 s'

  const living = document.createElement('div')
  living.className = 'pop-living'
  living.textContent = 'Vivants : —'

  body.append(table, living, note)

  const census = createCensus(device, grid)
  let latest: Counts | null = null
  let busy = false
  let timer: number | undefined

  const apply = ({ counts, atStage }: Census): void => {
    latest = counts
    for (const { key } of LABELS) {
      const el = rows.get(key)
      if (el) el.textContent = counts[key].toLocaleString('fr-FR')
    }
    for (const [key, el] of stageRows) {
      const [young, adult, old] = [Stage.Young, Stage.Adult, Stage.Old].map((stage) =>
        atStage(key, stage).toLocaleString('fr-FR')
      )
      el.textContent = `${young} jeunes · ${adult} adultes · ${old} anciens`
    }
    const alive =
      counts.Plant + counts.Herbivore + counts.Omnivore + counts.Carnivore
    living.textContent = `Vivants : ${alive.toLocaleString('fr-FR')}`
    note.textContent = 'Comptage exact · ~1,5 s'
  }

  const refresh = (): void => {
    if (busy) return
    busy = true
    census()
      .then(apply)
      .catch((err: unknown) => {
        console.warn('populations: comptage impossible', err)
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
