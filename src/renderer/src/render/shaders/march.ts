import { d, std } from 'typegpu'
import { OFFSETS } from './bodies'
import { hitCreature, mayHit, poseOf } from './creature'
import { BRICK, BRICK_SHIFT, HAS_AIR, HAS_BODY, HAS_EARTH, HAS_WATER, traceLayout } from './layout'
import { hash } from './noise'
import { Part, hitRooted } from './plant'
import { FIRST_ANIMAL, energyOf, kindOf, mediumOf } from './species'

export const NOTHING = 0
export const SOIL = 1
export const ORGANISM = 2

const MAX_STEPS = 700

export const Hit = d.struct({
  /** NOTHING, SOIL ou ORGANISM. */
  what: d.u32,
  t: d.f32,
  cell: d.u32,
  voxel: d.vec3i,
  /** Normale pour l'éclairage (celle d'un animal est calculée avec sa robe). */
  normal: d.vec3f,
  /** Face de la case traversée, pour repartir du bon côté (ombres). */
  face: d.vec3f,
  /** Première entrée dans l'eau (négatif : aucune) et face correspondante. */
  waterT: d.f32,
  waterFace: d.vec3f,
  /** Longueur totale parcourue dans l'eau. */
  waterLength: d.f32,
  /** Partie d'organisme touchée (voir Part) et position sur la feuille. */
  part: d.u32,
  uv: d.vec2f,
  /** Longueurs parcourues dans la terre translucide et dans les galeries. */
  earthLength: d.f32,
  tunnelLength: d.f32
})

export const isShown = (kind: number): boolean => {
  'use gpu'
  return kind !== 0 && (traceLayout.$.scene.mask & (d.u32(1) << kind)) !== 0
}

export const cellAt = (p: d.v3i): number => {
  'use gpu'
  const dims = traceLayout.$.scene.dims
  return traceLayout.$.cells[p.x + (p.y + p.z * dims.y) * dims.x]
}

export const insideBounds = (p: d.v3i): boolean => {
  'use gpu'
  return (
    std.all(std.ge(p, d.vec3i(0))) && std.all(std.lt(p, d.vec3i(traceLayout.$.scene.cut)))
  )
}

/**
 * Terre évidée : une galerie, ou la case où se tient un fouisseur. Juste sous la surface, une
 * galerie garde son toit ; seul l'animal y ouvre un trou en passant.
 */
export const isHollow = (p: d.v3i, cell: number): boolean => {
  'use gpu'
  const kind = kindOf(cell)
  if (mediumOf(cell) !== 0 || (kind !== 0 && kind < FIRST_ANIMAL)) {
    return false
  }
  if (kind !== 0) {
    return true
  }
  const above = p + d.vec3i(0, 1, 0)
  return energyOf(cell) > 0 && above.y < traceLayout.$.scene.dims.y && mediumOf(cellAt(above)) === 0
}

/** Distance (en pixels par case) sous laquelle on dessine les détails d'un organisme. */
const DETAIL_PIXELS = 9

/** À cette distance de l'œil, une case couvre-t-elle assez de pixels pour ses détails ? */
const isDetailed = (distance: number, voxel: d.v3i): boolean => {
  'use gpu'
  const scene = traceLayout.$.scene
  const pixel = (2 * scene.fov.y) / scene.resolution.y
  // Le seuil varie d'une case à l'autre : le passage se fond au lieu de former une ligne.
  return distance * pixel * DETAIL_PIXELS < 0.8 + 0.4 * hash(voxel)
}

/**
 * Parcours exact de la grille (DDA) à deux niveaux : une brique uniforme d'air ou d'eau est
 * franchie d'un coup, sinon on avance case par case. Sert à la vue, aux ombres et aux reflets.
 * `travelled` : distance déjà parcourue depuis l'œil, pour choisir le niveau de détail.
 */
