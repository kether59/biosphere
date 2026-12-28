/** Règles de simulation modifiables en direct (envoyées au shader chaque tick). */
export interface Rules {
  /** Chance de pousse d'une plante dans une case vide voisine, sur 1000. */
  growthChance: number
  /** Biomasse d'une plante qui vient de pousser (1–31). */
  plantInitialEnergy: number
  /** Biomasse perdue par bouchée d'herbivore. */
  plantBiteLoss: number
  /** Gain d'énergie herbivore par bouchée de plante. */
  gainPlant: number
  /** Gain d'énergie herbivore en mangeant un nutriment. */
  gainNutrient: number
  /** Seuil d'énergie pour la reproduction des herbivores. */
  herbReproThreshold: number
  /** Période du coût d'énergie (1 point tous les N ticks), herbivores et carnivores. */
  energyCostPeriod: number
  /** Ticks sans être mangé avant qu'un nutriment redevienne plante. */
  nutrientToPlantAge: number
  /** Gain d'énergie carnivore en mangeant un herbivore. */
  gainPrey: number
  /** Seuil d'énergie pour la reproduction des carnivores. */
  carnReproThreshold: number
}

export const DEFAULT_RULES: Rules = {
  growthChance: 6,
  plantInitialEnergy: 10,
  plantBiteLoss: 2,
  gainPlant: 4,
  gainNutrient: 3,
  herbReproThreshold: 24,
  energyCostPeriod: 4,
  nutrientToPlantAge: 10,
  gainPrey: 12,
  carnReproThreshold: 26
}

/**
 * Layout du uniform buffer (u32), doit matcher `struct Params` dans tick.wgsl.
 * size, seed, tick sont écrits à part par la simulation.
 */
export function packRules(rules: Rules): Uint32Array {
  return new Uint32Array([
    rules.growthChance,
    rules.plantInitialEnergy,
    rules.plantBiteLoss,
    rules.gainPlant,
    rules.gainNutrient,
    rules.herbReproThreshold,
    rules.energyCostPeriod,
    rules.nutrientToPlantAge,
    rules.gainPrey,
    rules.carnReproThreshold
  ])
}

/** Octets réservés aux règles dans le buffer params (après size/seed/tick + pad). */
export const RULES_OFFSET_BYTES = 16
export const RULES_BYTE_LENGTH = packRules(DEFAULT_RULES).byteLength
/** Taille du uniform : multiple de 16 (exigence WebGPU). */
export const PARAMS_BYTE_LENGTH =
  Math.ceil((RULES_OFFSET_BYTES + RULES_BYTE_LENGTH) / 16) * 16
