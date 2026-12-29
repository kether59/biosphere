import { d, std } from 'typegpu'
import { traceLayout } from './layout'
import { NUTRIENT, PLANT, WATER, ageOf, energyOf, kindOf, mediumOf } from './species'
import { hash } from './noise'

/** Partie touchée, pour choisir la matière. */
export const Part = { Blob: 0, Stem: 1, Leaf: 2, Petal: 3, Creature: 4, FarCreature: 5 } as const

export const PartHit = d.struct({
  /** Distance le long du rayon ; négative : rien. */
  t: d.f32,
  normal: d.vec3f,
  part: d.u32,
  /** Position sur la feuille : le long (0 à 1) et en travers (-1 à 1). */
  uv: d.vec2f
})

const LEAVES = 7
/** Angle d'or : d'une feuille à la suivante, elles ne se superposent jamais. */
const TURN = d.vec2f(Math.cos(2.39996), Math.sin(2.39996))

/** Vent : de lentes rafales qui traversent le terrain ; sous l'eau, une houle plus ample. */
const swayAt = (p: d.v3f, underwater: boolean): d.v2f => {
  'use gpu'
  const time = traceLayout.$.scene.time
  if (underwater) {
    return d.vec2f(std.sin(time * 1.1 + p.x * 0.35 + p.y * 0.9), std.cos(time * 0.9 + p.z * 0.4 + p.y * 0.8)) * 0.3
  }
  const wave = std.sin(p.x * 0.11 + p.z * 0.05 - time * 1.1)
  const gust = 0.5 + 0.5 * wave * std.sin(p.z * 0.07 - p.x * 0.03 - time * 0.45)
  const flutter = std.sin(time * 4.3 + p.x * 2.1 + p.z * 1.7) * 0.05
  return d.vec2f(1, 0.45) * ((gust - 0.35) * 0.45) + d.vec2f(flutter, -flutter)
}

/** Pousse : une jeune plante se déploie sur ses premiers ticks, puis suit son énergie. */
export const plantSize = (cell: number): number => {
  'use gpu'
  const scene = traceLayout.$.scene
  const young = std.smoothstep(-3, 14, d.f32(ageOf(cell)) + scene.progress)
  return young * (0.7 + 0.3 * energyOf(cell))
}

const isPlantAt = (p: d.v3i): boolean => {
  'use gpu'
  const dims = traceLayout.$.scene.dims
  if (std.any(std.lt(p, d.vec3i(0))) || std.any(std.ge(p, dims))) {
    return false
  }
  const cell = traceLayout.$.cells[p.x + (p.y + p.z * dims.y) * dims.x]
  return kindOf(cell) === PLANT && mediumOf(cell) !== 0
}

/** Boule simple : ce qu'on voit de loin. */
const hitBall = (start: d.v3f, dir: d.v3f, center: d.v3f, radius: number, limit: number): d.Infer<typeof PartHit> => {
  'use gpu'
  const found = PartHit()
  found.t = -1
  const oc = start - center
  const half = std.dot(oc, dir)
  const disc = half * half - std.dot(oc, oc) + radius * radius
  if (disc > 0) {
    const root = std.sqrt(disc)
    const enter = std.max(-half - root, 0)
    if (root - half > 0 && enter <= limit) {
      found.t = enter
      found.normal = std.normalize(start + dir * enter - center)
    }
  }
  return found
}

/**
 * Une plante, case par case : tige, feuilles (de fines plaques orientées, sans parcours itératif)
 * et parfois une fleur au sommet. Trois ports : touffe d'herbe, plante feuillue, algue.
 */
