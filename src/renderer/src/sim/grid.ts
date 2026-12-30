import shaderCode from '../../../shaders/init.wgsl?raw'
import { DEFAULT_WATER_PERCENT, createTerrain, randomSeed, type Terrain } from './terrain'

export interface GridDims {
  x: number
  y: number
  z: number
}

/** Réglages du monde de départ : les mêmes réglages redonnent le même monde. */
export interface WorldSettings {
  seed: number
  /** Nombre approximatif d'organismes. */
  organisms: number
  /** Part de la surface sous l'eau, en %. */
  waterPercent: number
}

export interface Grid {
  dims: GridDims
  /** Alias pratique : max(x,y,z) pour distances caméra. */
  size: number
  volume: number
  buffer: GPUBuffer
  /** Gènes des animaux, un u32 par case (voir genes.ts). */
  genes: GPUBuffer
  /** Recrée le monde de départ et renvoie son relief, qui ne bouge plus ensuite. */
  generate: (world: WorldSettings) => Terrain
  /** Relief du monde créé avec la grille. */
  terrain: Terrain
}

/** Nombre approximatif d'organismes au départ. */
export const DEFAULT_ORGANISMS = 400

/** Un monde jamais vu, avec les réglages par défaut. */
export function randomWorld(): WorldSettings {
  return {
    seed: randomSeed(),
    organisms: DEFAULT_ORGANISMS,
    waterPercent: DEFAULT_WATER_PERCENT
  }
}

export function createGrid(device: GPUDevice, dims: GridDims, world: WorldSettings): Grid {
  const volume = dims.x * dims.y * dims.z
  const buffer = device.createBuffer({
    size: volume * Uint32Array.BYTES_PER_ELEMENT,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
  })
  const genes = device.createBuffer({
    size: buffer.size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  })
  const params = device.createBuffer({
    size: 32,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  })
  const heights = device.createBuffer({
    size: dims.x * dims.z * Uint32Array.BYTES_PER_ELEMENT,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  })

  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: params } },
      { binding: 1, resource: { buffer } },
      { binding: 2, resource: { buffer: genes } },
      { binding: 3, resource: { buffer: heights } }
    ]
  })

  const generate = ({ seed, organisms, waterPercent }: WorldSettings): Terrain => {
    const terrain = createTerrain(dims, seed, waterPercent)
    device.queue.writeBuffer(heights, 0, terrain.heights)
    device.queue.writeBuffer(
      params,
      0,
      new Uint32Array([dims.x, dims.y, dims.z, seed, organisms, terrain.waterLevel, 0, 0])
    )
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.dispatchWorkgroups(
      Math.ceil(dims.x / 4),
      Math.ceil(dims.y / 4),
      Math.ceil(dims.z / 4)
    )
    pass.end()
    device.queue.submit([encoder.finish()])
    return terrain
  }
  const terrain = generate(world)

  return {
    dims,
    size: Math.max(dims.x, dims.y, dims.z),
    volume,
    buffer,
    genes,
    generate,
    terrain
  }
}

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
