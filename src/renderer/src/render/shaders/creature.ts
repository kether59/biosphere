import { d, std } from 'typegpu'
import { LastAction, MAX_AGE, Stage } from '../../sim/cell'
import { traceLayout } from './layout'
import {
  FIRST_ANIMAL,
  Look,
  REACH,
  WATER,
  actionOf,
  ageOf,
  energyOf,
  facingOf,
  growthOf,
  headingOf,
  kindOf,
  mediumOf,
  previousHeadingOf,
  stageOf
} from './species'
import { hash, valueNoise } from './noise'

/** Boîte qui contient tout animal adulte, dans le repère de son corps. */
export const BODY_HALF = d.vec3f(0.34, 0.56, 0.86)

export const Pose = d.struct({
  /** Centre de la case où se tient l'animal, glissé entre départ et arrivée. */
  center: d.vec3f,
  /** Cosinus et sinus du cap. */
  turn: d.vec2f,
  scale: d.f32,
  species: d.u32,
  swims: d.u32,
  /** Avancée du pas, de 0 à 1 (0 à l'arrêt). */
  stride: d.f32,
  /** 1 quand la tête est au plus bas, pendant un repas. */
  feeding: d.f32,
  /** Nombre propre à l'individu, stable au fil de ses déplacements. */
  id: d.f32
})

/** Angle du cap : 0 regarde vers +z, un quart de tour vers +x. */
const headingAngle = (heading: number): number => {
  'use gpu'
  switch (heading) {
    case 0:
      return Math.PI / 2
    case 1:
      return -Math.PI / 2
    case 2:
      return d.f32(0)
    default:
      return Math.PI
  }
}

/** Chemin qui reste à faire jusqu'à la case d'arrivée ; la case de départ se déduit du cap. */
const wayLeft = (cell: number): d.v3f => {
  'use gpu'
  const u = traceLayout.$.scene.progress
  const action = actionOf(cell)
  if (u >= 1 || action === LastAction.Rest || action === LastAction.Eat) {
    return d.vec3f(0)
  }
  const step = d.vec3f(REACH.$[std.min(facingOf(cell), 13)])
  let rise = d.f32(u)
  if (action === LastAction.Fall) {
    rise = u * u
  } else if (mediumOf(cell) !== WATER) {
    // Une marche : il monte avant d'avancer, et avance avant de descendre.
    rise = std.select(std.smoothstep(0.35, 1, u), std.smoothstep(0, 0.65, u), step.y > 0)
  }
  const left = step * (1 - d.vec3f(u, rise, u))
  return left * std.select(d.f32(1), 0.6, action === LastAction.Birth)
}

/** Le rayon passe-t-il assez près de l'animal pour mériter un calcul complet ? */
export const mayHit = (home: d.v3i, cell: number, start: d.v3f, dir: d.v3f): boolean => {
  'use gpu'
  const toCenter = d.vec3f(home) + 0.5 - wayLeft(cell) - start
  const along = std.dot(toCenter, dir)
  const radius = 0.98 * growthOf(cell) + 0.1
  return std.dot(toCenter, toCenter) - along * along < radius * radius
}

/** Où est l'animal de la case `home` à cet instant, et dans quelle posture ? */
export const poseOf = (home: d.v3i, cell: number): d.Infer<typeof Pose> => {
  'use gpu'
  const scene = traceLayout.$.scene
  const u = scene.progress
  const action = actionOf(cell)
  const pose = Pose()
  pose.species = std.min(kindOf(cell) - FIRST_ANIMAL, 3)
  pose.swims = std.select(d.u32(0), d.u32(1), mediumOf(cell) === WATER)
  pose.scale = growthOf(cell) * (0.9 + 0.1 * energyOf(cell))
  pose.center = d.vec3f(home) + 0.5 - wayLeft(cell)

  // L'instant de naissance ne change pas : il identifie l'animal sans rien stocker de plus.
  const age = ageOf(cell)
  const birth = std.select(d.i32(scene.tick) - d.i32(age), d.i32(0), age === MAX_AGE)
  pose.id = hash(d.vec3i(birth, d.i32(kindOf(cell)), 7))

  if (action === LastAction.Birth) {
    pose.scale *= 0.3 + 0.7 * u
  } else if (action === LastAction.Move) {
    pose.stride = std.fract(u)
  } else if (action === LastAction.Eat) {
    pose.feeding = std.sin(Math.PI * u)
  }

  const before = headingAngle(previousHeadingOf(cell))
  // Tourne par le chemin le plus court.
  let delta = headingAngle(headingOf(cell)) - before
  if (delta > Math.PI + 0.01) {
    delta -= Math.PI * 2
  } else if (delta < -Math.PI - 0.01) {
    delta += Math.PI * 2
  }
  const angle = before + delta * std.smoothstep(0, 0.45, u) + (pose.id - 0.5) * 0.3
  pose.turn = d.vec2f(std.cos(angle), std.sin(angle))
  return pose
}

