/** Règles de simulation modifiables en direct (envoyées au shader chaque tick). */
export interface Rules {
  growthChance: number
  plantInitialEnergy: number
  plantBiteLoss: number
  gainPlant: number
  gainNutrient: number
  herbReproThreshold: number
  energyCostPeriod: number
  nutrientToPlantAge: number
  gainPrey: number
  carnReproThreshold: number
  /** Proba de chute par tick, sur 1000 (gravité faible type terrarium). */
  gravityChance: number
  /** Durée d'un cycle jour+nuit en ticks. */
  dayLength: number
  /** Portion diurne 0–100 (%). */
  dayPercent: number
  /** Facteur de pousse la nuit, sur 100 (30 = 30 %). */
  nightGrowthPercent: number
  /** Profondeur des racines dans le sol, en cases (0 = plantes en surface uniquement). */
  rootDepth: number
  /** Hauteur maximale d'une plante au-dessus du sol, en cases. */
  plantMaxHeight: number
}

export const DEFAULT_RULES: Rules = {
  growthChance: 6,
  plantInitialEnergy: 10,
  plantBiteLoss: 2,
  gainPlant: 4,
  gainNutrient: 3,
  herbReproThreshold: 24,
  energyCostPeriod: 6,
  nutrientToPlantAge: 10,
  gainPrey: 14,
  carnReproThreshold: 26,
  gravityChance: 120,
  dayLength: 400,
  dayPercent: 60,
  nightGrowthPercent: 30,
  rootDepth: 3,
  plantMaxHeight: 8
}

/**
 * Layout du uniform buffer (u32), doit matcher `struct Params` dans tick.wgsl.
 * size_x, size_y, size_z, seed, tick, _pad0 = 6 u32 (24 octets).
 */
export function packRules(rules: Rules): Uint32Array<ArrayBuffer> {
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
    rules.carnReproThreshold,
    rules.gravityChance,
    rules.dayLength,
    rules.dayPercent,
    rules.nightGrowthPercent,
    rules.rootDepth,
    rules.plantMaxHeight
  ])
}

export const RULES_OFFSET_BYTES = 24
export const RULES_BYTE_LENGTH = packRules(DEFAULT_RULES).byteLength
export const PARAMS_BYTE_LENGTH =
  Math.ceil((RULES_OFFSET_BYTES + RULES_BYTE_LENGTH) / 16) * 16
