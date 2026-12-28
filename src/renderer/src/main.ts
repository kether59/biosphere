import { createRenderer } from './render/renderer'
import { createGrid, readGrid } from './sim/grid'
import { countTypes } from './sim/stats'
import { initGpu, maxGridSize } from './gpu/device'
import { initialOrbit } from './render/camera'
import { attachControls } from './ui/controls'
import { createPanel } from './ui/panel'
import { createRulesPanel } from './ui/rulesPanel'
import { createSimulation } from './sim/simulation'
import { createPlayback } from './ui/playback'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLDivElement>('#status')!
const errorBox = document.querySelector<HTMLDivElement>('#error')!

function showError(message: string): void {
  errorBox.textContent = message
  console.error(message)
}

async function start(): Promise<void> {
  const { device, name, maxStorageBufferBindingSize } = await initGpu()
  device.lost.then((info) => showError(`Carte graphique perdue : ${info.message}`))
  device.addEventListener('uncapturederror', (event) => {
    showError(`Erreur GPU : ${event.error.message}`)
  })

  const requested = 256
  const hardMax = maxGridSize(maxStorageBufferBindingSize)
  const size = Math.min(requested, hardMax)
  if (size < requested) {
    console.warn(
      `Taille ${requested} trop grande pour cette GPU (max ~${hardMax}). Utilisation de ${size}.`
    )
  }

  const grid = createGrid(device, size, 1234)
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
  status.textContent = `WebGPU actif : ${name} | ${size}³`
  console.info(status.textContent, `| limite buffer ~${hardMax}³`)

  if (size <= 192) {
    console.table(countTypes(await readGrid(device, grid)))
  }

  const sim = createSimulation(device, grid, 1234)
  createRulesPanel((rules) => sim.setRules(rules))

  createPlayback(() => {
    const tick = sim.step()
    status.textContent = `WebGPU actif : ${name} | ${size}³ | tick ${tick}`
    redraw()
  })
}

start().catch((error: Error) => showError(error.message))
