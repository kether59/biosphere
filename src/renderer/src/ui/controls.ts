import { type Orbit, pan, rotate, zoom } from '../render/camera'

export function attachControls(
    canvas: HTMLCanvasElement,
    size: number,
    initial: Orbit,
    onChange: (orbit: Orbit) => void
): void {
    let orbit = initial
    const update = (next: Orbit): void => {
        orbit = next
        onChange(orbit)
    }

    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId))
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())

    canvas.addEventListener('pointermove', (e) => {
        if (e.buttons & 1) {
            // Bouton gauche : tourner.
            update(rotate(orbit, -e.movementX * 0.005, e.movementY * 0.005))
        } else if (e.buttons & 2) {
            // Bouton droit : déplacer.
            const scale = orbit.distance / canvas.clientHeight
            update(pan(orbit, -e.movementX * scale, e.movementY * scale))
        }
    })

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault()
        update(zoom(orbit, Math.exp(e.deltaY * 0.001), size))
    }, { passive: false })
}