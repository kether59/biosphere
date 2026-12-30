/** Modes de jeu. Déterminent le HUD, les règles éditables, la caméra et la présence du jardinier. */

export type GameMode = 'campaign' | 'sandbox' | 'terrarium'

export interface ModeInfo {
  id: GameMode
  /** Titre affiché dans le menu. */
  title: string
  /** Une ligne d’explication sous le bouton. */
  blurb: string
  /** Le joueur peut intervenir (semer, placer, etc.). */
  gardener: boolean
  /** Les curseurs de règles sont accessibles ; sinon il n'y a pas de panneau Règles. */
  editableRules: boolean
  /** Quêtes + score actifs. */
  quests: boolean
  /** Budget de pouvoir de départ (illimité en bac à sable). */
  powerBudget: number | 'unlimited'
  /** Caméra automatique au lancement du mode (elle reste débrayable). */
  autoCamera: boolean
  /** Ne montre au départ que l'état et le panneau Caméra (H ou le bouton affiche le reste). */
  minimalHud: boolean
  /** Lance la simulation dès l'entrée dans le mode, à cette vitesse (ticks/s). */
  autoplay: number | null
}

export const MODES: Record<GameMode, ModeInfo> = {
  campaign: {
    id: 'campaign',
    title: 'Nouvelle partie',
    blurb: 'Une quête à réussir, avec un pouvoir limité pour semer et ajouter des animaux.',
    gardener: true,
    editableRules: false,
    quests: true,
    powerBudget: 20,
    autoCamera: false,
    minimalHud: false,
    autoplay: null
  },
  sandbox: {
    id: 'sandbox',
    title: 'Bac à sable',
    blurb: 'Tous les outils sans limite, et les règles du monde à régler.',
    gardener: true,
    editableRules: true,
    quests: false,
    powerBudget: 'unlimited',
    autoCamera: false,
    minimalHud: false,
    autoplay: null
  },
  terrarium: {
    id: 'terrarium',
    title: 'Terrarium',
    blurb: 'Regarder vivre le monde, sans quête ni outils. La caméra se balade toute seule, ou tu la prends en main.',
    gardener: false,
    editableRules: false,
    quests: false,
    powerBudget: 0,
    autoCamera: true,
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