export const march = (origin: d.v3f, dir: d.v3f, travelled: number): d.Infer<typeof Hit> => {
  'use gpu'
  const scene = traceLayout.$.scene
  const hit = Hit()
  hit.waterT = -1

  const inverse = 1 / dir
  const bound = d.vec3i(scene.cut)
  const t0 = (d.vec3f(0) - origin) * inverse
  const t1 = (d.vec3f(bound) - origin) * inverse
  const near = std.min(t0, t1)
  const far = std.max(t0, t1)
  const tIn = std.max(near.x, near.y, near.z, 0)
  const tOut = std.min(far.x, far.y, far.z)
  if (tIn >= tOut) {
    return hit
  }

  const direction = std.sign(dir)
  const forward = std.step(d.vec3f(0), dir)
  // Face d'entrée : l'axe qui a donné tIn (aucune si le rayon part de l'intérieur).
  let face = direction * std.step(d.vec3f(tIn), near) * -1
  let t = d.f32(tIn)
  let voxel = std.clamp(d.vec3i(std.floor(origin + dir * (tIn + 0.0005))), d.vec3i(0), bound - 1)
  const visible = scene.mask | HAS_EARTH | HAS_BODY
  const mixed = d.u32(HAS_WATER | HAS_AIR)

  for (let i = 0; i < MAX_STEPS; i++) {
    const b = d.vec3i(voxel.x >> BRICK_SHIFT, voxel.y >> BRICK_SHIFT, voxel.z >> BRICK_SHIFT)
    const brick = traceLayout.$.bricks[b.x + (b.y + b.z * scene.brickDims.y) * scene.brickDims.x]
    const media = brick & mixed
    const skip = (brick & visible) === 0 && media !== mixed

    let size = d.i32(1)
    let corner = d.vec3i(voxel)
    let water = media === HAS_WATER
    let cell = d.u32(0)
    if (skip) {
      size = BRICK
      corner = b * BRICK
    } else {
      cell = cellAt(voxel)
      water = mediumOf(cell) === 1
    }

    const exits = (d.vec3f(corner) + forward * d.f32(size) - origin) * inverse
    const tExit = std.max(std.min(exits.x, exits.y, exits.z), t)

    if (water && hit.waterT < 0) {
      hit.waterT = t
      hit.waterFace = d.vec3f(face)
    }

    if (!skip) {
      const earth = mediumOf(cell) === 0
      const hollow = earth && isHollow(voxel, cell)
      // En vue souterraine, seules les cases occupées (racines, débris) arrêtent le regard.
      const glassy = earth && scene.xray === 1 && kindOf(cell) === 0
      if (earth && !hollow && !glassy) {
        // Le sol est plein ; racines et débris enfouis sont dessinés sur sa face.
        hit.what = SOIL
        hit.t = t
        hit.cell = cell
        hit.voxel = d.vec3i(voxel)
        hit.normal = d.vec3f(face)
        hit.face = d.vec3f(face)
        return hit
      }

      // On part du point d'entrée dans la case pour garder la précision en f32.
      const start = origin + dir * t
      let best = tExit - t
      const kind = kindOf(cell)
      if (!earth && kind < FIRST_ANIMAL && isShown(kind)) {
        const rooted = hitRooted(voxel, cell, start, dir, best, isDetailed(travelled + t, voxel))
        if (rooted.t >= 0) {
          best = rooted.t
          hit.what = ORGANISM
          hit.cell = cell
          hit.voxel = d.vec3i(voxel)
          hit.normal = d.vec3f(rooted.normal)
          hit.part = rooted.part
          hit.uv = d.vec2f(rooted.uv)
        }
      }

      if ((brick & HAS_BODY) !== 0) {
        // Animaux de cette case et des voisines : on garde le plus proche.
        const index = (voxel.x + (voxel.y + voxel.z * scene.dims.y) * scene.dims.x) * 2
        for (let word = 0; word < 2; word++) {
          let list = traceLayout.$.bodies[index + word]
          while (list !== 0) {
            const bit = std.countTrailingZeros(list)
            list = list & (list - 1)
            const home = voxel + OFFSETS.$[d.u32(word) * 32 + bit]
            const body = cellAt(home)
            if (isShown(kindOf(body)) && mayHit(home, body, start, dir)) {
              const detailed = isDetailed(travelled + t, home)
              const reached = hitCreature(poseOf(home, body), start, dir, best, detailed)
              if (reached >= 0) {
                best = reached
                hit.what = ORGANISM
                hit.cell = body
                hit.voxel = d.vec3i(home)
                hit.part = std.select(d.u32(Part.FarCreature), d.u32(Part.Creature), detailed)
              }
            }
          }
        }
      }

      if (hit.what === ORGANISM) {
        hit.t = t + best
        if (water) {
          hit.waterLength += best
        }
        return hit
      }
      if (hollow) {
        hit.tunnelLength += tExit - t
      } else if (glassy) {
        hit.earthLength += tExit - t
      }
    }

    if (water) {
      hit.waterLength += tExit - t
    }

    // Passage à la case voisine sur l'axe franchi ; les autres axes restent dans le bloc.
    const last = corner + (size - 1)
    let next = std.clamp(d.vec3i(std.floor(origin + dir * tExit)), corner, last)
    if (exits.x <= exits.y && exits.x <= exits.z) {
      next.x = dir.x > 0 ? last.x + 1 : corner.x - 1
      face = d.vec3f(-direction.x, 0, 0)
    } else if (exits.y <= exits.z) {
      next.y = dir.y > 0 ? last.y + 1 : corner.y - 1
      face = d.vec3f(0, -direction.y, 0)
    } else {
      next.z = dir.z > 0 ? last.z + 1 : corner.z - 1
      face = d.vec3f(0, 0, -direction.z)
    }
    t = tExit
    voxel = d.vec3i(next)
    if (!insideBounds(voxel)) {
      break
    }
  }
  return hit
}
