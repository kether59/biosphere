import type { CameraRig } from './cameraRig'
import type { Tracker } from './tracker'

/** Durée des plans, en secondes : une balade, puis un animal ou un groupe, puis une balade… */
export const SHOT = { tour: 40, follow: 25 } as const
/** Sans rien à suivre après ce délai, on repart en balade. */
const EMPTY_AFTER = 3

/** Caméra automatique : enchaîne les plans toute seule, et s'efface quand on prend la main. */
export interface Director {
  readonly auto: boolean
  /** Passer en manuel garde la vue du moment, en orbite. */
  setAuto: (auto: boolean) => void
  /** À appeler à chaque image, avant celle de la caméra. true si le plan vient de changer. */
  update: (dt: number) => boolean
}

export function createDirector(
  rig: CameraRig,
  tracker: Tracker,
  random: () => number = Math.random
): Director {
  let auto = false
  let elapsed = 0

  const tour = (): void => {
    elapsed = 0
    rig.setMode('tour')
  }
  const follow = (): void => {
    elapsed = 0
    tracker.setKind(random() < 0.5 ? 'organism' : 'group')
    tracker.pick()
    rig.setMode('follow')
  }

  return {
    get auto() {
      return auto
    },
    setAuto(next) {
      if (next === auto) return
      auto = next
      rig.spin = next
      if (next) tour()
      else rig.setMode('orbit')
    },
    update(dt) {
      // L'utilisateur a pris la main : le plan reprendra où il en était.
      if (!auto || rig.paused) return false
      elapsed += dt
      if (rig.mode === 'tour') {
        if (elapsed < SHOT.tour) return false
        follow()
        return true
      }
      if (elapsed < (tracker.aim() ? SHOT.follow : EMPTY_AFTER)) return false
      tour()
      return true
    }
  }
}
