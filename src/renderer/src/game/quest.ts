import { ANIMALS, type AnimalName, type Census } from '../sim/stats'

/** Quête provisoire de « Nouvelle partie » : garder toutes les espèces et des troupeaux. */
export const QUEST = {
  /** Groupes d'herbivores à maintenir. */
  herds: 3,
  /** Pendant ce nombre de ticks d'affilée. */
  hold: 1000,
  /** Au-delà de ce tick, la partie est perdue. */
  deadline: 5000
} as const

export interface QuestState {
  status: 'playing' | 'won' | 'lost'
  /** Dernier tick jugé. */
  tick: number
  herds: number
  /** Ticks d'affilée où l'objectif est tenu. */
  held: number
  score: number
  /** Espèce disparue, si c'est la cause de la défaite. */
  extinct: AnimalName | null
}

export const newQuest = (): QuestState => ({
  status: 'playing',
  tick: 0,
  herds: 0,
  held: 0,
  score: 0,
  extinct: null
})

/** Fait avancer la quête avec un nouveau comptage. Une partie finie ne change plus. */
export function advanceQuest(
  state: QuestState,
  tick: number,
  { counts, society }: Pick<Census, 'counts' | 'society'>
): QuestState {
  if (state.status !== 'playing' || tick <= state.tick) return state
  const herds = society('Herbivore')?.groups ?? 0
  const extinct = ANIMALS.find((name) => counts[name] === 0) ?? null
  // On ne compte l'intervalle que si l'objectif était déjà tenu au comptage précédent.
  const holding = herds >= QUEST.herds
  const held = holding && state.herds >= QUEST.herds ? state.held + tick - state.tick : 0
  const next = { tick, herds, held, extinct, score: Math.max(state.score, held + herds * 10) }
  if (extinct) return { ...next, status: 'lost' }
  if (held >= QUEST.hold) return { ...next, status: 'won' }
  return { ...next, status: tick >= QUEST.deadline ? 'lost' : 'playing' }
}
