import shaderCode from '../../../shaders/count.wgsl?raw'
import type { Grid } from './grid'
import { HISTOGRAM_LENGTH, censusFrom, type Census } from './stats'

/**
 * Compte les populations sur le GPU et ne relit que quelques kilo-octets, au lieu de rapatrier
 * toute la grille. Un seul comptage à la fois : attendre la promesse avant de rappeler.
 */
export function createCensus(device: GPUDevice, grid: Grid): () => Promise<Census> {
  const size = HISTOGRAM_LENGTH * Uint32Array.BYTES_PER_ELEMENT
  const totals = device.createBuffer({
    size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
  })
  const readback = device.createBuffer({
    size,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
  })
  const dims = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  })
  const { x, y, z } = grid.dims
  device.queue.writeBuffer(dims, 0, new Uint32Array([x, y, z, 0]))

  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [grid.buffer, totals, dims, grid.genes].map((buffer, binding) => ({
      binding,
      resource: { buffer }
    }))
  })

  return async () => {
    const encoder = device.createCommandEncoder()
    encoder.clearBuffer(totals)
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.dispatchWorkgroups(Math.ceil(x / 4), Math.ceil(y / 4), Math.ceil(z / 4))
    pass.end()
    encoder.copyBufferToBuffer(totals, 0, readback, 0, size)
    device.queue.submit([encoder.finish()])

    await readback.mapAsync(GPUMapMode.READ)
    const histogram = new Uint32Array(readback.getMappedRange().slice(0))
    readback.unmap()
    return censusFrom(histogram, grid.volume)
  }
}
