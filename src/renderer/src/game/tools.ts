import { CellType } from '../sim/cell'

export type ToolId = 'seed' | 'feed' | 'herbivores' | 'omnivores' | 'carnivores' | 'burrowers'

/** Un outil du jardinier : ce qu'un clic pose, et ce qu'il coûte. */
export interface Tool {
  id: ToolId
  label: string
  /** Pastille de la couleur de l'espèce dans le panneau Populations. */
  color: string
  hint: string
  cost: number
  kind: CellType
  count: number
  /** Rayon de la zone touchée, en cases. */
  radius: number
  energy: number
  /** Instinct de groupe moyen de l'espèce (voir founder_genes dans init.wgsl). */
  social: number
}

export const TOOLS: readonly Tool[] = [
  {
    id: 'seed', label: 'Semer', color: '#5dca5d', cost: 1,
    hint: 'Une touffe de plantes, sur la terre ou au fond de l’eau.',
    kind: CellType.Plant, count: 14, radius: 4, energy: 10, social: 0
  },
  {
    id: 'feed', label: 'Nourrir', color: '#c4a06a', cost: 1,
    hint: 'Des nutriments : ils nourrissent les omnivores et font pousser les plantes voisines.',
    kind: CellType.Nutrient, count: 12, radius: 4, energy: 31, social: 0
  },
  {
    id: 'herbivores', label: 'Herbivores', color: '#6aa8ff', cost: 3,
    hint: 'Un petit troupeau. Pose-le près des plantes.',
    kind: CellType.Herbivore, count: 6, radius: 3, energy: 18, social: 10
  },
  {
    id: 'omnivores', label: 'Omnivores', color: '#ffb347', cost: 4,
    hint: 'Ils mangent de tout, et chassent les jeunes quand ils ont faim.',
    kind: CellType.Omnivore, count: 4, radius: 3, energy: 20, social: 6
  },
  {
    id: 'carnivores', label: 'Carnivores', color: '#ff6b6b', cost: 5,
    hint: 'Une petite meute. Il lui faut des proies tout près.',
    kind: CellType.Carnivore, count: 4, radius: 3, energy: 22, social: 8
  },
  {
    id: 'burrowers', label: 'Fouisseurs', color: '#c79be8', cost: 3,
    hint: 'Ils vivent sous la terre, loin de l’eau, et mangent les racines.',
    kind: CellType.Burrower, count: 5, radius: 3, energy: 22, social: 3
  }
]
