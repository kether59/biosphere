import { d, std, tgpu } from 'typegpu'
import { LastAction } from '../../sim/cell'
import { bodyLayout } from './layout'
import {
  FIRST_ANIMAL,
  REACH,
  WATER,
  actionOf,
  facingOf,
  growthOf,
  headingOf,
  kindOf,
  mediumOf,
  previousHeadingOf
} from './species'

// Un animal en mouvement dépasse de sa case. Chaque case garde donc la liste des animaux qui
// peuvent la toucher pendant ce tick : 63 positions voisines possibles, un bit chacune.

/** Positions voisines à plat : un carré de 5×5 sans ses coins. */
const RING: [number, number][] = []
for (let z = -2; z <= 2; z++) {
  for (let x = -2; x <= 2; x++) {
    if (Math.abs(x) + Math.abs(z) < 4) RING.push([x, z])
  }
}
export const AROUND = RING.length * 3

/** Décalage de la case vers l'animal, pour chaque bit. */
export const OFFSETS = tgpu.const(
  d.arrayOf(d.vec3i),
  [-1, 0, 1].flatMap((y) => RING.map(([x, z]) => d.vec3i(x, y, z)))
)

/** Demi-longueur d'un adulte, et demi-largeur en comptant son léger biais (voir poseOf). */
const HALF_LENGTH = 0.87
const HALF_WIDTH = 0.49

export const listBodies = tgpu.computeFn({
  workgroupSize: [4, 4, 4],
  in: { gid: d.builtin.globalInvocationId }
})(({ gid }) => {
  'use gpu'
  const dims = bodyLayout.$.scene.dims
  const home = d.vec3i(gid)
  if (std.any(std.ge(home, dims))) {
    return
  }
  const cell = bodyLayout.$.cells[home.x + (home.y + home.z * dims.y) * dims.x]
  if (kindOf(cell) < FIRST_ANIMAL) {
    return
  }

  // Boîte balayée pendant le tick, de la case de départ à celle d'arrivée.
  let away = d.vec3f(0)
  const action = actionOf(cell)
  if (action === LastAction.Move || action === LastAction.Birth || action === LastAction.Fall) {
    away = d.vec3f(REACH.$[std.min(facingOf(cell), 13)]) * -1
  }
  // Le corps est long et étroit : on ne compte sa longueur que sur les axes qu'il occupe.
  const size = growthOf(cell)
  const heading = headingOf(cell)
  // Pendant un virage, même un demi-tour, il balaie les deux axes.
  const turns = heading !== previousHeadingOf(cell)
  const alongX = turns || heading < 2
  const alongZ = turns || heading >= 2
  const spanX = std.select(HALF_WIDTH, HALF_LENGTH, alongX) * size
  const spanZ = std.select(HALF_WIDTH, HALF_LENGTH, alongZ) * size
  // Un bond sur terre dépasse au-dessus de la case.
  const leaps = action === LastAction.Move && mediumOf(cell) !== WATER
  const top = std.select(0.49, 0.72, leaps)
  const low = std.min(away, d.vec3f(0)) - d.vec3f(spanX, 0.49, spanZ)
  const high = std.max(away, d.vec3f(0)) + d.vec3f(spanX, top, spanZ)

  for (let i = 0; i < AROUND; i++) {
    const offset = OFFSETS.$[i]
    const target = home - offset
    const at = d.vec3f(target - home)
    const touches = std.all(std.lt(low, at + 0.5)) && std.all(std.gt(high, at - 0.5))
    if (touches && std.all(std.ge(target, d.vec3i(0))) && std.all(std.lt(target, dims))) {
      const index = (target.x + (target.y + target.z * dims.y) * dims.x) * 2 + (i >> 5)
      std.atomicOr(bodyLayout.$.bodies[index], d.u32(1) << d.u32(i & 31))
    }
  }
})
