import type { GridDims } from '../sim/grid'
import type { Terrain } from '../sim/terrain'
import { basis, clamp, type Orbit, type Vec3 } from './camera'

/** Ce que la caméra sait du relief : elle s'en sert pour éviter le sol et trouver des lieux. */
export interface Landscape {
  dims: GridDims
  waterLevel: number
  /** Hauteur du sol ; hors du terrarium, celle du bord le plus proche. */
  ground: (x: number, z: number) => number
}

export function createLandscape(dims: GridDims, { heights, waterLevel }: Terrain): Landscape {
  const column = (value: number, size: number): number => clamp(Math.floor(value), 0, size - 1)
  return {
    dims,
    waterLevel,
    ground: (x, z) => heights[column(x, dims.x) + column(z, dims.z) * dims.x]
  }
}

const isInside = ({ x, z }: GridDims, p: Vec3): boolean =>
  p[0] >= 0 && p[2] >= 0 && p[0] < x && p[2] < z

/** Premier point du sol sur un rayon ; `cut` : au-delà, le terrarium est coupé et invisible. */
export function groundHit(land: Landscape, eye: Vec3, ray: Vec3, cut?: Vec3): Vec3 | null {
  const { x, y, z } = land.dims
  const reach = Math.hypot(eye[0] - x / 2, eye[1] - y / 2, eye[2] - z / 2) + Math.hypot(x, y, z)
  const limit = cut ?? [x, y, z]
  for (let t = 0; t < reach; t += 0.25) {
    const p: Vec3 = [eye[0] + ray[0] * t, eye[1] + ray[1] * t, eye[2] + ray[2] * t]
    if (p.some((value, i) => value < 0 || value >= limit[i])) continue
    if (p[1] <= land.ground(p[0], p[2])) return p
  }
  return null
}

/** Point du paysage au centre de la vue ; à défaut, le point visé par l'orbite. */
export function lookedAt(land: Landscape, orbit: Orbit): Vec3 {
  const { eye, forward } = basis(orbit)
  return groundHit(land, eye, forward) ?? orbit.target
}

const MAX_CLEAR_PITCH = 1.35
/** Marge au-dessus du sol, pour l'œil et pour la ligne de vue. */
const EYE_MARGIN = 2

/**
 * Plus petite inclinaison, à partir de celle voulue, d'où aucune colline ne cache la cible.
 * `buried` : la cible est sous terre (sol translucide), seul l'œil doit rester dehors.
 */
export function clearPitch(land: Landscape, orbit: Orbit, wanted: number, buried: boolean): number {
  const { target, distance, yaw } = orbit
  const blocked = (pitch: number): boolean => {
    const flat = Math.cos(pitch)
    const dir: Vec3 = [flat * Math.sin(yaw), Math.sin(pitch), flat * Math.cos(yaw)]
    for (let t = buried ? distance : Math.min(4, distance); ; t = Math.min(t + 2, distance)) {
      const p: Vec3 = [target[0] + dir[0] * t, target[1] + dir[1] * t, target[2] + dir[2] * t]
      const margin = t === distance ? EYE_MARGIN : 0
      if (isInside(land.dims, p) && p[1] < land.ground(p[0], p[2]) + margin) return true
      if (t >= distance) return false
    }
  }
  let pitch = wanted
  while (pitch < MAX_CLEAR_PITCH && blocked(pitch)) pitch += 0.05
  return pitch
}

/** Ramène un point dans le volume du terrarium, au-dessus du sol. */
export function keepInside(land: Landscape, [x, y, z]: Vec3): Vec3 {
  const px = clamp(x, 2, land.dims.x - 2)
  const pz = clamp(z, 2, land.dims.z - 2)
  return [px, clamp(y, land.ground(px, pz) + EYE_MARGIN, land.dims.y - 2), pz]
}

export type Biome = 'lake' | 'bank' | 'underground'

/** Un lieu représentatif : le plus grand fond, une berge, ou la terre la plus épaisse. */
export function findBiome(land: Landscape, biome: Biome): Vec3 {
  const { dims, waterLevel, ground } = land
  const HALF = 10
  let best: Vec3 = [dims.x / 2, ground(dims.x / 2, dims.z / 2), dims.z / 2]
  let bestScore = -Infinity
  for (let z = HALF; z < dims.z - HALF; z += 4) {
    for (let x = HALF; x < dims.x - HALF; x += 4) {
      let wet = 0
      let depth = 0
      let samples = 0
      for (let dz = -HALF; dz <= HALF; dz += 5) {
        for (let dx = -HALF; dx <= HALF; dx += 5) {
          const under = waterLevel - ground(x + dx, z + dz)
          wet += under > 0 ? 1 : 0
          depth += under
          samples++
        }
      }
      const offCentre = Math.hypot(x / dims.x - 0.5, z / dims.z - 0.5)
      const score =
        biome === 'lake'
          ? depth / samples
          : biome === 'bank'
            ? -Math.abs(wet / samples - 0.5) - offCentre * 0.2
            : -depth / samples
      if (score > bestScore) {
        bestScore = score
        const floor = ground(x, z)
        const y =
          biome === 'lake'
            ? (floor + Math.max(floor, waterLevel)) / 2
            : biome === 'bank'
              ? Math.max(floor, waterLevel)
              : floor - 3
        best = [x, y, z]
      }
    }
  }
  return best
}
