import { createRenderer } from './render/renderer'
import { createGrid, readGrid } from './sim/grid'
import { countTypes } from './sim/stats'
import { initGpu } from './gpu/device'
import { initialOrbit } from './render/camera'
import { attachControls } from './ui/controls'
import { createPanel } from './ui/panel'
import { createSimulation } from './sim/simulation'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLDivElement>('#status')!
const errorBox = document.querySelector<HTMLDivElement>('#error')!

function showError(message: string): void {
  errorBox.textContent = message
  console.error(message)
}

async function start(): Promise<void> {
  const { device, name } = await initGpu()
  device.lost.then((info) => showError(`Carte graphique perdue : ${info.message}`))
  device.addEventListener('uncapturederror', (event) => {
    showError(`Erreur GPU : ${event.error.message}`)
  })

  const grid = createGrid(device, 128, 1234)
  const requestDraw = createRenderer(device, canvas, grid)
  let orbit = initialOrbit(grid.size)
  const filter = createPanel(grid.size, () => redraw())
  const redraw = (): void => requestDraw(orbit, filter)
  attachControls(canvas, grid.size, orbit, (next) => {
    orbit = next
    redraw()
  })
  window.addEventListener('resize', redraw)
  redraw()
  status.textContent = `WebGPU actif : ${name}`
  console.table(countTypes(await readGrid(device, grid)))
  console.info(status.textContent)

  // Espace : un tick de plus.
  const step = createSimulation(device, grid, 1234)
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return
    e.preventDefault()
    const tick = step()
    status.textContent = `WebGPU actif : ${name} | tick ${tick}`
    redraw()
  })

}

start().catch((error: Error) => showError(error.message))