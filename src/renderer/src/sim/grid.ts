import shaderCode from '../../../shaders/init.wgsl?raw'

export interface Grid {
    size: number
    buffer: GPUBuffer
}

export function createGrid(device: GPUDevice, size: number, seed: number): Grid {
    const buffer = device.createBuffer({
        size: size ** 3 * Uint32Array.BYTES_PER_ELEMENT,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
    })
    const params = device.createBuffer({
        size: 8,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    })
    device.queue.writeBuffer(params, 0, new Uint32Array([size, seed]))

    const pipeline = device.createComputePipeline({
        layout: 'auto',
        compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
    })
    const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: params } },
            { binding: 1, resource: { buffer } }
        ]
    })

    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    const groups = Math.ceil(size / 4)
    pass.dispatchWorkgroups(groups, groups, groups)
    pass.end()
    device.queue.submit([encoder.finish()])

    return { size, buffer }
}

// Relecture complète vers le CPU : pour le débogage, pas à chaque image.
export async function readGrid(device: GPUDevice, grid: Grid): Promise<Uint32Array> {
    const readback = device.createBuffer({
        size: grid.buffer.size,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(grid.buffer, 0, readback, 0, grid.buffer.size)
    device.queue.submit([encoder.finish()])

    await readback.mapAsync(GPUMapMode.READ)
    const cells = new Uint32Array(readback.getMappedRange().slice(0))
    readback.destroy()
    return cells
}