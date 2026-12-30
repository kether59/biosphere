import shaderCode from '../../../shaders/actors.wgsl?raw'
import { cellAge, cellMedium, cellType, type CellType, type Medium } from './cell'
import type { Grid, GridDims } from './grid'

/** Un animal relevé dans la grille à un tick donné. */
export interface Actor {
  x: number
  y: number
  z: number
  kind: CellType
  medium: Medium
  age: number
  clan: number
  /** Caractères et génération : ne changent jamais au cours de la vie de l'animal. */
  lineage: number
}

export interface Sighting {
  tick: number
  actors: Actor[]
}

const WORDS = 3
/** Au-delà, les animaux en trop sont ignorés : 768 Ko relus au maximum. */
const MAX_ACTORS = 65_536
/** Tout sauf le groupe (bits 16-23), qui peut changer en cours de vie. */
const LINEAGE_MASK = 0xff00ffff

export function actorsFrom(list: Uint32Array, count: number, dims: GridDims): Actor[] {
  const total = Math.min(count, Math.floor(list.length / WORDS))
  return Array.from({ length: total }, (_, i) => {
    const [index, cell, genes] = list.subarray(i * WORDS, i * WORDS + WORDS)
    return {
      x: index % dims.x,
      y: Math.floor(index / dims.x) % dims.y,
      z: Math.floor(index / (dims.x * dims.y)),
      kind: cellType(cell),
      medium: cellMedium(cell),
      age: cellAge(cell),
      clan: (genes >>> 16) & 255,
      lineage: (genes & LINEAGE_MASK) >>> 0
    }
  })
}

/** Relève les animaux sur le GPU. Un seul relevé à la fois : attendre la promesse. */
export function createActorScan(
  device: GPUDevice,
  grid: Grid
): (tick: number) => Promise<Sighting> {
  const { STORAGE, COPY_SRC, COPY_DST, MAP_READ, UNIFORM } = GPUBufferUsage
  const listSize = MAX_ACTORS * WORDS * Uint32Array.BYTES_PER_ELEMENT
  const count = device.createBuffer({ size: 4, usage: STORAGE | COPY_SRC | COPY_DST })
  const list = device.createBuffer({ size: listSize, usage: STORAGE | COPY_SRC })
  const readback = device.createBuffer({ size: 4 + listSize, usage: MAP_READ | COPY_DST })
  const dims = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST })
  const { x, y, z } = grid.dims
  device.queue.writeBuffer(dims, 0, new Uint32Array([x, y, z, 0]))

  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [grid.buffer, grid.genes, count, list, dims].map((buffer, binding) => ({
      binding,
      resource: { buffer }
    }))
  })

  return async (tick) => {
    const encoder = device.createCommandEncoder()
    encoder.clearBuffer(count)
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.dispatchWorkgroups(Math.ceil(x / 4), Math.ceil(y / 4), Math.ceil(z / 4))
    pass.end()
    encoder.copyBufferToBuffer(count, 0, readback, 0, 4)
    encoder.copyBufferToBuffer(list, 0, readback, 4, listSize)
    device.queue.submit([encoder.finish()])

    await readback.mapAsync(GPUMapMode.READ)
    const words = new Uint32Array(readback.getMappedRange())
    const actors = actorsFrom(words.subarray(1), words[0], grid.dims)
    readback.unmap()
    return { tick, actors }
  }
}
