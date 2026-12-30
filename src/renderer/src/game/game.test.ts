import { describe, expect, it } from 'vitest'
import type { AnimalName, Census, Counts, Society } from '../sim/stats'
import { MODES } from './mode'
import { createPower } from './power'
import { QUEST, advanceQuest, newQuest } from './quest'

const census = (herds: number, missing?: AnimalName): Pick<Census, 'counts' | 'society'> => {
  const counts: Counts = {
    Empty: 0, Plant: 9, Nutrient: 9, Herbivore: 9, Carnivore: 9, Omnivore: 9, Burrower: 9
  }
  if (missing) counts[missing] = 0
  return { counts, society: () => ({ groups: herds }) as Society }
}

describe('pouvoir', () => {
  it('est limité en campagne, illimité en bac à sable, absent ailleurs', () => {
    const campaign = createPower(MODES.campaign)
    expect(campaign.spend(15)).toBe(true)
    expect(campaign.spend(6)).toBe(false)
    expect(campaign.remaining()).toBe(5)
    campaign.reset()
    expect(campaign.remaining()).toBe(20)
    expect(createPower(MODES.sandbox).spend(1e6)).toBe(true)
    expect(createPower(MODES.terrarium).spend(1)).toBe(false)
    expect(createPower(MODES.terrarium).spend(0)).toBe(false)
  })

  it('rend les points d’une action sans effet, jamais plus que le budget', () => {
    const power = createPower(MODES.campaign)
    power.spend(5)
    power.refund(5)
    expect(power.remaining()).toBe(20)
    power.refund(5)
    expect(power.remaining()).toBe(20)
  })

  it('refuse un coût négatif ou invalide', () => {
    const power = createPower(MODES.campaign)
    expect(power.spend(-5)).toBe(false)
    expect(power.spend(NaN)).toBe(false)
    expect(power.remaining()).toBe(20)
  })
})

describe('quête', () => {
  it('est gagnée après assez de ticks d’affilée', () => {
    let state = newQuest()
    for (let tick = 10; tick <= QUEST.hold; tick += 10) state = advanceQuest(state, tick, census(3))
    expect(state.status).toBe('playing')
    state = advanceQuest(state, QUEST.hold + 10, census(3))
    expect(state.status).toBe('won')
    expect(advanceQuest(state, 9999, census(0, 'Carnivore'))).toBe(state)
  })

  it('repart de zéro quand les troupeaux manquent', () => {
    let state = advanceQuest(newQuest(), 10, census(3))
    state = advanceQuest(state, 500, census(3))
    expect(state.held).toBe(490)
    expect(advanceQuest(state, 510, census(2)).held).toBe(0)
  })

  it('est perdue si une espèce disparaît ou si le temps est écoulé', () => {
    expect(advanceQuest(newQuest(), 10, census(3, 'Omnivore'))).toMatchObject({
      status: 'lost',
      extinct: 'Omnivore'
    })
    expect(advanceQuest(newQuest(), QUEST.deadline, census(0)).status).toBe('lost')
  })
})
