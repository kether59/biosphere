import shaderCode from '../../../shaders/render.wgsl?raw'
import type { Grid } from '../sim/grid'
import type { Filter } from '../ui/panel'
import { cameraData, type Orbit } from './camera'

export function createRenderer(
    device: GPUDevice,
    canvas: HTMLCanvasElement,
    grid: Grid
): (orbit: Orbit, filter: Filter) => void {
    const context = canvas.getContext('webgpu')!
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device, format })

    const module = device.createShaderModule({ code: shaderCode })
    const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format }] }
    })
    const uniform = (size: number): GPUBuffer =>
        device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    const camera = uniform(80)
    const filters = uniform(16)
    const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: camera } },
            { binding: 1, resource: { buffer: grid.buffer } },
            { binding: 2, resource: { buffer: filters } }
        ]
    })

    const draw = (orbit: Orbit, filter: Filter): void => {
        canvas.width = Math.max(1, canvas.clientWidth)
        canvas.height = Math.max(1, canvas.clientHeight)
        device.queue.writeBuffer(camera, 0, cameraData(orbit, grid.size, canvas.width / canvas.height))
        device.queue.writeBuffer(filters, 0, new Float32Array(filter.cut))
        device.queue.writeBuffer(filters, 12, new Uint32Array([filter.mask]))

        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                loadOp: 'clear',
                storeOp: 'store'
            }]
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, bindGroup)
        pass.draw(3)
        pass.end()
        device.queue.submit([encoder.finish()])
    }

    // Au plus un dessin par image, et seulement quand quelque chose change.
    let latest: [Orbit, Filter]
    let pending = false
    return (orbit, filter) => {
        latest = [orbit, filter]
        if (pending) return
        pending = true
        requestAnimationFrame(() => {
            pending = false
            draw(...latest)
        })
    }
}