const hitLeaves = (voxel: d.v3i, cell: number, start: d.v3f, dir: d.v3f, limit: number): d.Infer<typeof PartHit> => {
  'use gpu'
  const found = PartHit()
  found.t = -1
  let best = d.f32(limit)

  const underwater = mediumOf(cell) === WATER
  const size = plantSize(cell)
  const seed = hash(voxel)
  const column = hash(d.vec3i(voxel.x, 91, voxel.z))
  const topped = isPlantAt(voxel + d.vec3i(0, 1, 0))
  const rooted = !isPlantAt(voxel - d.vec3i(0, 1, 0))
  const lone = rooted && !topped
  const grassy = lone && column < 0.6
  const middle = d.vec3f(voxel) + 0.5
  // La tige garde le même axe sur toute la colonne.
  const axis = d.vec3f(middle.x + (column - 0.5) * 0.25, middle.y, middle.z + (std.fract(column * 7.3) - 0.5) * 0.25)
  const sway = swayAt(middle, underwater)

  if (!grassy) {
    // Tige : cylindre vertical.
    const radius = std.select(0.045, 0.025, underwater) * (0.6 + 0.4 * size)
    const o = start.xz - axis.xz
    const a = std.max(std.dot(dir.xz, dir.xz), 1e-6)
    const b = std.dot(o, dir.xz)
    const disc = b * b - a * (std.dot(o, o) - radius * radius)
    if (disc > 0) {
      const t = (-b - std.sqrt(disc)) / a
      const y = start.y + dir.y * t - middle.y
      const top = std.select(-0.5 + 0.75 * size, 0.5, topped)
      if (t >= 0 && t < best && y >= -0.5 && y <= top) {
        best = t
        found.t = t
        const side = (o + dir.xz * t) / radius
        found.normal = d.vec3f(side.x, 0, side.y)
        found.part = Part.Stem
      }
    }
  }

  let round = d.vec2f(std.cos(seed * 6.283), std.sin(seed * 6.283))
  for (let i = 0; i < LEAVES; i++) {
    const rank = (d.f32(i) + 0.5) / LEAVES
    const vary = std.fract(seed * 13.7 + d.f32(i) * 0.618)
    const out = d.vec3f(round.x, 0, round.y)
    round = d.vec2f(round.x * TURN.x - round.y * TURN.y, round.x * TURN.y + round.y * TURN.x)
    const across = d.vec3f(-out.z, 0, out.x)
    let base = axis + d.vec3f(0, -0.5 + rank * std.select(0.72 * size, 0.98, topped), 0)
    let along = d.vec3f(out)
    let reach = d.f32(0.5)
    let width = d.f32(0.17)
    if (underwater) {
      along = out * 0.45 + d.vec3f(sway.x, 1, sway.y)
      reach = 0.75
      width = 0.075
    } else if (grassy) {
      base = middle + out * (0.05 + 0.24 * vary) - d.vec3f(0, 0.5, 0)
      along = out * (0.2 + 0.45 * rank) + d.vec3f(sway.x, 1, sway.y)
      reach = 0.6 + 0.35 * vary
      width = 0.045
    } else {
      along = out + d.vec3f(sway.x, 0.75 - 0.9 * vary + rank * 0.4, sway.y)
    }
    along = std.normalize(along)
    reach *= 0.35 + 0.65 * size
    width *= 0.5 + 0.5 * size
    const flat = std.normalize(std.cross(across, along))

    const t = std.dot(base - start, flat) / (std.dot(dir, flat) + 1e-7)
    if (t >= 0 && t < best) {
      const q = start + dir * t - base
      const x = std.dot(q, along) / reach
      const y = std.dot(q, across) / width
      if (x > 0 && x < 1) {
        const blade = std.pow(1 - x, 0.6)
        const almond = std.sin(Math.PI * std.pow(x, 0.75))
        if (std.abs(y) < std.select(almond, blade, grassy || underwater)) {
          best = t
          found.t = t
          // Feuille bombée de part et d'autre de la nervure, et retombante vers la pointe.
          let normal = flat + across * (y * 0.45) + along * ((x - 0.4) * 0.6)
          if (std.dot(normal, dir) > 0) {
            normal = normal * -1
          }
          found.normal = std.normalize(normal)
          found.part = Part.Leaf
          found.uv = d.vec2f(x, y)
        }
      }
    }
  }

  // Fleur au sommet de certaines plantes bien nourries.
  if (!topped && !underwater && std.fract(seed * 91.7) > 0.8 && size > 0.75) {
    const heart = std.select(axis, middle, grassy) + d.vec3f(sway.x * 0.3, 0.32, sway.y * 0.3)
    const up = std.normalize(d.vec3f(seed - 0.5, 1.1, std.fract(seed * 5.1) - 0.5))
    const t = std.dot(heart - start, up) / (std.dot(dir, up) + 1e-7)
    if (t >= 0 && t < best) {
      const q = start + dir * t - heart
      const r = std.length(q) / 0.17
      const petals = 0.68 + 0.32 * std.cos(std.atan2(q.z, q.x) * 5)
      if (r < petals) {
        found.t = t
        found.normal = up * std.select(d.f32(1), d.f32(-1), std.dot(up, dir) > 0)
        found.part = Part.Petal
        found.uv = d.vec2f(r, std.fract(column * 23.1))
      }
    }
  }
  return found
}

/** Débris nourrissants : quelques miettes posées au sol. */
const hitCrumbs = (voxel: d.v3i, start: d.v3f, dir: d.v3f, limit: number): d.Infer<typeof PartHit> => {
  'use gpu'
  const found = PartHit()
  found.t = -1
  let best = d.f32(limit)
  const seed = hash(voxel)
  for (let i = 0; i < 4; i++) {
    const angle = seed * 6.283 + d.f32(i) * 2.39996
    const radius = 0.08 + 0.08 * std.fract(seed * 17.3 + d.f32(i) * 0.618)
    const spread = 0.1 + 0.06 * d.f32(i)
    const center = d.vec3f(voxel) + d.vec3f(0.5 + std.cos(angle) * spread, radius * 0.7, 0.5 + std.sin(angle) * spread)
    const ball = hitBall(start, dir, center, radius, best)
    if (ball.t >= 0) {
      best = ball.t
      found.t = ball.t
      found.normal = d.vec3f(ball.normal)
    }
  }
  return found
}

/** Ce qui pousse ou repose dans sa propre case : plantes et débris. */
export const hitRooted = (
  voxel: d.v3i,
  cell: number,
  start: d.v3f,
  dir: d.v3f,
  limit: number,
  detailed: boolean
): d.Infer<typeof PartHit> => {
  'use gpu'
  const middle = d.vec3f(voxel) + 0.5
  if (kindOf(cell) === NUTRIENT) {
    if (detailed) {
      return hitCrumbs(voxel, start, dir, limit)
    }
    return hitBall(start, dir, middle - d.vec3f(0, 0.3, 0), 0.24, limit)
  }
  if (detailed) {
    return hitLeaves(voxel, cell, start, dir, limit)
  }
  const size = plantSize(cell)
  return hitBall(start, dir, middle - d.vec3f(0, 0.5 - 0.5 * size, 0), 0.6 * size, limit)
}
