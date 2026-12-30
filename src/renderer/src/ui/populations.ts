import type { Grid } from '../sim/grid'
import { createCensus } from '../sim/census'
import { Stage } from '../sim/cell'
import { GROUP_SIZE, type AnimalName, type Census, type Counts } from '../sim/stats'
import { TRAITS, type Trait } from '../sim/genes'
import { createCollapsible } from './collapsible'

const LABELS: { key: keyof Counts; label: string; color: string }[] = [
  { key: 'Plant', label: 'Plantes', color: '#5dca5d' },
  { key: 'Nutrient', label: 'Nutriments', color: '#c4a06a' },
  { key: 'Herbivore', label: 'Herbivores', color: '#6aa8ff' },
  { key: 'Omnivore', label: 'Omnivores', color: '#ffb347' },
  { key: 'Carnivore', label: 'Carnivores', color: '#ff6b6b' },
  { key: 'Burrower', label: 'Fouisseurs', color: '#c79be8' },
  { key: 'Empty', label: 'Vides', color: '#666' }
]

/** Types qui ont un âge : on détaille leurs stades de vie sous le total. */
const AGED: readonly AnimalName[] = ['Herbivore', 'Omnivore', 'Carnivore', 'Burrower']

const TRAIT_LABELS: Record<Trait, string> = {
  sight: 'vue',
  wary: 'vigilance',
  social: 'instinct de groupe',
  speed: 'vitesse'
}

export interface PopulationsPanel {
  refresh: () => void
  getCounts: () => Counts | null
}

export function createPopulationsPanel(
  device: GPUDevice,
  grid: Grid,
  currentTick: () => number,
  /** Appelé après chaque comptage, avec le tick compté. */
  onCensus: (census: Census, tick: number) => void
): PopulationsPanel {
  const host = document.querySelector<HTMLDivElement>('#pops')!
  const body = createCollapsible(host, 'Populations', {
    id: 'populations',
    defaultOpen: true
  })

  // Replié au départ : le détail prend de la place.
  const societyBody = createCollapsible(host, 'Groupes et évolution', {
    id: 'society',
    defaultOpen: false
  })
  const societyNote = document.createElement('div')
  societyNote.className = 'pop-note'
  societyNote.textContent = `Groupes d’au moins ${GROUP_SIZE}. Caractères moyens de 0 à 15 ; 8 = règles telles quelles.`
  societyBody.append(societyNote)

  const rows = new Map<keyof Counts, HTMLSpanElement>()
  const stageRows = new Map<AnimalName, HTMLDivElement>()
  const societyRows = new Map<AnimalName, HTMLDivElement>()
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
    const animal = AGED.find((name) => name === key)
    if (animal) {
      const stages = document.createElement('div')
      stages.className = 'pop-stages'
      table.append(stages)
      stageRows.set(animal, stages)
      const heading = document.createElement('div')
      heading.className = 'pop-name'
      heading.style.color = color
      heading.textContent = label
      const society = document.createElement('div')
      society.className = 'pop-stages'
      societyBody.append(heading, society)
      societyRows.set(animal, society)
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

  const apply = ({ counts, atStage, society }: Census): void => {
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
    for (const [key, el] of societyRows) {
      const state = society(key)
      if (!state) {
        el.textContent = 'disparus'
        continue
      }
      const traits = TRAITS.map(
        (trait) => `${TRAIT_LABELS[trait]} ${state.traits[trait].toFixed(1).replace('.', ',')}`
      )
      el.textContent =
        `${state.groups} groupe${state.groups > 1 ? 's' : ''} (le plus grand : ${state.largest}) · ` +
        `génération ${Math.round(state.generation)} · ${traits.join(' · ')}`
    }
    const alive =
      counts.Plant + counts.Herbivore + counts.Omnivore + counts.Carnivore + counts.Burrower
    living.textContent = `Vivants : ${alive.toLocaleString('fr-FR')}`
    note.textContent = 'Comptage exact · ~1,5 s'
  }

  const refresh = (): void => {
    if (busy) return
    busy = true
    const tick = currentTick()
    census()
      .then((result) => {
        apply(result)
        onCensus(result, tick)
      })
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
