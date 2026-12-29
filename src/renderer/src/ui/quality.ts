const LEVELS = [
  { label: 'Rapide', scale: 0.5 },
  { label: 'Normale', scale: 1 },
  { label: 'Fine', scale: 1.5 }
]

/** Finesse du rendu. L'objet retourné garde l'échelle choisie. */
export function createQuality(onChange: () => void): { scale: number } {
  const quality = { scale: 1 }
  const select = document.createElement('select')
  LEVELS.forEach(({ label, scale }) => select.add(new Option(label, String(scale))))
  select.value = String(quality.scale)
  select.addEventListener('change', () => {
    quality.scale = Number(select.value)
    onChange()
  })
  const row = document.createElement('label')
  row.append(select, ' Qualité')
  document.querySelector<HTMLDivElement>('#panel')!.append(row)
  return quality
}
