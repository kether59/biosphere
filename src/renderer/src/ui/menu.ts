import { MODES, type GameMode } from '../game/mode'

/**
 * Écran titre : quatre entrées de jeu.
 * Appelle `onSelect` une seule fois ; l’overlay est retiré du DOM.
 */
export function showStartMenu(onSelect: (mode: GameMode) => void): void {
  const root = document.createElement('div')
  root.id = 'start-menu'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Menu principal')

  const card = document.createElement('div')
  card.className = 'menu-card'

  const title = document.createElement('h1')
  title.textContent = 'Biosphère 3D'

  const subtitle = document.createElement('p')
  subtitle.className = 'menu-sub'
  subtitle.textContent = 'Choisis un mode pour commencer.'

  const list = document.createElement('div')
  list.className = 'menu-actions'

  const order: GameMode[] = ['campaign', 'sandbox', 'terrarium', 'chill']
  for (const id of order) {
    const info = MODES[id]
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'menu-btn'
    btn.dataset.mode = id

    const name = document.createElement('span')
    name.className = 'menu-btn-title'
    name.textContent = info.title

    const blurb = document.createElement('span')
    blurb.className = 'menu-btn-blurb'
    blurb.textContent = info.blurb

    btn.append(name, blurb)
    btn.addEventListener('click', () => {
      root.remove()
      onSelect(id)
    })
    list.append(btn)
  }

  card.append(title, subtitle, list)
  root.append(card)
  document.body.append(root)
}