const toBody = (v: d.v3f, turn: d.v2f): d.v3f => {
  'use gpu'
  return d.vec3f(v.x * turn.x - v.z * turn.y, v.y, v.x * turn.y + v.z * turn.x)
}
const fromBody = (v: d.v3f, turn: d.v2f): d.v3f => {
  'use gpu'
  return d.vec3f(v.x * turn.x + v.z * turn.y, v.y, v.z * turn.x - v.x * turn.y)
}

/** Point du monde vers le repère du corps. Les pieds restent au sol quelle que soit la taille. */
const localPoint = (p: d.v3f, pose: d.Infer<typeof Pose>): d.v3f => {
  'use gpu'
  const fromFeet = p - pose.center + d.vec3f(0, 0.5, 0)
  return toBody(fromFeet, pose.turn) / pose.scale - d.vec3f(0, 0.5, 0)
}

const smoothMin = (a: number, b: number, k: number): number => {
  'use gpu'
  const h = std.max(k - std.abs(a - b), 0) / k
  return std.min(a, b) - h * h * k * 0.25
}

/** Boudin de `a` à `b`, dont le rayon passe de `ra` à `rb`. */
const limb = (p: d.v3f, a: d.v3f, b: d.v3f, ra: number, rb: number): number => {
  'use gpu'
  const pa = p - a
  const ba = b - a
  const h = std.saturate(std.dot(pa, ba) / std.dot(ba, ba))
  return std.length(pa - ba * h) - std.mix(ra, rb, h)
}

const ellipsoid = (p: d.v3f, r: d.v3f): number => {
  'use gpu'
  const k0 = std.length(p / r)
  const k1 = std.length(p / (r * r))
  return (k0 * (k0 - 1)) / std.max(k1, 0.0001)
}

/** Point de la tête, qui se baisse pour manger et regarde autour d'elle au repos. */
const headPoint = (p: d.v3f, look: d.Infer<typeof Look>, pose: d.Infer<typeof Pose>): d.v3f => {
  'use gpu'
  const time = traceLayout.$.scene.time
  const glance = std.sin(time * 0.9 + pose.id * 40) * std.sin(time * 0.37 + pose.id * 17) * 0.45
  const drop = pose.feeding * (look.head.x + 0.24)
  const pivot = d.vec3f(0, look.head.x, look.head.y)
  const q = p - pivot + d.vec3f(0, drop, 0)
  const c = std.cos(glance)
  const s = std.sin(glance)
  // Le museau pique vers le sol en mangeant.
  const nod = pose.feeding * 0.6
  const y = q.y * std.cos(nod) + q.z * std.sin(nod)
  const z = q.z * std.cos(nod) - q.y * std.sin(nod)
  return d.vec3f(q.x * c - z * s, y, z * c + q.x * s) + pivot
}

