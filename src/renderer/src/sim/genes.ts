// Gènes d'un animal, un u32 dans une grille parallèle à celle des cases :
//   bits 0-3    vue
//   bits 4-7    vigilance
//   bits 8-11   instinct de groupe
//   bits 12-15  vitesse
//   bits 16-23  groupe
//   bits 24-31  génération (0–255)
// Un caractère va de 0 à 15 ; 8 applique les règles telles quelles.
// Le même découpage est repris dans init.wgsl, tick.wgsl et count.wgsl.

export const TRAITS = ['sight', 'wary', 'social', 'speed'] as const
export type Trait = (typeof TRAITS)[number]

export const MAX_TRAIT = 15
export const MAX_GENERATION = 255
/** Nombre de groupes différents possibles par espèce. */
export const CLANS = 256

export type Genes = Record<Trait, number> & { clan: number; generation: number }

export function decodeGenes(genes: number): Genes {
  return {
    sight: genes & 15,
    wary: (genes >>> 4) & 15,
    social: (genes >>> 8) & 15,
    speed: (genes >>> 12) & 15,
    clan: (genes >>> 16) & 255,
    generation: genes >>> 24
  }
}
