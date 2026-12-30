import type { CameraRig, Thrust } from '../render/cameraRig'

/** Touches repérées par leur place : ZQSD sur un clavier français, WASD sur un clavier anglais. */
const KEYS: Record<string, [axis: 'forward' | 'right' | 'up', sign: number]> = {
  KeyW: ['forward', 1],
  ArrowUp: ['forward', 1],
  KeyS: ['forward', -1],
  ArrowDown: ['forward', -1],
  KeyD: ['right', 1],
  ArrowRight: ['right', 1],
  KeyA: ['right', -1],
  ArrowLeft: ['right', -1],
  KeyE: ['up', 1],
  PageUp: ['up', 1],
  KeyQ: ['up', -1],
  PageDown: ['up', -1]
}

const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLSelectElement ||
  target instanceof HTMLTextAreaElement

/** Relie souris et clavier à la caméra. `onGesture` : l'utilisateur vient d'agir sur la vue. */
export function attachControls(
  canvas: HTMLCanvasElement,
  rig: CameraRig,
  onGesture: () => void
): void {
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    // Sinon les flèches continueraient de bouger le dernier curseur utilisé.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    rig.grab()
  })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())

  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons & 1) rig.drag(e.movementX, e.movementY)
    else if (e.buttons & 2) rig.slide(e.movementX, e.movementY, canvas.clientHeight)
    else return
    onGesture()
  })

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      rig.wheel(e.deltaY)
      onGesture()
    },
    { passive: false }
  )

  const held = new Set<string>()
  const push = (fast: boolean): void => {
    const thrust: Thrust = { forward: 0, right: 0, up: 0, fast }
    for (const code of held) {
      const [axis, sign] = KEYS[code]
      thrust[axis] = Math.max(-1, Math.min(1, thrust[axis] + sign))
    }
    rig.thrust(thrust)
    onGesture()
  }
  window.addEventListener('keydown', (e) => {
    if (rig.mode !== 'tour' || isField(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code in KEYS) {
      e.preventDefault()
      held.add(e.code)
    } else if (e.key !== 'Shift') return
    push(e.shiftKey)
  })
  window.addEventListener('keyup', (e) => {
    if (held.delete(e.code) || (e.key === 'Shift' && held.size > 0)) push(e.shiftKey)
  })
  window.addEventListener('blur', () => {
    held.clear()
    push(false)
  })
}
