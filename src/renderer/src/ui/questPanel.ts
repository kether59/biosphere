import type { Power } from '../game/power'
import { QUEST, type QuestState } from '../game/quest'
import type { AnimalName } from '../sim/stats'
import { createCollapsible } from './collapsible'

const SPECIES: Record<AnimalName, string> = {
  Herbivore: 'herbivores',
  Carnivore: 'carnivores',
  Omnivore: 'omnivores',
  Burrower: 'fouisseurs'
}

/** Quête, score et pouvoir. Renvoie la fonction qui met l'affichage à jour. */
export function createQuestPanel(power: Power): (state: QuestState) => void {
  const host = document.querySelector<HTMLDivElement>('#quest')!
  const body = createCollapsible(host, 'Quête', { id: 'quest', defaultOpen: true })
  const goal = document.createElement('div')
  goal.className = 'quest-goal'
  goal.textContent =
    `Garder toutes les espèces en vie et au moins ${QUEST.herds} groupes d’herbivores ` +
    `pendant ${QUEST.hold} ticks d’affilée, avant le tick ${QUEST.deadline}.`
  const progress = document.createElement('progress')
  progress.max = QUEST.hold
  const outcome = document.createElement('div')
  const score = document.createElement('div')
  const budget = document.createElement('div')
  budget.title = 'Les outils du jardinier arrivent dans une prochaine étape.'
  body.append(goal, progress, outcome, score, budget)

  return (state) => {
    progress.value = Math.min(state.held, QUEST.hold)
    outcome.className = `quest-${state.status}`
    outcome.textContent =
      state.status === 'won'
        ? 'Quête réussie !'
        : state.status === 'playing'
          ? `${state.held} / ${QUEST.hold} ticks · ${state.herds} groupes d’herbivores`
          : state.extinct
            ? `Perdu : plus de ${SPECIES[state.extinct]}.`
            : 'Perdu : le temps est écoulé.'
    score.textContent = `Score : ${state.score}`
    budget.textContent = `Pouvoir : ${power.remaining()}`
  }
}
