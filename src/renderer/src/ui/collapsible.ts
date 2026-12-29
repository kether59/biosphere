const STORAGE_PREFIX = 'biosphere.panel.'

export type CollapsibleOptions = {
  id?: string
  defaultOpen?: boolean
}

export function createCollapsible(
  parent: HTMLElement,
  title: string,
  options: CollapsibleOptions = {}
): HTMLDivElement {
  const { id, defaultOpen = true } = options
  const storageKey = id ? STORAGE_PREFIX + id : null

  let open = defaultOpen
  if (storageKey) {
    const saved = localStorage.getItem(storageKey)
    if (saved === '0') open = false
    if (saved === '1') open = true
  }

  const root = document.createElement('div')
  root.className = 'collapse' + (open ? '' : ' is-closed')

  const head = document.createElement('button')
  head.type = 'button'
  head.className = 'collapse-head'
  head.setAttribute('aria-expanded', open ? 'true' : 'false')

  const chevron = document.createElement('span')
  chevron.className = 'collapse-chevron'
  chevron.textContent = open ? '▼' : '▶'

  const label = document.createElement('span')
  label.className = 'collapse-title'
  label.textContent = title

  head.append(chevron, label)

  const body = document.createElement('div')
  body.className = 'collapse-body'
  body.hidden = !open

  head.addEventListener('click', () => {
    open = !open
    body.hidden = !open
    root.classList.toggle('is-closed', !open)
    chevron.textContent = open ? '▼' : '▶'
    head.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (storageKey) localStorage.setItem(storageKey, open ? '1' : '0')
  })

  root.append(head, body)
  parent.append(root)
  return body
}
