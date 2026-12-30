/** Rythme des ticks, pour étaler chaque déplacement sur l'intervalle entre deux ticks. */
export interface Pacing {
  /** À appeler quand un tick vient d'être calculé (temps en ms). */
  tick: (now: number) => void
  /** Avancée depuis le dernier tick, de 0 à 1. */
  progress: (now: number) => number
}

/** Au-delà, ce n'est plus une lecture continue mais un pas isolé. */
const LONGEST_MS = 1300
const SINGLE_STEP_MS = 450

export function createPacing(): Pacing {
  let last = -Infinity
  let interval = SINGLE_STEP_MS
  return {
    tick(now) {
      const elapsed = now - last
      if (elapsed > LONGEST_MS) {
        interval = SINGLE_STEP_MS
      } else {
        // Moyenne glissante : absorbe les petites irrégularités de la minuterie.
        interval += (elapsed - interval) * 0.5
      }
      last = now
    },
    progress(now) {
      return Math.min(1, Math.max(0, (now - last) / Math.max(interval, 1)))
    }
  }
}
