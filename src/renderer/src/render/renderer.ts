import shaderCode from '../../../shaders/render.wgsl?raw'
import type { Grid } from '../sim/grid'
import { cameraData, type Orbit } from './camera'

export function createRenderer(
    device: GPUDevice,
    canvas: HTMLCanvasElement,
    grid: Grid
): (orbit: Orbit) => void {
    const context = canvas.getContext('webgpu')
    if (!context) {
        throw new Error('Impossible d’initialiser le contexte WebGPU sur le canvas.')
    }

    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({
        device,
        format,
        alphaMode: 'opaque'
    })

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

    const draw = (orbit: Orbit): void => {
        const dpr = window.devicePixelRatio || 1
        const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
        const height = Math.max(1, Math.round(canvas.clientHeight * dpr))

        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height

        const data = cameraData(orbit, grid.size, width / height)
        device.queue.writeBuffer(camera, 0, data)

        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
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

    // Au plus un dessin par frame, uniquement lorsqu'un appel est déclenché.
    let latest: Orbit | undefined
    let pending = false

    return (orbit: Orbit) => {
        latest = orbit
        if (pending) return
        pending = true

        requestAnimationFrame(() => {
            pending = false
            if (latest) {
                draw(latest)
            }
        })
    }
}