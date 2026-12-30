import { d, std, tgpu } from 'typegpu'
import { BRICK, HAS_AIR, HAS_BODY, HAS_EARTH, HAS_WATER, brickLayout } from './layout'

/** Résume chaque bloc de 4³ cellules en un masque : quels types et quels milieux y trouve-t-on ? */
export const buildBricks = tgpu.computeFn({
  workgroupSize: [4, 4, 4],
  in: { gid: d.builtin.globalInvocationId }
})(({ gid }) => {
  'use gpu'
  const dims = brickLayout.$.scene.dims
  const brickDims = brickLayout.$.scene.brickDims
  const id = d.vec3i(gid)
  if (std.any(std.ge(id, brickDims))) {
    return
  }

  const start = id * BRICK
  const end = std.min(start + BRICK, dims)
  let content = d.u32(0)
  for (let z = start.z; z < end.z; z++) {
    for (let y = start.y; y < end.y; y++) {
      for (let x = start.x; x < end.x; x++) {
        const index = x + (y + z * dims.y) * dims.x
        const cell = brickLayout.$.cells[index]
        if ((brickLayout.$.bodies[index * 2] | brickLayout.$.bodies[index * 2 + 1]) !== 0) {
          content = content | HAS_BODY
        }
        const kind = cell & 7
        const medium = (cell >>> 8) & 3
        if (kind !== 0) {
          content = content | (d.u32(1) << kind)
        }
        if (medium === 0) {
          content = content | HAS_EARTH
        } else if (medium === 1) {
          content = content | HAS_WATER
        } else {
          content = content | HAS_AIR
        }
      }
    }
  }
  brickLayout.$.bricks[id.x + (id.y + id.z * brickDims.y) * brickDims.x] = content
})
