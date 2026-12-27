import shaderCode from '../../../shaders/render.wgsl?raw'
import type { Grid } from '../sim/grid'
import { cameraData } from './camera'

export function createRenderer(device: GPUDevice, canvas: HTMLCanvasElement, grid: Grid): () => void {
    const context = canvas.getContext('webgpu')!
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device, format })

    const module = device.createShaderModule({ code: shaderCode })
    const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format }] }
    })
    const camera = device.createBuffer({
        size: 80,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    })
    const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: camera } },
            { binding: 1, resource: { buffer: grid.buffer } }
        ]
    })

    return () => {
        canvas.width = Math.max(1, canvas.clientWidth)
        canvas.height = Math.max(1, canvas.clientHeight)
        device.queue.writeBuffer(camera, 0, cameraData(grid.size, canvas.width / canvas.height))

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
}