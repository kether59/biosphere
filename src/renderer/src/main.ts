import { createRenderer } from './render/renderer'
import { createGrid, readGrid } from './sim/grid'
import { countTypes } from './sim/stats'
import { initGpu } from './gpu/device'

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
  const draw = createRenderer(device, canvas, grid)
  window.addEventListener('resize', draw)
  draw()
  status.textContent = `WebGPU actif : ${name}`
  console.table(countTypes(await readGrid(device, grid)))
  console.info(status.textContent)
}

start().catch((error: Error) => showError(error.message))