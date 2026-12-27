export interface Gpu {
  device: GPUDevice
  name: string
}

export async function initGpu(): Promise<Gpu> {
  if (!navigator.gpu) throw new Error("WebGPU n'est pas disponible.")

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw new Error('Aucune carte graphique compatible.')

  const device = await adapter.requestDevice()
  const { vendor, architecture, description } = adapter.info
  return { device, name: description || `${vendor} ${architecture}`.trim() }
}
