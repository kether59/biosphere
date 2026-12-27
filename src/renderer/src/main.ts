import { testCompute } from './gpu/computeTest'
import { initGpu } from './gpu/device'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLDivElement>('#status')!

async function start(): Promise<void> {
  const { device, name } = await initGpu()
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
  const computeOk = await testCompute(device)
  status.textContent += computeOk ? " | compute OK" : " | compute en échec"
  console.info(status.textContent)

  device.lost.then((info) => {
    status.textContent = `Carte graphique perdue : ${info.message}`
  })
}

start().catch((error: Error) => {
  status.textContent = error.message
  console.error(error)
})
