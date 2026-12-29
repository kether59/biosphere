import { d, std } from 'typegpu'

/** Valeur pseudo-aléatoire stable dans [0, 1[ pour une case. */
export const hash = (p: d.v3i): number => {
  'use gpu'
  let n = d.u32(p.x) * 374761393 + d.u32(p.y) * 668265263 + d.u32(p.z) * d.u32(2246822519)
  n = (n ^ (n >>> 13)) * 1274126177
  n = n ^ (n >>> 16)
  return d.f32(n & 0xffffff) / 16777216
}

/** Bruit lissé : interpole le hash entre les coins de la case. */
export const valueNoise = (p: d.v3f): number => {
  'use gpu'
  const base = std.floor(p)
  const i = d.vec3i(base)
  const f = p - base
  const w = f * f * (3 - 2 * f)
  const x00 = std.mix(hash(i), hash(i + d.vec3i(1, 0, 0)), w.x)
  const x10 = std.mix(hash(i + d.vec3i(0, 1, 0)), hash(i + d.vec3i(1, 1, 0)), w.x)
  const x01 = std.mix(hash(i + d.vec3i(0, 0, 1)), hash(i + d.vec3i(1, 0, 1)), w.x)
  const x11 = std.mix(hash(i + d.vec3i(0, 1, 1)), hash(i + d.vec3i(1, 1, 1)), w.x)
  return std.mix(std.mix(x00, x10, w.y), std.mix(x01, x11, w.y), w.z)
}
