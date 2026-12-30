import shaderCode from '../../../shaders/tick.wgsl?raw'
import type { Grid } from './grid'
import {
  DEFAULT_RULES,
  PARAMS_BYTE_LENGTH,
  RULES_OFFSET_BYTES,
  packRules,
  type Rules
} from './rules'

export type StepFn = () => number

export interface Simulation {
  step: StepFn
  setRules: (rules: Rules) => void
  /** Repart du tick 0 avec la graine du monde qui vient d'être généré. */
  reset: (seed: number) => void
}

export function createSimulation(device: GPUDevice, grid: Grid, initialSeed: number): Simulation {
  const next = device.createBuffer({
    size: grid.buffer.size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
  })
  const nextGenes = device.createBuffer({
    size: grid.genes.size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
  })
  // Intentions des animaux, écrites par les trois premières passes et lues par la dernière.
  const intents = device.createBuffer({ size: grid.buffer.size, usage: GPUBufferUsage.STORAGE })
  const params = device.createBuffer({
    size: PARAMS_BYTE_LENGTH,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  })

  let rules: Rules = { ...DEFAULT_RULES }
  const writeRules = (): void => {
    device.queue.writeBuffer(params, RULES_OFFSET_BYTES, packRules(rules))
  }
  writeRules()

  // Les quatre passes partagent les mêmes buffers, donc une disposition explicite :
  // avec layout 'auto', chaque pipeline aurait la sienne, incompatible avec les autres.
  const types: GPUBufferBindingType[] = [
    'uniform',
    'read-only-storage',
    'storage',
    'storage',
    'read-only-storage',
    'storage'
  ]
  const bindGroupLayout = device.createBindGroupLayout({
    entries: types.map((type, binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type }
    }))
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] })
  const module = device.createShaderModule({ code: shaderCode })
  const pipelines = ['carnivores', 'omnivores', 'prey', 'resolve'].map((entryPoint) =>
    device.createComputePipeline({ layout, compute: { module, entryPoint } })
  )
  const bindGroup = device.createBindGroup({
    layout: bindGroupLayout,
    entries: [params, grid.buffer, next, intents, grid.genes, nextGenes].map((buffer, binding) => ({
      binding,
      resource: { buffer }
    }))
  })
  const groupsX = Math.ceil(grid.dims.x / 4)
  const groupsY = Math.ceil(grid.dims.y / 4)
  const groupsZ = Math.ceil(grid.dims.z / 4)
  let seed = initialSeed
  let tick = 0

  return {
    setRules(nextRules: Rules): void {
      rules = { ...nextRules }
      writeRules()
    },
    reset(nextSeed: number): void {
      seed = nextSeed
      tick = 0
    },
    step(): number {
      tick++
      device.queue.writeBuffer(
        params,
        0,
        new Uint32Array([grid.dims.x, grid.dims.y, grid.dims.z, seed, tick, 0])
      )

      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      pass.setBindGroup(0, bindGroup)
      for (const pipeline of pipelines) {
        pass.setPipeline(pipeline)
        pass.dispatchWorkgroups(groupsX, groupsY, groupsZ)
      }
      pass.end()
      encoder.copyBufferToBuffer(next, 0, grid.buffer, 0, grid.buffer.size)
      encoder.copyBufferToBuffer(nextGenes, 0, grid.genes, 0, grid.genes.size)
      device.queue.submit([encoder.finish()])
      return tick
    }
  }
}