const landBody = (at: d.v3f, look: d.Infer<typeof Look>, pose: d.Infer<typeof Pose>): number => {
  'use gpu'
  const time = traceLayout.$.scene.time
  const cycle = pose.stride * look.gait.y * Math.PI * 2
  const swing = std.sin(cycle) * look.gait.z
  // Bond (lièvre) ou léger balancement (renard, sanglier).
  const hop = std.abs(std.sin(cycle * 0.5)) * look.gait.x
  const p = at - d.vec3f(0, hop, 0)
  const breath = std.sin(time * 2.6 + pose.id * 50) * 0.006

  const hip = d.vec3f(0, look.hip.x, look.hip.y)
  const chest = d.vec3f(0, look.chest.x, look.chest.y)
  let dist = limb(p, hip, chest, look.hip.z + breath, look.chest.z + breath)

  // Tête et cou.
  const h = headPoint(p, look, pose)
  const head = d.vec3f(0, look.head.x, look.head.y)
  const neckEnd = head - d.vec3f(0, pose.feeding * (look.head.x + 0.24), 0)
  dist = smoothMin(dist, limb(p, chest, neckEnd, look.chest.z * 0.75, look.head.z * 0.7), 0.08)
  const skull = limb(h, head, d.vec3f(0, look.muzzle.x, look.muzzle.y), look.head.z, look.muzzle.z)
  dist = smoothMin(dist, skull, 0.05)
  const mirrored = d.vec3f(std.abs(h.x), h.y, h.z)
  dist = smoothMin(
    dist,
    limb(mirrored, look.earBase.xyz, look.earTip.xyz, look.earBase.w, look.earTip.w),
    0.03
  )

  // Pattes : les diagonales avancent ensemble au trot, les paires ensemble au bond.
  const side = std.select(d.f32(-1), d.f32(1), p.x > 0)
  const bounding = look.gait.x > 0.1
  const front = std.select(side, d.f32(1), bounding) * swing
  const leg = d.vec3f(std.abs(p.x), p.y, p.z)
  const ground = -0.5 + look.legs.w * 0.8
  const width = look.legs.x
  const forePaw = d.vec3f(width, ground, look.legs.y + front)
  const hindPaw = d.vec3f(width, ground, look.legs.z - front)
  const fore = limb(leg, d.vec3f(width * 0.8, look.chest.x, look.legs.y), forePaw, look.legs.w * 1.5, look.legs.w)
  const hind = limb(leg, d.vec3f(width * 0.8, look.hip.x, look.legs.z), hindPaw, look.legs.w * 2, look.legs.w)
  dist = smoothMin(dist, std.min(fore, hind), 0.04)

  // Queue.
  const wag = std.sin(time * 3.1 + pose.id * 30 + cycle) * look.gait.w
  const tailBase = hip - d.vec3f(0, look.hip.z * -0.2, look.hip.z * 0.8)
  const tailTip = d.vec3f(wag, look.tail.x, look.tail.y)
  return smoothMin(dist, limb(p, tailBase, tailTip, look.tail.z, look.tail.w), 0.04)
}

/** Ondulation du poisson : nulle à la tête, ample à la queue, plus vive quand il avance. */
const fishPoint = (at: d.v3f, look: d.Infer<typeof Look>, pose: d.Infer<typeof Pose>): d.v3f => {
  'use gpu'
  const time = traceLayout.$.scene.time
  const wave = std.sin(at.z * 5 + time * 5 + pose.stride * Math.PI * 4 + pose.id * 40)
  const reach = std.saturate((look.fish.z * 0.6 - at.z) / (look.fish.z * 1.8))
  const drift = std.sin(time * 1.3 + pose.id * 60) * 0.03
  return at + d.vec3f(wave * reach * reach * 0.13, -drift, 0)
}

const fishBody = (at: d.v3f, look: d.Infer<typeof Look>, pose: d.Infer<typeof Pose>): number => {
  'use gpu'
  const p = fishPoint(at, look, pose)
  const r = look.fish
  let dist = ellipsoid(p, r)
  // Queue pincée puis nageoire caudale fourchue.
  const back = p + d.vec3f(0, 0, r.z + look.fins.y * 0.6)
  const fork = d.vec3f(back.x, std.abs(back.y) - look.fins.x * 0.5, back.z + std.abs(back.y) * 0.5)
  dist = smoothMin(dist, ellipsoid(fork, d.vec3f(0.025, look.fins.x * 0.6, look.fins.y)), 0.05)
  const dorsal = p - d.vec3f(0, r.y * 0.9, -0.05)
  dist = smoothMin(dist, ellipsoid(dorsal, d.vec3f(0.02, look.fins.z, look.fins.w)), 0.03)
  // Pectorales, écartées du corps.
  const flap = std.sin(traceLayout.$.scene.time * 4 + pose.id * 20) * 0.04
  const pectoral = d.vec3f(std.abs(p.x) - r.x - 0.05, p.y + r.y * 0.35 + flap, p.z - r.z * 0.3)
  return smoothMin(dist, ellipsoid(pectoral, d.vec3f(0.1, 0.02, 0.07)), 0.03)
}

const bodyDistance = (p: d.v3f, look: d.Infer<typeof Look>, pose: d.Infer<typeof Pose>): number => {
  'use gpu'
  if (pose.swims === 1) {
    return fishBody(p, look, pose)
  }
  return landBody(p, look, pose)
}

