import shaderCode from '../../../shaders/garden.wgsl?raw'
import type { Tool } from '../game/tools'
import { CellType } from './cell'
import type { Grid, GridDims } from './grid'
import type { Rules } from './rules'

const LIFESPAN: Partial<Record<CellType, keyof Rules>> = {
  [CellType.Plant]: 'plantLifespan',
  [CellType.Herbivore]: 'herbLifespan',
  [CellType.Omnivore]: 'omniLifespan',
  [CellType.Carnivore]: 'carnLifespan',
  [CellType.Burrower]: 'burrLifespan'
}

/** Âges des organismes posés : de jeunes adultes, déjà capables de se reproduire. */
export function adultAges(kind: CellType, rules: Rules): { min: number; span: number } {
  const key = LIFESPAN[kind]
  if (!key) return { min: 0, span: 0 }
  const life = rules[key]
  return {
    min: Math.ceil((life * rules.youthPercent) / 100) + 1,
    span: Math.max(1, Math.floor(life * 0.1))
  }
}

/** Contenu de `struct Params` de garden.wgsl. */
export function gardenParams(
  dims: GridDims,
  tool: Tool,
  [x, z]: [number, number],
  rules: Rules,
  seed: number
): Uint32Array<ArrayBuffer> {
  const { min, span } = adultAges(tool.kind, rules)
  return new Uint32Array([
    dims.x, dims.y, dims.z, seed,
    Math.floor(x), Math.floor(z), tool.radius, tool.count,
    tool.kind, tool.energy, min, span,
    tool.social, 0, 0, 0
  ])
}

/**
 * Pose sur la grille ce que donne un outil. La grille change tout de suite (avant le prochain
 * tick) ; la promesse donne ensuite le nombre d'organismes posés, 0 si la place manquait.
 */
export function createGarden(
  device: GPUDevice,
  grid: Grid
): (tool: Tool, at: [number, number], rules: Rules) => Promise<number> {
  const { STORAGE, COPY_SRC, COPY_DST, MAP_READ, UNIFORM } = GPUBufferUsage
  const params = device.createBuffer({ size: 64, usage: UNIFORM | COPY_DST })
  const placed = device.createBuffer({ size: 4, usage: STORAGE | COPY_SRC })
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [params, grid.buffer, grid.genes, placed].map((buffer, binding) => ({
      binding,
      resource: { buffer }
    }))
  })

  return async (tool, at, rules) => {
    const seed = Math.floor(Math.random() * 2 ** 32)
    device.queue.writeBuffer(params, 0, gardenParams(grid.dims, tool, at, rules, seed))
    // Un buffer de lecture par clic : deux clics rapprochés ne se gênent pas.
    const readback = device.createBuffer({ size: 4, usage: MAP_READ | COPY_DST })
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.dispatchWorkgroups(1)
    pass.end()
    encoder.copyBufferToBuffer(placed, 0, readback, 0, 4)
    device.queue.submit([encoder.finish()])
    await readback.mapAsync(GPUMapMode.READ)
    const [count] = new Uint32Array(readback.getMappedRange())
    readback.destroy()
    return count
  }
}
