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
}

export function createSimulation(device: GPUDevice, grid: Grid, seed: number): Simulation {
  const next = device.createBuffer({
    size: grid.buffer.size,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
  })
  const params = device.createBuffer({
    size: PARAMS_BYTE_LENGTH,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  })

  let rules: Rules = { ...DEFAULT_RULES }
  const writeRules = (): void => {
    device.queue.writeBuffer(params, RULES_OFFSET_BYTES, packRules(rules))
  }
  writeRules()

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
  const groupsX = Math.ceil(grid.dims.x / 4)
  const groupsY = Math.ceil(grid.dims.y / 4)
  const groupsZ = Math.ceil(grid.dims.z / 4)
  let tick = 0

  return {
    setRules(nextRules: Rules): void {
      rules = { ...nextRules }
      writeRules()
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
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bindGroup)
      pass.dispatchWorkgroups(groupsX, groupsY, groupsZ)
      pass.end()
      encoder.copyBufferToBuffer(next, 0, grid.buffer, 0, grid.buffer.size)
      device.queue.submit([encoder.finish()])
      return tick
    }
  }
}
