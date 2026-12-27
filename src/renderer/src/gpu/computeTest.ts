import shaderCode from '../../../shaders/double.wgsl?raw'

export async function testCompute(device: GPUDevice): Promise<boolean> {
  const input = Uint32Array.from({ length: 1000 }, (_, i) => i)

  // Buffer de travail du shader, et buffer de relecture pour le CPU.
  const storage = device.createBuffer({
    size: input.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC
  })
  const readback = device.createBuffer({
    size: input.byteLength,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
  })
  device.queue.writeBuffer(storage, 0, input)

  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: shaderCode }), entryPoint: 'main' }
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: storage } }]
  })

  const encoder = device.createCommandEncoder()
  const pass = encoder.beginComputePass()
  pass.setPipeline(pipeline)
  pass.setBindGroup(0, bindGroup)
  pass.dispatchWorkgroups(Math.ceil(input.length / 64))
  pass.end()
  encoder.copyBufferToBuffer(storage, 0, readback, 0, input.byteLength)
  device.queue.submit([encoder.finish()])

  await readback.mapAsync(GPUMapMode.READ)
  const result = new Uint32Array(readback.getMappedRange())
  const ok = result.every((value, i) => value === input[i] * 2)

  storage.destroy()
  readback.destroy()
  return ok
}
