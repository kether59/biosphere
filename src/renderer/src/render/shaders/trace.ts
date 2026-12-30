import { d, std, tgpu } from 'typegpu'
import { traceLayout } from './layout'
import { NOTHING, march } from './march'
import { background, shade, throughEarth, throughWater } from './shading'

/** Un rayon par pixel, couleur linéaire HDR (la conversion écran se fait dans post.ts). */
export const traceFragment = tgpu.fragmentFn({
  in: { position: d.builtin.position },
  out: d.vec4f
})(({ position }) => {
  'use gpu'
  const scene = traceLayout.$.scene
  const uv = (position.xy + scene.jitter) / scene.resolution
  const screen = d.vec2f(uv.x * 2 - 1, 1 - uv.y * 2) * scene.fov
  const ray = std.normalize(scene.forward + scene.right * screen.x + scene.up * screen.y)
  // Évite les divisions par zéro du parcours quand le rayon est parallèle à un axe.
  const dir = std.select(ray, d.vec3f(1e-5), std.lt(std.abs(ray), d.vec3f(1e-5)))
  const origin = d.vec3f(scene.eye)

  const hit = march(origin, dir, d.f32(0))
  let color = d.vec3f(0)
  if (hit.what === NOTHING) {
    color = background(origin, dir)
  } else {
    color = shade(hit, origin, dir, true)
  }
  color = throughEarth(hit, color)
  color = throughWater(hit, origin, dir, color)
  // Borne les pixels extrêmes pour que l'accumulation reste stable.
  return d.vec4f(std.clamp(color, d.vec3f(0), d.vec3f(20)), 1)
})
