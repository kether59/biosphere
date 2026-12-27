export interface Filter {
    cut: [number, number, number] // nombre de couches visibles en X, Y, Z
    mask: number // un bit par type de cellule
}

const TYPES = ['Plantes', 'Nutriments', 'Végétariens', 'Carnivores', 'Obstacles']

// Construit le panneau et appelle onChange à chaque réglage.
export function createPanel(size: number, onChange: (filter: Filter) => void): Filter {
    const filter: Filter = { cut: [size, size, size], mask: 0b111110 }
    const panel = document.querySelector<HTMLDivElement>('#panel')!

    const addInput = (label: string, input: HTMLInputElement): void => {
            const row = document.createElement('label')
            row.append(input, ` ${label}`)
            panel.append(row)
        }

    ;['Coupe X', 'Coupe Y', 'Coupe Z'].forEach((label, axis) => {
        const input = document.createElement('input')
        input.type = 'range'
        input.min = '1'
        input.max = String(size)
        input.value = String(size)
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
            filter.mask ^= 1 << (i + 1) // le type 0 est la case vide
            onChange(filter)
        })
        addInput(label, input)
    })

    return filter
}