/** Forme simplifiée de loin : un seul ovale, de la taille du corps. */
const FAR_RADII = d.vec3f(0.27, 0.3, 0.52)
const FAR_CENTER = d.vec3f(0, -0.12, 0.04)

/**
 * Distance le long du rayon jusqu'à l'animal, entre 0 et `limit` ; négative s'il est manqué.
 * `start` est proche de l'animal, ce qui garde la précision des calculs en f32.
 */
export const hitCreature = (
  pose: d.Infer<typeof Pose>,
  start: d.v3f,
  dir: d.v3f,
  limit: number,
  detailed: boolean
): number => {
  'use gpu'
  const o = localPoint(start, pose)
  const v = toBody(dir, pose.turn)
  const end = limit / pose.scale

  if (!detailed) {
    const q = (o - FAR_CENTER) / FAR_RADII
    const w = v / FAR_RADII
    const a = std.dot(w, w)
    const b = std.dot(q, w)
    const disc = b * b - a * (std.dot(q, q) - 1)
    if (disc <= 0) {
      return d.f32(-1)
    }
    const near = (-b - std.sqrt(disc)) / a
    return std.select(d.f32(-1), near * pose.scale, near >= 0 && near <= end)
  }

  // Ne parcourt que la traversée de la boîte englobante.
  const inverse = 1 / std.select(v, d.vec3f(1e-5), std.lt(std.abs(v), d.vec3f(1e-5)))
  const t0 = (BODY_HALF * -1 - o) * inverse
  const t1 = (BODY_HALF - o) * inverse
  const low = std.min(t0, t1)
  const high = std.max(t0, t1)
  let t = std.max(low.x, low.y, low.z, 0)
  const last = std.min(high.x, high.y, high.z, end)
  if (t > last) {
    return d.f32(-1)
  }
  const look = Look(traceLayout.$.species[pose.species])
  for (let i = 0; i < 36; i++) {
    if (t > last) {
      return d.f32(-1)
    }
    const dist = bodyDistance(o + v * t, look, pose)
    if (dist < 0.004) {
      return t * pose.scale
    }
    t += dist * 0.85
  }
  return d.f32(-1)
}

export const Skin = d.struct({ albedo: d.vec3f, normal: d.vec3f, ao: d.f32, gloss: d.f32 })

