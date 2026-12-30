import type { CameraMode } from '../render/cameraRig'

/** Modes de jeu. Déterminent le HUD, les règles éditables, la caméra et la présence du jardinier. */

export type GameMode = 'campaign' | 'sandbox' | 'terrarium' | 'chill'

export interface ModeInfo {
  id: GameMode
  /** Titre affiché dans le menu. */
  title: string
  /** Une ligne d’explication sous le bouton. */
  blurb: string
  /** Le joueur peut intervenir (semer, placer, etc.). */
  gardener: boolean
  /** Les curseurs de règles sont accessibles ; sinon le panneau est en lecture seule. */
  editableRules: boolean
  /** Quêtes + score actifs. */
  quests: boolean
  /** Budget de pouvoir de départ (illimité en bac à sable). */
  powerBudget: number | 'unlimited'
  /** Caméra au lancement du mode. */
  camera: CameraMode
  /** Ne montre au départ que l'état et le panneau Caméra (H affiche le reste). */
  minimalHud: boolean
  /** Lance la simulation dès l'entrée dans le mode, à cette vitesse (ticks/s). */
  autoplay: number | null
}

export const MODES: Record<GameMode, ModeInfo> = {
  campaign: {
    id: 'campaign',
    title: 'Nouvelle partie',
    blurb: 'Jardinier avec quêtes et score. Règles stables.',
    gardener: true,
    editableRules: false,
    quests: true,
    powerBudget: 20,
    camera: 'orbit',
    minimalHud: false,
    autoplay: null
  },
  sandbox: {
    id: 'sandbox',
    title: 'Bac à sable',
    blurb: 'Tous les réglages, interventions libres, pas de pression.',
    gardener: true,
    editableRules: true,
    quests: false,
    powerBudget: 'unlimited',
    camera: 'orbit',
    minimalHud: false,
    autoplay: null
  },
  terrarium: {
    id: 'terrarium',
    title: 'Terrarium',
    blurb: 'Vivarium autonome : observer, sans quête ni outils.',
    gardener: false,
    editableRules: false,
    quests: false,
    powerBudget: 0,
    camera: 'orbit',
    minimalHud: false,
    autoplay: null
  },
  chill: {
    id: 'chill',
    title: 'Chill',
    blurb: 'Se laisser porter : la caméra se balade et suit les animaux toute seule.',
    gardener: false,
    editableRules: false,
    quests: false,
    powerBudget: 0,
    camera: 'tour',
    minimalHud: true,
    autoplay: 5
  }
}

const STORAGE_KEY = 'biosphere.mode'

/** Mode choisi pendant cette session : il survit à un rechargement, pas à la fermeture. */
export function savedMode(): GameMode | null {
  const saved = sessionStorage.getItem(STORAGE_KEY)
  return saved !== null && Object.hasOwn(MODES, saved) ? (saved as GameMode) : null
}

export function saveMode(mode: GameMode | null): void {
  if (mode === null) sessionStorage.removeItem(STORAGE_KEY)
  else sessionStorage.setItem(STORAGE_KEY, mode)
}
