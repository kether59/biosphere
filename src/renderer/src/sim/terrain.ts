// Relief du monde de départ : une hauteur de sol par colonne, calculée à partir d'une graine.
// Fait sur le CPU et non dans init.wgsl : pour garantir la part immergée, il faut trier
// toutes les colonnes, ce qu'un shader qui ne voit que sa case ne peut pas faire.

export interface TerrainDims {
  x: number
  y: number
  z: number
}

export interface Terrain {
  /** Nombre de cases de terre dans chaque colonne, index x + z * dims.x. */
  heights: Uint32Array<ArrayBuffer>
  /** Les cases vides sous cette hauteur sont de l'eau. */
  waterLevel: number
}

/** Part de la surface sous l'eau par défaut, en %. */
export const DEFAULT_WATER_PERCENT = 35

/** Les graines vont de 0 à MAX_SEED inclus : six chiffres, faciles à noter. */
export const MAX_SEED = 999_999

// En fraction de la hauteur du monde.
const WATER_LEVEL = 0.34
const RELIEF = 0.26

export function randomSeed(): number {
  return Math.floor(Math.random() * (MAX_SEED + 1))
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const smoothstep = (low: number, high: number, value: number): number => {
  const t = clamp((value - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Même mélange de bits que hash() dans les shaders. */
function hash(value: number): number {
  const state = (Math.imul(value, 747796405) + 2891336453) >>> 0
  const word = Math.imul((state >>> ((state >>> 28) + 4)) ^ state, 277803737) >>> 0
  return ((word >>> 22) ^ word) >>> 0
}

type Field = (x: number, z: number) => number

/** Bruit de valeur 2D lissé, dans [0, 1]. */
function noise(seed: number, salt: number): Field {
  const key = hash(seed + salt)
  const corner: Field = (x, z) => hash(x ^ hash(z ^ key)) / 2 ** 32
  return (x, z) => {
    const x0 = Math.floor(x)
    const z0 = Math.floor(z)
    const u = smoothstep(0, 1, x - x0)
    const v = smoothstep(0, 1, z - z0)
    return mix(
      mix(corner(x0, z0), corner(x0 + 1, z0), u),
      mix(corner(x0, z0 + 1), corner(x0 + 1, z0 + 1), u),
      v
    )
  }
}

/** Grande forme du paysage : positive sur les terres, négative dans les bassins. */
function landform(dims: TerrainDims, random: (salt: number) => number): Field {
  const short = Math.min(dims.x, dims.z)
  const angle = random(1) * 2 * Math.PI
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  // Centre décalé, pour que lacs et îles ne soient pas toujours au milieu.
  const cx = dims.x * mix(0.35, 0.65, random(2))
  const cz = dims.z * mix(0.35, 0.65, random(3))
  const radial: Field = (x, z) => 1 - Math.hypot(x - cx, z - cz) / (short * 0.45)

  const forms: Field[] = [
    // Côte : la terre d'un côté, l'eau de l'autre.
    (x, z) => ((x - cx) * cos + (z - cz) * sin) / (short * 0.5),
    // Lac entouré de terres.
    (x, z) => -radial(x, z),
    // Île ou presqu'île.
    radial,
    // Vallée inondée qui traverse le monde.
    (x, z) => Math.abs((x - cx) * cos + (z - cz) * sin) / (short * 0.25) - 1
  ]
  return forms[Math.floor(random(4) * forms.length)]
}

/**
 * Relief tiré de la graine. `waterPercent` % des colonnes sont sous l'eau, quelle que soit
 * la graine : le niveau de la mer est fixé par rapport aux colonnes triées par altitude.
 */
export function createTerrain(dims: TerrainDims, seed: number, waterPercent: number): Terrain {
  const random = (salt: number): number => hash(hash(seed) + salt) / 2 ** 32
  const form = landform(dims, random)
  const octaves = [noise(seed, 11), noise(seed, 12), noise(seed, 13)]
  const wavelength = mix(48, 72, random(5))
  const ruggedness = mix(0.8, 1.3, random(6))

  const count = dims.x * dims.z
  const raw = new Float32Array(count)
  for (let z = 0; z < dims.z; z++) {
    for (let x = 0; x < dims.x; x++) {
      const px = x / wavelength
      const pz = z / wavelength
      const detail =
        octaves[0](px, pz) * 0.6 +
        octaves[1](px * 2.1, pz * 2.1) * 0.28 +
        octaves[2](px * 4.3, pz * 4.3) * 0.12
      raw[x + z * dims.x] = clamp(form(x, z), -1.2, 1.2) * 0.6 + (detail * 2 - 1) * ruggedness
    }
  }

  const sorted = raw.slice().sort()
  const at = (fraction: number): number => sorted[clamp(Math.round(fraction * count), 0, count - 1)]
  const wet = clamp(waterPercent / 100, 0, 1)
  const shore = at(wet)
  // Mise à l'échelle de chaque côté de la rive : tout monde a un vrai fond et de vraies collines.
  const highest = Math.max(at(wet + (1 - wet) * 0.97) - shore, 1e-3)
  const deepest = Math.max(shore - at(wet * 0.03), 1e-3)
  const hills = mix(0.7, 1.15, random(7))

  const waterLevel = Math.round(WATER_LEVEL * dims.y)
  const heights = new Uint32Array(count)
  for (let i = 0; i < count; i++) {
    const altitude = raw[i] - shore
    const scaled = altitude < 0 ? altitude / deepest : (altitude / highest) * hills
    // Aplatit le terrain près de la rive : berges en pente douce.
    const shaped = clamp(scaled, -1, 1.25) * smoothstep(-0.25, 0.75, Math.abs(scaled))
    const height = Math.round(waterLevel + shaped * RELIEF * dims.y)
    // Au moins une case d'eau sur les colonnes immergées, aucune sur les autres.
    heights[i] =
      altitude < 0
        ? clamp(height, 3, waterLevel - 1)
        : clamp(height, waterLevel, dims.y - 8)
  }
  return { heights, waterLevel }
}
