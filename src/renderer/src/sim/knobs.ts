import { DEFAULT_RULES, type Rules } from './rules'

/**
 * Réglages simples : chaque curseur a cinq crans et règle d'un coup plusieurs règles qui vont
 * ensemble. Le cran du milieu redonne toujours les règles par défaut.
 */
export interface Knob {
  id: string
  label: string
  hint: string
  /** Nom de chaque cran, du plus faible au plus fort. */
  levels: readonly [string, string, string, string, string]
  /** Valeur de chaque règle à chaque cran. Une règle n'appartient qu'à un seul curseur. */
  values: Partial<Record<keyof Rules, readonly [number, number, number, number, number]>>
}

export const NORMAL = 2

export const KNOBS: readonly Knob[] = [
  {
    id: 'plants',
    label: 'Végétation',
    hint: 'Vitesse à laquelle les plantes poussent et se ressèment.',
    levels: ['désertique', 'clairsemée', 'normale', 'dense', 'luxuriante'],
    values: {
      growthChance: [4, 9, 16, 26, 40],
      seedRain: [1, 3, 6, 12, 24],
      plantRegrow: [10, 22, 40, 70, 110]
    }
  },
  {
    id: 'hunger',
    label: 'Faim',
    hint: 'Vitesse à laquelle les animaux dépensent leur énergie.',
    levels: ['très faible', 'faible', 'normale', 'forte', 'très forte'],
    values: { energyCostPeriod: [16, 12, 9, 7, 5] }
  },
  {
    id: 'births',
    label: 'Naissances',
    hint: 'Facilité à faire des petits, et foule supportée.',
    levels: ['très rares', 'rares', 'normales', 'fréquentes', 'très fréquentes'],
    values: {
      herbReproThreshold: [28, 25, 22, 19, 16],
      omniReproThreshold: [31, 29, 27, 24, 21],
      carnReproThreshold: [29, 26, 23, 20, 17],
      burrReproThreshold: [30, 27, 24, 21, 18],
      herbCrowd: [8, 11, 14, 18, 24]
    }
  },
  {
    id: 'lifespan',
    label: 'Durée de vie',
    hint: 'Âge auquel les animaux meurent de vieillesse.',
    levels: ['très courte', 'courte', 'normale', 'longue', 'très longue'],
    values: {
      herbLifespan: [350, 500, 700, 950, 1250],
      omniLifespan: [450, 650, 900, 1200, 1500],
      carnLifespan: [600, 850, 1200, 1500, 1800],
      burrLifespan: [400, 600, 800, 1050, 1400]
    }
  },
  {
    id: 'hunting',
    label: 'Prédateurs',
    hint: 'Chances de réussir une chasse, face à des proies plus ou moins méfiantes.',
    levels: ['maladroits', 'peu doués', 'normaux', 'habiles', 'redoutables'],
    values: {
      huntSuccess: [20, 35, 50, 62, 75],
      alertness: [80, 70, 60, 50, 40]
    }
  },
  {
    id: 'groups',
    label: 'Vie en groupe',
    hint: 'Envie de rester avec les siens.',
    levels: ['solitaire', 'distante', 'normale', 'soudée', 'inséparable'],
    values: { herding: [0, 30, 60, 80, 100] }
  },
  {
    id: 'evolution',
    label: 'Évolution',
    hint: 'Fréquence des mutations à la naissance.',
    levels: ['arrêtée', 'lente', 'normale', 'rapide', 'très rapide'],
    values: { mutationPercent: [0, 10, 25, 50, 90] }
  },
  {
    id: 'days',
    label: 'Durée des jours',
    hint: 'Les plantes poussent surtout le jour.',
    levels: ['très courte', 'courte', 'normale', 'longue', 'très longue'],
    values: { dayLength: [100, 200, 400, 800, 1600] }
  }
]

const keysOf = (knob: Knob): (keyof Rules)[] => Object.keys(knob.values) as (keyof Rules)[]

export function applyKnob(rules: Rules, knob: Knob, level: number): Rules {
  const next = { ...rules }
  for (const key of keysOf(knob)) next[key] = knob.values[key]![level]
  return next
}

/** Cran où se trouvent les règles, ou null si le détail a été modifié à la main. */
export function knobLevel(rules: Rules, knob: Knob): number | null {
  const level = knob.levels.findIndex((_, i) =>
    keysOf(knob).every((key) => rules[key] === knob.values[key]![i])
  )
  return level < 0 ? null : level
}

/** Ambiance : une combinaison de crans prête à l'emploi ; les curseurs absents sont au milieu. */
export interface Preset {
  label: string
  hint: string
  levels: Record<string, number>
}

export const PRESETS: readonly Preset[] = [
  { label: 'Équilibre', hint: 'Les règles par défaut.', levels: {} },
  {
    label: 'Jungle',
    hint: 'Beaucoup de plantes, beaucoup de petits.',
    levels: { plants: 3, births: 3 }
  },
  {
    label: 'Disette',
    hint: 'Peu à manger, et une faim plus pressante.',
    levels: { plants: 1, hunger: 3 }
  },
  {
    label: 'Grande chasse',
    hint: 'Des prédateurs habiles et des troupeaux soudés.',
    levels: { hunting: 3, groups: 3 }
  },
  {
    label: 'Évolution rapide',
    hint: 'Des vies courtes et des mutations fréquentes.',
    levels: { evolution: 3, lifespan: 1 }
  }
]

export const presetRules = (preset: Preset): Rules =>
  KNOBS.reduce<Rules>(
    (rules, knob) => applyKnob(rules, knob, preset.levels[knob.id] ?? NORMAL),
    { ...DEFAULT_RULES }
  )

export const sameRules = (a: Rules, b: Rules): boolean =>
  (Object.keys(DEFAULT_RULES) as (keyof Rules)[]).every((key) => a[key] === b[key])
