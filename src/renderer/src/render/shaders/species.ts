import { d, std, tgpu } from 'typegpu'
import { CellType, MAX_AGE, Medium, Stage } from '../../sim/cell'

// Lecture d'une case (même découpage que sim/cell.ts) et apparence de chaque espèce.
// Pour ajouter une espèce : une entrée dans SPECIES. Le reste du rendu suit.

export const PLANT = CellType.Plant
export const NUTRIENT = CellType.Nutrient
/** Premier type d'animal : 3 herbivore, 4 carnivore, 5 omnivore, 6 fouisseur. */
export const FIRST_ANIMAL = CellType.Herbivore
export const WATER = Medium.Water

export const kindOf = (cell: number): number => {
  'use gpu'
  return cell & 7
}
export const energyOf = (cell: number): number => {
  'use gpu'
  return d.f32((cell >>> 3) & 31) / 31
}
export const mediumOf = (cell: number): number => {
  'use gpu'
  return (cell >>> 8) & 3
}
/** 0 jeune, 1 adulte, 2 ancien. */
export const stageOf = (cell: number): number => {
  'use gpu'
  return (cell >>> 10) & 3
}
export const ageOf = (cell: number): number => {
  'use gpu'
  return (cell >>> 12) & MAX_AGE
}
/** Direction du dernier geste : indice dans REACH. */
export const facingOf = (cell: number): number => {
  'use gpu'
  return (cell >>> 23) & 15
}
export const actionOf = (cell: number): number => {
  'use gpu'
  return (cell >>> 27) & 7
}
/** Cap au tick précédent : 0 = +x, 1 = -x, 2 = +z, 3 = -z. */
export const previousHeadingOf = (cell: number): number => {
  'use gpu'
  return cell >>> 30
}

/** Cap actuel ; un geste vertical garde le cap précédent. */
export const headingOf = (cell: number): number => {
  'use gpu'
  const facing = facingOf(cell)
  if (facing < 2) {
    return previousHeadingOf(cell)
  }
  return (facing - 2) & 3
}

/** Taille du corps selon l'étape de vie. */
export const growthOf = (cell: number): number => {
  'use gpu'
  const stage = stageOf(cell)
  if (stage === Stage.Young) {
    return 0.6
  }
  return std.select(d.f32(1), 0.94, stage === Stage.Old)
}

/** Mêmes directions, dans le même ordre, que REACH dans tick.wgsl. */
export const REACH = tgpu.const(d.arrayOf(d.vec3i), [
  d.vec3i(0, 1, 0),
  d.vec3i(0, -1, 0),
  d.vec3i(1, 0, 0),
  d.vec3i(-1, 0, 0),
  d.vec3i(0, 0, 1),
  d.vec3i(0, 0, -1),
  d.vec3i(1, 1, 0),
  d.vec3i(-1, 1, 0),
  d.vec3i(0, 1, 1),
  d.vec3i(0, 1, -1),
  d.vec3i(1, -1, 0),
  d.vec3i(-1, -1, 0),
  d.vec3i(0, -1, 1),
  d.vec3i(0, -1, -1)
])

/**
 * Silhouette d'une espèce, en cases. Repère du corps : x à droite, y en haut, z vers l'avant ;
 * l'origine est le centre de la case et le sol est à y = -0.5.
 */
export const Look = d.struct({
  // --- Corps terrestre : boules reliées et fondues entre elles, (y, z, rayon) ---
  hip: d.vec3f,
  chest: d.vec3f,
  head: d.vec3f,
  muzzle: d.vec3f,
  /** Oreille droite, de la base à la pointe : (x, y, z, rayon). La gauche est son miroir. */
  earBase: d.vec4f,
  earTip: d.vec4f,
  /** Pattes : (écart, z avant, z arrière, rayon). */
  legs: d.vec4f,
  /** Queue : (y du bout, z du bout, rayon à la base, rayon au bout). */
  tail: d.vec4f,
  /** Allure : (hauteur du bond, foulées par case, ampleur des pattes, battement de queue). */
  gait: d.vec4f,

  // --- Corps aquatique ---
  /** Demi-axes du corps. */
  fish: d.vec3f,
  /** Nageoire caudale : (demi-hauteur, demi-longueur) ; dorsale : (demi-hauteur, demi-longueur). */
  fins: d.vec4f,

  // --- Robe (couleurs linéaires) ---
  coat: d.vec3f,
  belly: d.vec3f,
  /** Bout de la queue, pattes, oreilles, nageoires. */
  accent: d.vec3f,
  /** Force des rayures (0 = unie). */
  stripes: d.f32
})

