import type { Power } from '../game/power'
import { TOOLS, type Tool } from '../game/tools'
import { basis, pixelRay, project, type Orbit, type Vec3 } from '../render/camera'
import { groundHit, type Landscape } from '../render/landscape'

/** Au-delà de ce déplacement (pixels), un appui est un mouvement de caméra, pas un clic. */
const CLICK_SLOP = 5
const RING_POINTS = 28
const MESSAGE_MS = 3500

export interface ToolbarContext {
  canvas: HTMLCanvasElement
  power: Power
  landscape: () => Landscape
  orbit: () => Orbit
  cut: () => Vec3
  /** Pose l'outil au point donné ; renvoie le nombre d'organismes posés. */
  use: (tool: Tool, at: [number, number]) => Promise<number>
}

export interface Toolbar {
  /** À appeler quand la vue bouge : le repère reste collé au sol sous la souris. */
  track: () => void
  /** Range l'outil en cours. */
  drop: () => void
  /** Met à jour le pouvoir affiché. */
  refresh: () => void
}

/** Barre d'outils du jardinier : on choisit un outil, puis on clique sur le sol. */
export function createToolbar(context: ToolbarContext): Toolbar {
  const { canvas, power, landscape, orbit, cut, use } = context
  const host = document.querySelector<HTMLDivElement>('#tools')!
  let active: Tool | null = null
  let mouse: [number, number] | null = null
  let messageTimer: number | undefined

  const head = document.createElement('div')
  head.className = 'tools-head'
  const title = document.createElement('span')
  title.textContent = 'Outils du jardinier'
  const budget = document.createElement('span')
  budget.className = 'tools-budget'
  head.append(title, budget)

  const row = document.createElement('div')
  row.className = 'tools-row'
  const buttons = TOOLS.map((tool) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'tool'
    button.title = tool.hint
    const dot = document.createElement('span')
    dot.className = 'tool-dot'
    dot.style.background = tool.color
    const cost = document.createElement('span')
    cost.className = 'tool-cost'
    cost.textContent = String(tool.cost)
    button.append(dot, tool.label, cost)
    button.addEventListener('click', () => {
      choose(active === tool ? null : tool)
      // Sinon la barre d'espace (lecture / pause) appuierait de nouveau sur ce bouton.
      button.blur()
    })
    return button
  })
  row.append(...buttons)

  const note = document.createElement('div')
  note.className = 'tools-note'
  note.setAttribute('role', 'status')
  host.replaceChildren(head, row, note)

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.id = 'tool-ring'
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
  svg.append(ring)
  document.body.append(svg)

  const say = (message: string | null): void => {
    window.clearTimeout(messageTimer)
    if (message !== null) {
      note.textContent = message
      messageTimer = window.setTimeout(() => say(null), MESSAGE_MS)
      return
    }
    note.textContent = active
      ? `${active.hint} Clique sur le sol ; Échap pour ranger l’outil.`
      : power.remaining() < Math.min(...TOOLS.map((tool) => tool.cost))
        ? 'Tout le pouvoir est dépensé. Un nouveau monde le rend.'
        : 'Choisis un outil, puis clique sur le sol.'
  }

  const refresh = (): void => {
    const left = power.remaining()
    // Sans limite, le coût n'a pas d'intérêt.
    host.classList.toggle('is-free', left === Infinity)
    budget.textContent = `Pouvoir : ${left === Infinity ? 'illimité' : left}`
    TOOLS.forEach((tool, i) => {
      buttons[i].disabled = tool.cost > left
      buttons[i].setAttribute('aria-pressed', String(tool === active))
    })
  }

  const choose = (tool: Tool | null): void => {
    active = tool
    canvas.classList.toggle('has-tool', tool !== null)
    refresh()
    say(null)
    track()
  }

  const target = (): Vec3 | null => {
    if (!mouse) return null
    const view = orbit()
    const ray = pixelRay(view, mouse[0], mouse[1], canvas.clientWidth, canvas.clientHeight)
    return groundHit(landscape(), basis(view).eye, ray, cut())
  }

  const track = (): void => {
    const hit = active && target()
    svg.style.display = hit ? '' : 'none'
    if (!active || !hit) return
    const land = landscape()
    const points: string[] = []
    for (let i = 0; i < RING_POINTS; i++) {
      const angle = (i / RING_POINTS) * 2 * Math.PI
      const x = hit[0] + Math.cos(angle) * (active.radius + 0.5)
      const z = hit[2] + Math.sin(angle) * (active.radius + 0.5)
      const screen = project(
        orbit(), [x, land.ground(x, z) + 0.1, z], canvas.clientWidth, canvas.clientHeight
      )
      // Un point derrière l'œil n'a pas de place à l'écran.
      if (!screen) {
        svg.style.display = 'none'
        return
      }
      points.push(`${screen[0].toFixed(1)},${screen[1].toFixed(1)}`)
    }
    ring.setAttribute('points', points.join(' '))
    ring.style.stroke = ring.style.fill = active.color
  }

  const act = async (tool: Tool, [x, , z]: Vec3): Promise<void> => {
    if (!power.spend(tool.cost)) {
      say('Pas assez de pouvoir pour cet outil.')
      return
    }
    let placed = 0
    try {
      placed = await use(tool, [x, z])
    } catch (error) {
      console.warn('outils : pose impossible', error)
    }
    if (placed === 0) {
      power.refund(tool.cost)
      say(
        tool.id === 'burrowers'
          ? 'Impossible ici : il faut de la terre libre, loin de l’eau.'
          : 'Pas de place libre ici.'
      )
    }
    // Plus assez de points pour cet outil : on le range.
    if (active === tool && tool.cost > power.remaining()) choose(null)
    refresh()
  }

  let pressed = false
  let travelled = 0
  canvas.addEventListener('pointerdown', (e) => {
    pressed = e.button === 0
    travelled = 0
  })
  canvas.addEventListener('pointermove', (e) => {
    travelled += Math.abs(e.movementX) + Math.abs(e.movementY)
    mouse = [e.offsetX, e.offsetY]
    track()
  })
  canvas.addEventListener('pointerleave', () => {
    mouse = null
    track()
  })
  canvas.addEventListener('pointerup', (e) => {
    const click = pressed && e.button === 0 && travelled <= CLICK_SLOP
    pressed = false
    if (!click || !active) return
    mouse = [e.offsetX, e.offsetY]
    const hit = target()
    if (hit) void act(active, hit)
    else say('Vise le sol ou le fond de l’eau.')
  })
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && active) choose(null)
  })

  choose(null)
  return { track, drop: () => choose(null), refresh }
}