/** Robe et relief de l'animal au point `p`. */
export const creatureSkin = (cell: number, home: d.v3i, p: d.v3f, detailed: boolean): d.Infer<typeof Skin> => {
  'use gpu'
  const pose = poseOf(home, cell)
  const look = Look(traceLayout.$.species[pose.species])
  const at = localPoint(p, pose)

  // Chaque individu a sa nuance ; les affamés sont ternes, les anciens grisonnent.
  let coat = look.coat * (0.8 + 0.4 * pose.id) * (0.7 + 0.3 * energyOf(cell))
  let accent = d.vec3f(look.accent)
  if (traceLayout.$.scene.xray === 1 && mediumOf(cell) === 0) {
    // Un pelage clair, pour repérer les fouisseurs à travers la terre.
    coat = d.vec3f(0.62, 0.3, 0.8)
  }
  if (traceLayout.$.scene.tribes === 1) {
    // Une teinte vive par groupe ; le nombre d'or écarte les teintes de numéros voisins.
    const dims = traceLayout.$.scene.dims
    const genes = traceLayout.$.genes[home.x + (home.y + home.z * dims.y) * dims.x]
    const hue = std.fract(d.f32((genes >>> 16) & 255) * 0.618034)
    const wheel = std.abs(std.fract(d.vec3f(hue) + d.vec3f(0, 2 / 3, 1 / 3)) * 6 - 3)
    coat = std.saturate(wheel - 1) * 0.5 + 0.03
    accent = coat * 0.5
  }
  if (stageOf(cell) === Stage.Old) {
    coat = std.mix(coat, d.vec3f(std.dot(coat, d.vec3f(0.3, 0.5, 0.2)) * 0.8 + 0.07), 0.55)
    accent = std.mix(accent, d.vec3f(0.18), 0.4)
  }

  if (!detailed) {
    const normal = std.normalize((at - FAR_CENTER) / (FAR_RADII * FAR_RADII))
    // Couleur un peu ravivée : à quelques pixels, l'animal doit rester repérable.
    const albedo = std.mix(look.belly, coat * 1.7, std.smoothstep(-0.7, -0.1, normal.y))
    return Skin({ albedo, normal: fromBody(normal, pose.turn), ao: 1, gloss: 0.2 })
  }

  // Normale : pente de la distance, sur quatre points en tétraèdre.
  const e = 0.004
  const k0 = d.vec3f(1, -1, -1)
  const k1 = d.vec3f(-1, -1, 1)
  const k2 = d.vec3f(-1, 1, -1)
  const k3 = d.vec3f(1, 1, 1)
  const slope =
    k0 * bodyDistance(at + k0 * e, look, pose) +
    k1 * bodyDistance(at + k1 * e, look, pose) +
    k2 * bodyDistance(at + k2 * e, look, pose) +
    k3 * bodyDistance(at + k3 * e, look, pose)
  let normal = std.normalize(slope + d.vec3f(0, 1e-6, 0))
  let albedo = std.mix(look.belly, coat, std.smoothstep(-0.65, 0.05, normal.y))
  let gloss = d.f32(0.06)
  const ao = 0.55 + 0.45 * std.smoothstep(-0.5, 0.05, at.y)

  if (pose.swims === 1) {
    const q = fishPoint(at, look, pose)
    const bands = std.smoothstep(0.1, 0.7, std.sin(q.z * 24 + std.sin(q.y * 9)))
    albedo *= 1 - bands * std.max(look.stripes, 0.25)
    // Écailles fines, nageoires sombres ou claires selon l'espèce.
    const scales = std.sin(q.z * 70) * std.sin(q.y * 70 + q.z * 35)
    albedo *= 1 + scales * 0.12
    const outside = std.length(q / look.fish)
    albedo = std.mix(albedo, accent, std.smoothstep(1.04, 1.25, outside) * 0.75)
    gloss = 0.55
    const eye = d.vec3f(std.abs(q.x) - look.fish.x * 0.72, q.y - look.fish.y * 0.2, q.z - look.fish.z * 0.66)
    const toEye = std.length(eye)
    albedo = std.mix(d.vec3f(0.75, 0.7, 0.5), albedo, std.smoothstep(0.05, 0.06, toEye))
    albedo = std.mix(d.vec3f(0.006), albedo, std.smoothstep(0.03, 0.036, toEye))
    return Skin({ albedo, normal: fromBody(normal, pose.turn), ao: 0.95, gloss })
  }

  // Pelage : mèches fines qui accrochent la lumière, rayures sur le dos.
  const fur = valueNoise(d.vec3f(at.x * 60, at.y * 60, at.z * 22) + pose.id * 50) - 0.5
  albedo *= 1 + fur * 0.5
  normal = std.normalize(normal + d.vec3f(fur, fur * 0.5, -fur) * 0.25)
  const back = std.smoothstep(-0.05, 0.08, at.y) * std.smoothstep(0.3, 0.1, at.z)
  albedo *= 1 - look.stripes * back * std.smoothstep(0.2, 0.8, std.sin(at.z * 32))

  const cycle = pose.stride * look.gait.y * Math.PI * 2
  const lifted = at - d.vec3f(0, std.abs(std.sin(cycle * 0.5)) * look.gait.x, 0)
  const h = headPoint(lifted, look, pose)
  const mirrored = d.vec3f(std.abs(h.x), h.y, h.z)
  // Pattes et bout de queue.
  albedo = std.mix(accent, albedo, std.smoothstep(-0.4, -0.31, lifted.y))
  const tailEnd = std.smoothstep(look.tail.y + 0.2, look.tail.y + 0.12, lifted.z)
  albedo = std.mix(albedo, look.belly, tailEnd)
  // Pointe des oreilles.
  const toEar = std.length(mirrored - look.earTip.xyz)
  albedo = std.mix(accent, albedo, std.smoothstep(0.06, 0.14, toEar))
  // Truffe et yeux.
  const nose = std.length(h - d.vec3f(0, look.muzzle.x + look.muzzle.z * 0.4, look.muzzle.y + look.muzzle.z * 0.9))
  albedo = std.mix(d.vec3f(0.012), albedo, std.smoothstep(0.03, 0.045, nose))
  const eyeAt = d.vec3f(look.head.z * 0.72, look.head.x + look.head.z * 0.35, look.head.y + look.head.z * 0.6)
  const eye = std.length(mirrored - eyeAt)
  if (eye < 0.04) {
    albedo = d.vec3f(0.008, 0.006, 0.005)
    gloss = 0.9
  }
  return Skin({ albedo, normal: fromBody(normal, pose.turn), ao, gloss })
}
