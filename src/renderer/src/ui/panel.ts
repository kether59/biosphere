import { createCollapsible } from './collapsible'

export interface Filter {
  cut: [number, number, number]
  mask: number
  /** Terre translucide. */
  xray: boolean
  /** Une couleur par groupe d'animaux. */
  tribes: boolean
}

const TYPES = ['Plantes', 'Nutriments', 'Herbivores', 'Carnivores', 'Omnivores', 'Fouisseurs']

export function createPanel(
  dims: { x: number; y: number; z: number },
  onChange: (filter: Filter) => void
): Filter {
  const filter: Filter = { cut: [dims.x, dims.y, dims.z], mask: 0b1111110, xray: false, tribes: false }
  const panel = document.querySelector<HTMLDivElement>('#panel')!
  const body = createCollapsible(panel, 'Vue', { id: 'view', defaultOpen: false })

  const addInput = (label: string, input: HTMLInputElement, parent = body): void => {
    const row = document.createElement('label')
    row.append(input, ` ${label}`)
    parent.append(row)
  }

  const cuts = createCollapsible(body, 'Couper le terrain', { id: 'view.cut', defaultOpen: false })
  ;[
    { label: 'Largeur', max: dims.x },
    { label: 'Hauteur', max: dims.y },
    { label: 'Profondeur', max: dims.z }
  ].forEach(({ label, max }, axis) => {
    const input = document.createElement('input')
    input.type = 'range'
    input.min = '1'
    input.max = String(max)
    input.value = String(max)
    input.addEventListener('input', () => {
      filter.cut[axis] = input.valueAsNumber
      onChange(filter)
    })
    addInput(label, input, cuts)
  })

  TYPES.forEach((label, i) => {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = true
    input.addEventListener('change', () => {
      filter.mask ^= 1 << (i + 1)
      onChange(filter)
    })
    addInput(label, input)
  })

  ;(
    [
      ['Vue souterraine', 'xray'],
      ['Couleur par groupe', 'tribes']
    ] as const
  ).forEach(([label, key]) => {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.addEventListener('change', () => {
      filter[key] = input.checked
      onChange(filter)
    })
    addInput(label, input)
  })

  return filter
}
