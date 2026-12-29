export interface Filter {
  cut: [number, number, number]
  mask: number
}

const TYPES = ['Plantes', 'Nutriments', 'Végétariens', 'Carnivores', 'Obstacles']

export function createPanel(
  dims: { x: number; y: number; z: number },
  onChange: (filter: Filter) => void
): Filter {
  const filter: Filter = { cut: [dims.x, dims.y, dims.z], mask: 0b111110 }
  const panel = document.querySelector<HTMLDivElement>('#panel')!

  const addInput = (label: string, input: HTMLInputElement): void => {
    const row = document.createElement('label')
    row.append(input, ` ${label}`)
    panel.append(row)
  }

  const axes: Array<{ label: string; max: number }> = [
    { label: 'Coupe X', max: dims.x },
    { label: 'Coupe Y', max: dims.y },
    { label: 'Coupe Z', max: dims.z }
  ]
  axes.forEach(({ label, max }, axis) => {
    const input = document.createElement('input')
    input.type = 'range'
    input.min = '1'
    input.max = String(max)
    input.value = String(max)
    input.addEventListener('input', () => {
      filter.cut[axis] = input.valueAsNumber
      onChange(filter)
    })
    addInput(label, input)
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

  return filter
}
