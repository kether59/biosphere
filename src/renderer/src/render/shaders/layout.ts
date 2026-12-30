import { d, tgpu } from 'typegpu'
import { Look, SPECIES } from './species'

/** Côté d'une brique, en cellules. Une brique résume 4³ cellules pour sauter le vide. */
export const BRICK = 4
export const BRICK_SHIFT = 2

// Contenu d'une brique : bits 1 à 6 = types présents (comme le masque des filtres).
export const HAS_EARTH = 1 << 0
export const HAS_WATER = 1 << 7
export const HAS_AIR = 1 << 8
/** Un animal, peut-être venu d'une brique voisine, touche cette brique. */
export const HAS_BODY = 1 << 9

/** Tout ce qui varie d'une image à l'autre. TypeGPU calcule l'alignement des champs. */
export const Scene = d.struct({
  eye: d.vec3f,
  right: d.vec3f,
  up: d.vec3f,
  forward: d.vec3f,
  /** Dimensions de la grille, en cellules. */
  dims: d.vec3i,
  /** Dimensions de la grille de briques. */
  brickDims: d.vec3i,
  cut: d.vec3f,
  lightDir: d.vec3f,
  lightColor: d.vec3f,
  zenith: d.vec3f,
  horizon: d.vec3f,
  ambientSky: d.vec3f,
  ambientGround: d.vec3f,
  /** Demi-largeur et demi-hauteur du champ de vision à distance 1. */
  fov: d.vec2f,
  resolution: d.vec2f,
  /** Décalage sous-pixel de l'échantillon courant. */
  jitter: d.vec2f,
  /** Décalage dans le disque du soleil (pénombre). */
  sunJitter: d.vec2f,
  mask: d.u32,
  night: d.f32,
  time: d.f32,
  /** Avancée entre le tick précédent (0) et le tick courant (1). */
  progress: d.f32,
  tick: d.u32,
  /** 1 : la terre devient translucide (racines, galeries et fouisseurs visibles). */
  xray: d.u32,
  /** 1 : chaque groupe d'animaux a sa couleur. */
  tribes: d.u32
})

export const traceLayout = tgpu.bindGroupLayout({
  scene: { uniform: Scene },
  cells: { storage: d.arrayOf(d.u32) },
  bricks: { storage: d.arrayOf(d.u32) },
  /** Deux mots par case : les animaux qui peuvent la toucher (voir bodies.ts). */
  bodies: { storage: d.arrayOf(d.u32) },
  species: { uniform: d.arrayOf(Look, SPECIES.length) },
  /** Gènes des animaux (voir sim/genes.ts), pour la couleur des groupes. */
  genes: { storage: d.arrayOf(d.u32) }
})

export const bodyLayout = tgpu.bindGroupLayout({
  scene: { uniform: Scene },
  cells: { storage: d.arrayOf(d.u32) },
  bodies: { storage: d.arrayOf(d.atomic(d.u32)), access: 'mutable' }
})

export const brickLayout = tgpu.bindGroupLayout({
  scene: { uniform: Scene },
  cells: { storage: d.arrayOf(d.u32) },
  bodies: { storage: d.arrayOf(d.u32) },
  bricks: { storage: d.arrayOf(d.u32), access: 'mutable' }
})
