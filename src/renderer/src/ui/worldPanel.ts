import { DEFAULT_ORGANISMS } from '../sim/grid'
import { createCollapsible } from './collapsible'

export function createWorldPanel(
  hasStarted: () => boolean,
  onGenerate: (organisms: number) => void
): void {
  const panel = document.querySelector<HTMLDivElement>('#panel')!
  const body = createCollapsible(panel, 'Monde de départ', {
    id: 'world',
    defaultOpen: true
  })

  const row = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'range'
  input.min = '0'
  input.max = '4000'
  input.step = '50'
  input.value = String(DEFAULT_ORGANISMS)
  const value = document.createElement('span')
  value.className = 'rule-value'
  value.textContent = input.value
  row.append(input, ' Organismes ', value)

  input.addEventListener('input', () => {
    value.textContent = input.value
    if (!hasStarted()) onGenerate(input.valueAsNumber)
  })

  const restart = document.createElement('button')
  restart.textContent = 'Relancer le monde'
  restart.addEventListener('click', () => onGenerate(input.valueAsNumber))

  body.append(row, restart)
}
