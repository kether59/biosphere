const LEVELS = [
  { label: 'Rapide', scale: 0.5 },
  { label: 'Normale', scale: 1 },
  { label: 'Fine', scale: 1.5 }
]

export function createQuality(onChange: () => void): { scale: number } {
  const quality = { scale: 1 }
  const body =
    document.querySelector<HTMLDivElement>('#panel .collapse-body') ??
    document.querySelector<HTMLDivElement>('#panel')!

  const select = document.createElement('select')
  LEVELS.forEach(({ label, scale }) => select.add(new Option(label, String(scale))))
  select.value = String(quality.scale)
  select.addEventListener('change', () => {
    quality.scale = Number(select.value)
    onChange()
  })
  const row = document.createElement('label')
  row.append(select, ' Qualité')
  body.append(row)
  return quality
}