/** Indice = type - FIRST_ANIMAL. */
export const SPECIES: d.InferInput<typeof Look>[] = [
  {
    // Herbivore : un lièvre gris-bleu, qui avance par bonds ; dans l'eau, un poisson rond.
    hip: [-0.17, -0.2, 0.21],
    chest: [-0.16, 0.14, 0.165],
    head: [0.06, 0.34, 0.135],
    muzzle: [0.01, 0.46, 0.08],
    earBase: [0.055, 0.16, 0.29, 0.035],
    earTip: [0.1, 0.47, 0.16, 0.03],
    legs: [0.095, 0.17, -0.2, 0.042],
    tail: [-0.1, -0.44, 0.07, 0.085],
    gait: [0.2, 1, 0.16, 0.02],
    fish: [0.13, 0.27, 0.36],
    fins: [0.2, 0.13, 0.13, 0.2],
    coat: [0.06, 0.1, 0.175],
    belly: [0.27, 0.32, 0.38],
    accent: [0.09, 0.14, 0.24],
    stripes: 0
  },
  {
    // Carnivore : un renard roux, bas et allongé, longue queue ; dans l'eau, un brochet rouge.
    hip: [-0.11, -0.24, 0.145],
    chest: [-0.09, 0.18, 0.155],
    head: [0.1, 0.41, 0.125],
    muzzle: [0.04, 0.61, 0.04],
    earBase: [0.07, 0.18, 0.38, 0.045],
    earTip: [0.1, 0.35, 0.36, 0.008],
    legs: [0.085, 0.21, -0.25, 0.036],
    tail: [-0.1, -0.76, 0.045, 0.075],
    gait: [0.03, 2, 0.15, 0.1],
    fish: [0.11, 0.16, 0.56],
    fins: [0.2, 0.12, 0.12, 0.12],
    coat: [0.3, 0.05, 0.014],
    belly: [0.42, 0.35, 0.28],
    accent: [0.03, 0.016, 0.014],
    stripes: 0.35
  },
  {
    // Omnivore : un sanglier ocre, massif, tête basse ; dans l'eau, une carpe.
    hip: [-0.1, -0.22, 0.2],
    chest: [-0.05, 0.14, 0.235],
    head: [-0.06, 0.42, 0.155],
    muzzle: [-0.13, 0.63, 0.07],
    earBase: [0.09, 0.07, 0.36, 0.045],
    earTip: [0.14, 0.2, 0.31, 0.015],
    legs: [0.115, 0.19, -0.24, 0.045],
    tail: [-0.12, -0.54, 0.025, 0.02],
    gait: [0.02, 2, 0.11, 0.06],
    fish: [0.16, 0.23, 0.46],
    fins: [0.19, 0.12, 0.1, 0.24],
    coat: [0.15, 0.078, 0.022],
    belly: [0.2, 0.13, 0.07],
    accent: [0.045, 0.026, 0.015],
    stripes: 0.2
  },
  {
    // Fouisseur : une taupe au pelage violacé, trapue, museau pointu et larges pattes roses.
    // Elle ne nage pas ; sa forme de poisson ne sert jamais.
    hip: [-0.2, -0.17, 0.22],
    chest: [-0.19, 0.1, 0.21],
    head: [-0.2, 0.3, 0.13],
    muzzle: [-0.24, 0.52, 0.035],
    earBase: [0.05, -0.12, 0.3, 0.02],
    earTip: [0.06, -0.11, 0.3, 0.015],
    legs: [0.2, 0.2, -0.22, 0.062],
    tail: [-0.2, -0.5, 0.03, 0.015],
    gait: [0, 3, 0.1, 0.03],
    fish: [0.13, 0.13, 0.3],
    fins: [0.1, 0.1, 0.1, 0.1],
    coat: [0.075, 0.05, 0.095],
    belly: [0.13, 0.09, 0.13],
    accent: [0.62, 0.27, 0.24],
    stripes: 0
  }
]
