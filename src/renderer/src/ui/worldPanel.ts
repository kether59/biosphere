import type { WorldSettings } from '../sim/grid'
import { MAX_SEED, randomSeed } from '../sim/terrain'
import { createCollapsible } from './collapsible'

export function createWorldPanel(
  initial: WorldSettings,
  hasStarted: () => boolean,
  onGenerate: (world: WorldSettings) => void
): void {
  const panel = document.querySelector<HTMLDivElement>('#panel')!
  const body = createCollapsible(panel, 'Monde de départ', {
    id: 'world',
    defaultOpen: true
  })

  let world: WorldSettings = { ...initial }
  const generate = (): void => onGenerate({ ...world })
  // Une fois la simulation lancée, un réglage attend « Relancer ce monde » : il n'efface rien.
  const change = (changes: Partial<WorldSettings>): void => {
    world = { ...world, ...changes }
    if (!hasStarted()) generate()
  }

  const addSlider = (
    key: 'organisms' | 'waterPercent',
    label: string,
    [min, max, step]: [number, number, number],
    unit = ''
  ): void => {
    const row = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    input.value = String(world[key])
    const value = document.createElement('span')
    value.className = 'rule-value'
    value.textContent = input.value + unit
    row.append(input, ` ${label} `, value)
    input.addEventListener('input', () => {
      value.textContent = input.value + unit
      change({ [key]: input.valueAsNumber })
    })
    body.append(row)
  }
  addSlider('organisms', 'Organismes', [0, 4000, 50])
  addSlider('waterPercent', 'Eau', [10, 70, 5], ' %')

  const seedRow = document.createElement('label')
  const seed = document.createElement('input')
  seed.type = 'number'
  seed.min = '0'
  seed.max = String(MAX_SEED)
  seed.style.width = '80px'
  seed.value = String(world.seed)
  seed.addEventListener('change', () => {
    // Une saisie vide ou hors limites revient à la graine en cours.
    if (seed.value !== '' && seed.checkValidity()) change({ seed: seed.valueAsNumber })
    seed.value = String(world.seed)
  })
  seedRow.append(seed, ' Graine')
  seedRow.title = 'La même graine, avec les mêmes réglages, redonne le même monde.'

  const fresh = document.createElement('button')
  fresh.textContent = 'Nouveau monde'
  fresh.addEventListener('click', () => {
    world = { ...world, seed: randomSeed() }
    seed.value = String(world.seed)
    generate()
  })

  const restart = document.createElement('button')
  restart.textContent = 'Relancer ce monde'
  restart.addEventListener('click', generate)

  body.append(seedRow, fresh, restart)
}
