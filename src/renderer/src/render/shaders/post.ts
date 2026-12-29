import { d, std, tgpu } from 'typegpu'

export const postLayout = tgpu.bindGroupLayout({
  hdr: { texture: d.texture2d(d.f32) },
  linear: { sampler: 'filtering' },
  /** 1 pendant le mouvement ; 0 quand l'accumulation a déjà lissé l'image. */
  smoothing: { uniform: d.f32 }
})

/** HDR linéaire vers sRGB, avec la courbe filmique ACES (approximation de K. Narkowicz). */
const display = (uv: d.v2f): d.v3f => {
  'use gpu'
  const hdr = std.textureSampleLevel(postLayout.$.hdr, postLayout.$.linear, uv, 0).rgb * 0.8
  const mapped = (hdr * (hdr * 2.51 + 0.03)) / (hdr * (hdr * 2.43 + 0.59) + 0.14)
  return std.pow(std.saturate(mapped), d.vec3f(1 / 2.2))
}

const luma = (color: d.v3f): number => {
  'use gpu'
  return std.dot(color, d.vec3f(0.299, 0.587, 0.114))
}

export const postFragment = tgpu.fragmentFn({
  in: { uv: d.vec2f, position: d.builtin.position },
  out: d.vec4f
})(({ uv, position }) => {
  'use gpu'
  const texel = 1 / d.vec2f(std.textureDimensions(postLayout.$.hdr))
  const center = display(uv)
  let color = d.vec3f(center)

  // FXAA : lisse le long des contours détectés par contraste.
  if (postLayout.$.smoothing > 0.5) {
    const nw = luma(display(uv + d.vec2f(-1, -1) * texel))
    const ne = luma(display(uv + d.vec2f(1, -1) * texel))
    const sw = luma(display(uv + d.vec2f(-1, 1) * texel))
    const se = luma(display(uv + d.vec2f(1, 1) * texel))
    const m = luma(center)
    const low = std.min(m, nw, ne, sw, se)
    const high = std.max(m, nw, ne, sw, se)
    if (high - low > std.max(0.03, high * 0.08)) {
      const along = d.vec2f(sw + se - nw - ne, nw + sw - ne - se)
      const reduce = std.max((nw + ne + sw + se) * 0.03125, 0.0078125)
      const shortest = std.min(std.abs(along.x), std.abs(along.y)) + reduce
      const offset = std.clamp(along / shortest, d.vec2f(-6), d.vec2f(6)) * texel
      const narrow = (display(uv - offset / 6) + display(uv + offset / 6)) * 0.5
      const wide = narrow * 0.5 + (display(uv - offset / 2) + display(uv + offset / 2)) * 0.25
      const lumaWide = luma(wide)
      if (lumaWide < low || lumaWide > high) {
        color = d.vec3f(narrow)
      } else {
        color = d.vec3f(wide)
      }
    }
  }

  // Vignettage discret, puis un grain d'un demi-niveau contre les bandes dans le ciel.
  const edge = uv - 0.5
  color *= 1 - std.dot(edge, edge) * 0.28
  const dither = std.fract(std.sin(std.dot(position.xy, d.vec2f(12.9898, 78.233))) * 43758.5453)
  return d.vec4f(color + (dither - 0.5) / 255, 1)
})
