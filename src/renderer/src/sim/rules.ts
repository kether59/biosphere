/** Règles de simulation modifiables en direct (envoyées au shader chaque tick). */
export interface Rules {
  // --- Plantes ---
  /** Proba, sur 1000 par tick, qu'une plante voisine gagne une case vide. */
  growthChance: number
  /** Graines qui lèvent loin des plantes, sur 100 000 par case de sol nu et par tick. */
  seedRain: number
  plantInitialEnergy: number
  /** Proba, sur 1000 par tick de jour, qu'une plante regagne 1 de biomasse. */
  plantRegrow: number
  plantBiteLoss: number
  /** Espérance de vie en ticks : ensuite, mort au hasard en une cinquantaine de ticks. */
  plantLifespan: number
  /** Hauteur maximale d'une plante au-dessus du sol, en cases. */
  plantMaxHeight: number
  /** Profondeur des racines dans le sol, en cases (0 = plantes en surface uniquement). */
  rootDepth: number
  // --- Nutriments ---
  /** Durée de décomposition, en ticks. */
  decayTicks: number
  /** Chance (%) qu'un nutriment décomposé laisse germer une plante. */
  germinationPercent: number
  /** La pousse est multipliée par ce facteur à côté d'un nutriment. */
  fertility: number
  // --- Tous les animaux ---
  energyCostPeriod: number
  /** Distance de vue en cases (doublée pour les omnivores et les carnivores). */
  vision: number
  /** Chance (%) par tick de repérer un prédateur proche et de fuir. */
  alertness: number
  /** Durée de l'enfance, en % de l'espérance de vie. */
  youthPercent: number
  /** Distance maximale du partenaire pour se reproduire (0 = pas besoin de partenaire). */
  mateRange: number
  // --- Herbivores ---
  gainPlant: number
  herbReproThreshold: number
  /** Au-delà de ce nombre de congénères en vue, plus de reproduction. */
  herbCrowd: number
  herbLifespan: number
  // --- Omnivores ---
  gainNutrient: number
  omniReproThreshold: number
  omniLifespan: number
  // --- Carnivores ---
  gainPrey: number
  carnReproThreshold: number
  carnLifespan: number
  // --- Chasse (omnivores et carnivores) ---
  /** Chance (%) de réussir une attaque, entre adultes. */
  huntSuccess: number
  /** Au-delà de ce nombre de congénères en vue, plus de reproduction. */
  hunterCrowd: number
  // --- Fouisseurs ---
  gainRoot: number
  burrReproThreshold: number
  /** Au-delà de ce nombre de congénères en vue, plus de reproduction. */
  burrCrowd: number
  burrLifespan: number
  /** Profondeur maximale des galeries, en cases. */
  digDepth: number
  /** Durée approximative d'une galerie abandonnée, en ticks. */
  tunnelTicks: number
  // --- Vie en groupe et évolution ---
  /** Force de l'instinct de groupe (%) : 0 = chacun pour soi. */
  herding: number
  /** Points de réussite (%) gagnés par compagnon de chasse proche (3 au plus). */
  packBonus: number
  /** Chance (%) que chaque caractère d'un petit diffère de celui de ses parents. */
  mutationPercent: number
  // --- Terrarium ---
  /** Proba de chute par tick, sur 1000 (gravité faible type terrarium). */
  gravityChance: number
  /** Durée d'un cycle jour+nuit en ticks. */
  dayLength: number
  /** Portion diurne 0–100 (%). */
  dayPercent: number
  /** Facteur de pousse la nuit, sur 100 (30 = 30 %). */
  nightGrowthPercent: number
}

export const DEFAULT_RULES: Rules = {
  growthChance: 16,
  seedRain: 6,
  plantInitialEnergy: 8,
  plantRegrow: 40,
  plantBiteLoss: 3,
  plantLifespan: 1200,
  plantMaxHeight: 8,
  rootDepth: 3,
  decayTicks: 60,
  germinationPercent: 20,
  fertility: 4,
  energyCostPeriod: 9,
  vision: 8,
  alertness: 60,
  youthPercent: 18,
  mateRange: 16,
  gainPlant: 4,
  herbReproThreshold: 22,
  herbCrowd: 14,
  herbLifespan: 700,
  gainNutrient: 5,
  omniReproThreshold: 27,
  omniLifespan: 900,
  gainPrey: 14,
  carnReproThreshold: 23,
  carnLifespan: 1200,
  huntSuccess: 50,
  hunterCrowd: 3,
  gainRoot: 5,
  burrReproThreshold: 24,
  burrCrowd: 3,
  burrLifespan: 800,
  digDepth: 6,
  tunnelTicks: 250,
  herding: 60,
  packBonus: 4,
  mutationPercent: 25,
  gravityChance: 120,
  dayLength: 400,
  dayPercent: 60,
  nightGrowthPercent: 30
}

/** Ordre des règles dans `struct Params` de tick.wgsl (vérifié par rules.test.ts). */
export const RULE_FIELDS: readonly [keyof Rules, string][] = [
  ['growthChance', 'growth_chance'],
  ['seedRain', 'seed_rain'],
  ['plantInitialEnergy', 'plant_initial'],
  ['plantRegrow', 'plant_regrow'],
  ['plantBiteLoss', 'plant_bite_loss'],
  ['plantLifespan', 'plant_lifespan'],
  ['plantMaxHeight', 'max_height'],
  ['rootDepth', 'root_depth'],
  ['decayTicks', 'decay_ticks'],
  ['germinationPercent', 'germination'],
  ['fertility', 'fertility'],
  ['energyCostPeriod', 'energy_cost_period'],
  ['vision', 'vision'],
  ['alertness', 'alertness'],
  ['youthPercent', 'youth_percent'],
  ['mateRange', 'mate_range'],
  ['gainPlant', 'gain_plant'],
  ['herbReproThreshold', 'herb_repro'],
  ['herbCrowd', 'herb_crowd'],
  ['herbLifespan', 'herb_lifespan'],
  ['gainNutrient', 'gain_nutrient'],
  ['omniReproThreshold', 'omni_repro'],
  ['omniLifespan', 'omni_lifespan'],
  ['gainPrey', 'gain_prey'],
  ['carnReproThreshold', 'carn_repro'],
  ['carnLifespan', 'carn_lifespan'],
  ['huntSuccess', 'hunt_success'],
  ['hunterCrowd', 'hunter_crowd'],
  ['gainRoot', 'gain_root'],
  ['burrReproThreshold', 'burr_repro'],
  ['burrCrowd', 'burr_crowd'],
  ['burrLifespan', 'burr_lifespan'],
  ['digDepth', 'dig_depth'],
  ['tunnelTicks', 'tunnel_ticks'],
  ['herding', 'herding'],
  ['packBonus', 'pack_bonus'],
  ['mutationPercent', 'mutation'],
  ['gravityChance', 'gravity_chance'],
  ['dayLength', 'day_length'],
  ['dayPercent', 'day_percent'],
  ['nightGrowthPercent', 'night_growth_percent']
]

/** size_x, size_y, size_z, seed, tick, _pad0 précèdent les règles : 6 u32 (24 octets). */
export function packRules(rules: Rules): Uint32Array<ArrayBuffer> {
  return new Uint32Array(RULE_FIELDS.map(([key]) => rules[key]))
}

export const RULES_OFFSET_BYTES = 24
export const RULES_BYTE_LENGTH = packRules(DEFAULT_RULES).byteLength
export const PARAMS_BYTE_LENGTH =
  Math.ceil((RULES_OFFSET_BYTES + RULES_BYTE_LENGTH) / 16) * 16
