import shaderCode from '../../../shaders/tick.wgsl?raw'
import type { Grid } from './grid'

// Renvoie une fonction qui fait avancer la grille d'un tick.
export function createSimulation(device: GPUDevice, grid: Grid, seed: number): () => number {
    const next = device.createBuffer({
        size: grid.buffer.size,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
    })
    const params = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    })
    const pipeline = device.createComputePipeline({
        layout: 'auto',
        compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
    })
    const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: params } },
            { binding: 1, resource: { buffer: grid.buffer } },
            { binding: 2, resource: { buffer: next } }
        ]
    })
    const groups = Math.ceil(grid.size / 4)
    let tick = 0

    return () => {
        tick++
        device.queue.writeBuffer(params, 0, new Uint32Array([grid.size, seed, tick]))

        const encoder = device.createCommandEncoder()
        const pass = encoder.beginComputePass()
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, bindGroup)
        pass.dispatchWorkgroups(groups, groups, groups)
        pass.end()
        // Le résultat devient la grille courante.
        encoder.copyBufferToBuffer(next, 0, grid.buffer, 0, grid.buffer.size)
        device.queue.submit([encoder.finish()])
        return tick
    }
}