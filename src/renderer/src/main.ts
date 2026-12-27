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
  const context = canvas.getContext('webgpu')!
  context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() })

  const draw = (): void => {
    canvas.width = Math.max(1, canvas.clientWidth)
    canvas.height = Math.max(1, canvas.clientHeight)
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0.05, g: 0.2, b: 0.12, a: 1 },
        loadOp: 'clear',
        storeOp: 'store'
      }]
    })
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  window.addEventListener('resize', draw)
  draw()
  status.textContent = `WebGPU actif : ${name}`
  const grid = createGrid(device, 128, 1234)
  console.table(countTypes(await readGrid(device, grid)))
  console.info(status.textContent)
}

start().catch((error: Error) => showError(error.message))
