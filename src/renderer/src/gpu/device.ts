export interface Gpu {
  device: GPUDevice
  name: string
  /** Taille max d'un storage buffer (octets), pour choisir la résolution. */
  maxStorageBufferBindingSize: number
}

export async function initGpu(): Promise<Gpu> {
  if (!navigator.gpu) throw new Error("WebGPU n'est pas disponible.")

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw new Error('Aucune carte graphique compatible.')

  // Demande explicitement de grands buffers (384³ / 512³).
  const maxStorage = adapter.limits.maxStorageBufferBindingSize
  const maxBuffer = adapter.limits.maxBufferSize
  const device = await adapter.requestDevice({
    requiredLimits: {
      maxStorageBufferBindingSize: maxStorage,
      maxBufferSize: maxBuffer
    }
  })

  const { vendor, architecture, description } = adapter.info
  return {
    device,
    name: description || `${vendor} ${architecture}`.trim(),
    maxStorageBufferBindingSize: maxStorage
  }
}

/** Plus grande taille de cube N telle que N³ * 4 * 2 ≤ limite (grille + next). */
export function maxGridSize(maxStorageBytes: number): number {
  // Deux buffers storage (current + next) ; marge de sécurité.
  const perBuffer = Math.floor(maxStorageBytes * 0.45)
  const maxCells = Math.floor(perBuffer / 4)
  return Math.floor(Math.cbrt(maxCells))
}
