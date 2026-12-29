import type { Rules } from '../sim/rules'
import type { Vec3 } from './camera'

/** Éclairage de la scène pour un instant du cycle jour/nuit (couleurs linéaires, HDR). */
export interface Lighting {
  /** Direction vers l'astre principal (soleil, ou lune la nuit). */
  lightDir: Vec3
  lightColor: Vec3
  zenith: Vec3
  horizon: Vec3
  ambientSky: Vec3
  ambientGround: Vec3
  /** 0 en plein jour, 1 en pleine nuit. */
  night: number
}

/** Part de la nuit occupée par l'aube, et autant par le crépuscule. */
const TWILIGHT = 0.18

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t
]
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]

/** L'astre décrit un arc incliné : `progress` va de 0 (lever) à 1 (coucher). */
function arcDirection(progress: number): Vec3 {
  const angle = Math.PI * progress
  const x = Math.cos(angle)
  const y = Math.sin(angle) * 0.85
  const z = 0.35 + 0.25 * Math.sin(angle)
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

/**
 * Suit la même phase que la simulation (`is_day` dans tick.wgsl), avec des transitions douces :
 * l'aube et le crépuscule débordent sur la nuit, donc tout le « jour » des règles est éclairé.
 */
export function lightingAt(tick: number, rules: Pick<Rules, 'dayLength' | 'dayPercent'>): Lighting {
  const length = Math.max(rules.dayLength, 1)
  const phase = ((tick % length) + length) % length
  const day = Math.max((length * Math.min(rules.dayPercent, 100)) / 100, 1)
  const night = Math.max(length - day, 0)
  const margin = night * TWILIGHT

  // Position dans l'arc du soleil : l'aube se trouve à la fin de la nuit précédente.
  const sincePhase = phase > length - margin ? phase - length : phase
  const sun = (sincePhase + margin) / (day + 2 * margin)
  const sunUp = sun > 0 && sun < 1
  const height = sunUp ? Math.sin(Math.PI * sun) : 0
  const daylight = smoothstep(0, 0.3, height)
  const golden = 1 - smoothstep(0.1, 0.5, height)

  const sunColor = scale(mix([3.4, 3.1, 2.7], [3.2, 2.05, 1.2], golden), smoothstep(0, 0.2, height))
  const moonProgress = night > 0 ? clamp01((phase - day - margin) / Math.max(night - 2 * margin, 1)) : 0
  const moonHeight = sunUp ? 0 : Math.sin(Math.PI * moonProgress)
  const moonColor = scale([0.42, 0.55, 0.85], smoothstep(0, 0.12, moonHeight))

  const dayZenith: Vec3 = mix([0.1, 0.26, 0.62], [0.13, 0.2, 0.42], golden)
  const dayHorizon: Vec3 = mix([0.48, 0.68, 0.92], [0.66, 0.68, 0.74], golden)

  return {
    lightDir: arcDirection(sunUp ? sun : 0.15 + 0.7 * moonProgress),
    lightColor: sunUp ? sunColor : moonColor,
    zenith: mix([0.008, 0.013, 0.04], dayZenith, daylight),
    horizon: mix([0.03, 0.045, 0.1], dayHorizon, daylight),
    ambientSky: mix([0.13, 0.17, 0.3], [0.5, 0.62, 0.82], daylight),
    ambientGround: mix([0.05, 0.06, 0.1], [0.24, 0.2, 0.16], daylight),
    night: 1 - daylight
  }
}
