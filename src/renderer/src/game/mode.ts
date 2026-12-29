/** Modes de jeu (S0). Détermine HUD, règles éditables, et présence du jardinier. */

export type GameMode = 'campaign' | 'sandbox' | 'terrarium'

export interface ModeInfo {
  id: GameMode
  /** Titre affiché dans le menu. */
  title: string
  /** Une ligne d’explication sous le bouton. */
  blurb: string
  /** Le joueur peut intervenir (semer, placer, etc.). */
  gardener: boolean
  /** Les curseurs de règles sont accessibles. */
  editableRules: boolean
  /** Quêtes + score actifs. */
  quests: boolean
  /** Budget de pouvoir de départ (∞ = illimité en bac à sable). */
  powerBudget: number | 'unlimited'
}

export const MODES: Record<GameMode, ModeInfo> = {
  campaign: {
    id: 'campaign',
    title: 'Nouvelle partie',
    blurb: 'Jardinier avec quêtes et score. Règles stables.',
    gardener: true,
    editableRules: false,
    quests: true,
    powerBudget: 20
  },
  sandbox: {
    id: 'sandbox',
    title: 'Bac à sable',
    blurb: 'Tous les réglages, interventions libres, pas de pression.',
    gardener: true,
    editableRules: true,
    quests: false,
    powerBudget: 'unlimited'
  },
  terrarium: {
    id: 'terrarium',
    title: 'Terrarium',
    blurb: 'Vivarium autonome : observer, sans quête ni outils.',
    gardener: false,
    editableRules: true,
    quests: false,
    powerBudget: 0
  }
}
