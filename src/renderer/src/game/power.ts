import type { ModeInfo } from './mode'

/**
 * Pouvoir du jardinier. Tout outil (semer, placer…) doit passer par `spend` avant d'agir et
 * renoncer s'il renvoie false : c'est là que le mode de jeu autorise ou non l'intervention.
 */
export interface Power {
  /** Points restants ; Infinity en bac à sable. */
  remaining: () => number
  /** Débite `cost` points ; false, sans rien débiter, si le mode ou le budget l'interdit. */
  spend: (cost: number) => boolean
  /** Rend les points d'une action qui n'a finalement rien fait. */
  refund: (cost: number) => void
  /** Rend le budget de départ (nouveau monde). */
  reset: () => void
}

export function createPower({ gardener, powerBudget }: ModeInfo): Power {
  const budget = powerBudget === 'unlimited' ? Infinity : powerBudget
  let remaining = budget
  return {
    remaining: () => remaining,
    spend(cost) {
      if (!gardener || !(cost >= 0) || cost > remaining) return false
      remaining -= cost
      return true
    },
    refund(cost) {
      // Un nouveau monde a pu rendre tout le budget entre-temps.
      remaining = Math.min(budget, remaining + cost)
    },
    reset() {
      remaining = budget
    }
  }
}
