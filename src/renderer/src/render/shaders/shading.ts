import { d, std } from 'typegpu'
import { Stage } from '../../sim/cell'
import { traceLayout } from './layout'
import { Hit, NOTHING, SOIL, cellAt, insideBounds, isHollow, isShown, march } from './march'
import { creatureSkin } from './creature'
import { hash, valueNoise } from './noise'
import { Part, plantSize } from './plant'
import { NUTRIENT, PLANT, energyOf, kindOf, mediumOf, stageOf } from './species'

/** Ce que l'eau absorbe par case traversée : le rouge disparaît d'abord. */
const WATER_ABSORPTION = d.vec3f(0.2, 0.06, 0.042)

export const sky = (dir: d.v3f): d.v3f => {
  'use gpu'
  const scene = traceLayout.$.scene
  const height = std.max(dir.y, 0)
  let color = std.mix(scene.horizon, scene.zenith, std.pow(height, 0.55))

  // Halo et disque du soleil (ou de la lune).
  const toLight = std.max(std.dot(dir, scene.lightDir), 0)
  color += scene.lightColor * (std.pow(toLight, 24) * 0.05 + std.pow(toLight, 2500) * 4)

  if (scene.night > 0.3 && dir.y > 0) {
    const grid = dir * 190
    const star = hash(d.vec3i(std.floor(grid)))
    const spot = 1 - std.smoothstep(0.1, 0.45, std.length(std.fract(grid) - 0.5))
    if (star > 0.9965) {
      color += d.vec3f(0.8, 0.88, 1) * (spot * (scene.night - 0.3) * height)
    }
  }
  return color
}

/** Lumière directe qui atteint un point : 0 dans l'ombre, teintée sous l'eau. */
const lightThrough = (p: d.v3f, dir: d.v3f, travelled: number): d.v3f => {
  'use gpu'
  const blocker = march(p, dir, travelled)
  if (blocker.what !== NOTHING) {
    return d.vec3f(0)
  }
  return std.exp(WATER_ABSORPTION * (-0.55 * blocker.waterLength))
}

/** Direction vers un point du disque solaire : les ombres s'adoucissent en accumulant. */
const sampledLightDir = (): d.v3f => {
  'use gpu'
  const scene = traceLayout.$.scene
  const side = std.normalize(std.cross(scene.lightDir, d.vec3f(0.13, 0.2, 0.97)))
  const top = std.cross(side, scene.lightDir)
  return std.normalize(scene.lightDir + side * scene.sunJitter.x + top * scene.sunJitter.y)
}

/** Table claire et mate sous le terrarium, fondue dans l'horizon. */
export const background = (origin: d.v3f, dir: d.v3f): d.v3f => {
  'use gpu'
  const scene = traceLayout.$.scene
  if (dir.y > -0.0005 || origin.y <= 0) {
    return sky(dir)
  }
  const t = -origin.y / dir.y
  const p = origin + dir * t
  const size = d.vec3f(scene.dims)
  const reach = std.max(size.x, size.z)
  const gap = std.max(d.vec2f(0) - p.xz, p.xz - scene.cut.xz, d.vec2f(0))
  const distance = std.length(gap)
  const fade = std.exp(-distance / (reach * 1.1))

  let light = d.vec3f(1)
  if (distance < reach * 4) {
    light = lightThrough(d.vec3f(p.x, 0.02, p.z), sampledLightDir(), t)
  }
  const contact = std.mix(0.35, 1, std.smoothstep(0, reach * 0.16, distance))
  const lit = scene.lightColor * light * std.max(scene.lightDir.y, 0) + scene.ambientSky * contact
  return std.mix(scene.horizon, lit * d.vec3f(0.15, 0.185, 0.22), fade)
}

const isSolid = (p: d.v3i): number => {
  'use gpu'
  if (!insideBounds(p)) {
    return d.f32(0)
  }
  const cell = cellAt(p)
  if (mediumOf(cell) === 0) {
    return std.select(d.f32(1), d.f32(0), isHollow(p, cell))
  }
  // Les animaux bougent : leur ombre portée suffit à les ancrer au sol.
  return std.select(d.f32(0), 0.55, kindOf(cell) === PLANT && isShown(PLANT))
}

const isWater = (p: d.v3i): number => {
  'use gpu'
  if (!insideBounds(p)) {
    return d.f32(0)
  }
  return std.select(d.f32(0), d.f32(1), ((cellAt(p) >>> 8) & 3) === 1)
}

const cornerLight = (sideA: number, sideB: number, corner: number): number => {
  'use gpu'
  return 1 - (sideA + sideB + std.max(corner, sideA * sideB)) * 0.26
}

const Surface = d.struct({ albedo: d.vec3f, normal: d.vec3f, ao: d.f32, gloss: d.f32 })

const soilSurface = (hit: d.Infer<typeof Hit>, p: d.v3f): d.Infer<typeof Surface> => {
  'use gpu'
  const scene = traceLayout.$.scene
  const n = d.vec3i(hit.normal)
  const local = p - d.vec3f(hit.voxel) - 0.5

  // Deux axes tangents à la face.
  let u = d.vec3i(1, 0, 0)
  let v = d.vec3i(0, 0, 1)
  if (n.x !== 0) {
    u = d.vec3i(0, 1, 0)
  } else if (n.z !== 0) {
    v = d.vec3i(0, 1, 0)
  }

  // Occlusion ambiante : les 8 cases autour, devant la face, interpolées entre les 4 coins.
  const front = hit.voxel + n
  const uPos = isSolid(front + u)
  const uNeg = isSolid(front - u)
  const vPos = isSolid(front + v)
  const vNeg = isSolid(front - v)
  const a = cornerLight(uNeg, vNeg, isSolid(front - u - v))
  const b = cornerLight(uPos, vNeg, isSolid(front + u - v))
  const c = cornerLight(uNeg, vPos, isSolid(front - u + v))
  const e = cornerLight(uPos, vPos, isSolid(front + u + v))
  const pu = std.dot(local, d.vec3f(u))
  const pv = std.dot(local, d.vec3f(v))
  const ao = std.mix(std.mix(a, b, pu + 0.5), std.mix(c, e, pu + 0.5), pv + 0.5)

  // Arêtes libres légèrement arrondies, de près seulement (sinon elles scintillent).
  const near = 1 - std.smoothstep(120, 420, hit.t)
  const su = pu > 0 ? d.i32(1) : d.i32(-1)
  const sv = pv > 0 ? d.i32(1) : d.i32(-1)
  const bendU = std.smoothstep(0.3, 0.5, std.abs(pu)) * (1 - isSolid(hit.voxel + u * su))
  const bendV = std.smoothstep(0.3, 0.5, std.abs(pv)) * (1 - isSolid(hit.voxel + v * sv))
  const bend = d.vec3f(u * su) * bendU + d.vec3f(v * sv) * bendV
  const normal = std.normalize(hit.normal + bend * (0.7 * near))

  // Terre : strates sombres au fond, plus claire vers la surface.
  const cellPos = d.vec3f(hit.voxel)
  const patches = valueNoise(cellPos * 0.075)
  const grain = hash(hit.voxel)
  const level = cellPos.y / d.f32(scene.dims.y)
  const strata = 0.5 + 0.5 * std.sin(cellPos.y * 0.75 + patches * 7)
  let albedo = std.mix(
    d.vec3f(0.075, 0.05, 0.036),
    d.vec3f(0.2, 0.128, 0.076),
    std.smoothstep(0, 0.3, level) * 0.75 + patches * 0.25
  )
  albedo *= 0.86 + 0.2 * strata
  // Sable au contact de l'eau, puis sur une étroite berge.
  let shore = isWater(front)
  if (n.y <= 0) {
    shore *= 0.35
  } else if (shore < 0.5) {
    const reach = 3
    const wet =
      isWater(hit.voxel + d.vec3i(reach, 0, 0)) +
      isWater(hit.voxel + d.vec3i(-reach, 0, 0)) +
      isWater(hit.voxel + d.vec3i(0, 0, reach)) +
      isWater(hit.voxel + d.vec3i(0, 0, -reach))
    shore = std.min(wet * 0.4, 0.8)
  }
  albedo = std.mix(albedo, d.vec3f(0.38, 0.31, 0.2), shore * 0.8)
  // De près, un grain fin casse l'aplat de chaque case.
  let speckle = d.f32(0)
  let shadeOfCell = d.f32(grain)
  if (near > 0) {
    speckle = ((valueNoise(p * 7) - 0.5) * 0.35 + (valueNoise(p * 23) - 0.5) * 0.3) * near
    shadeOfCell = std.mix(grain, valueNoise(p * 1.3), near * 0.7)
  }
  albedo *= 0.8 + 0.4 * shadeOfCell + speckle

  const buried = kindOf(hit.cell)
  if (buried === PLANT && isShown(PLANT)) {
    // Racines : des filaments clairs qui serpentent vers le bas.
    const wobble = std.sin(p.y * 5 + grain * 6) * 0.13 + std.sin(p.y * 11) * 0.05
    const across = std.dot(local, d.vec3f(std.abs(hit.normal.z), 0, std.abs(hit.normal.x)))
    const main = std.abs(across + wobble)
    const fine = std.abs(std.abs(across - wobble * 1.6) - 0.24)
    const root = 1 - std.smoothstep(0.04, 0.075, std.min(main, fine * 1.7))
    albedo = std.mix(albedo, d.vec3f(0.42, 0.31, 0.18), root * 0.85 * (1 - std.abs(hit.normal.y)))
  } else if (buried === NUTRIENT && isShown(NUTRIENT)) {
    const crumb = 1 - std.smoothstep(0.2, 0.26, std.length(d.vec2f(pu, pv)))
    albedo = std.mix(albedo, d.vec3f(0.4, 0.23, 0.08), crumb * 0.7)
  }
  // Taupinière : terre fraîche et sombre au-dessus d'une galerie toute proche de la surface.
  if (n.y > 0 && buried === 0 && energyOf(hit.cell) > 0) {
    const mound = std.smoothstep(0.55, 0.2, std.length(d.vec2f(pu, pv)) + speckle * 0.8)
    albedo = std.mix(albedo, d.vec3f(0.06, 0.035, 0.022) * (0.8 + shadeOfCell * 0.5), mound * energyOf(hit.cell) * 0.85)
  }
  // Tapis vert au pied des plantes.
  if (n.y > 0 && insideBounds(front)) {
    const above = cellAt(front)
    if (kindOf(above) === PLANT && isShown(PLANT)) {
      albedo = std.mix(albedo, d.vec3f(0.05, 0.1, 0.028), 0.75 * plantSize(above) * std.smoothstep(0.75, 0.3, std.length(d.vec2f(pu, pv)) + speckle))
    }
  }

  return Surface({ albedo, normal, ao, gloss: 0 })
}

/** Matière d'une plante ou d'un débris. */
const rootedSurface = (hit: d.Infer<typeof Hit>, p: d.v3f): d.Infer<typeof Surface> => {
  'use gpu'
  const energy = energyOf(hit.cell)
  const grain = hash(hit.voxel + d.vec3i(3, 5, 7))
  let normal = d.vec3f(hit.normal)

  if (kindOf(hit.cell) === NUTRIENT) {
    const speck = valueNoise(p * 14) - 0.5
    normal = std.normalize(normal + d.vec3f(speck, -speck, speck) * 0.5)
    // De la matière fraîche, ocre, à l'humus sombre.
    const crumb = std.mix(d.vec3f(0.09, 0.055, 0.03), d.vec3f(0.17, 0.09, 0.03), energy)
    return Surface({ albedo: crumb * (0.8 + 0.4 * grain + speck * 0.5), normal, ao: 0.8, gloss: 0 })
  }

  // Vert plus ou moins jaune selon la plante, plus dense quand la biomasse est haute.
  let green = std.mix(d.vec3f(0.045, 0.1, 0.022), d.vec3f(0.075, 0.23, 0.035), 0.2 + 0.8 * energy)
  green = std.mix(green, green * d.vec3f(1.9, 1.15, 0.7), grain * 0.55)
  const underwater = mediumOf(hit.cell) === 1
  if (underwater) {
    green = std.mix(green, d.vec3f(0.11, 0.12, 0.025), 0.45)
  }
  if (stageOf(hit.cell) === Stage.Old) {
    green = std.mix(green, d.vec3f(0.26, 0.15, 0.04), 0.6)
  }
  const above = isSolid(hit.voxel + d.vec3i(0, 1, 0))
  const height = p.y - d.f32(hit.voxel.y)
  const ao = 0.55 + 0.45 * height - 0.25 * above

  switch (hit.part) {
    case Part.Stem: {
      const bark = valueNoise(p * d.vec3f(24, 6, 24))
      const wood = std.mix(d.vec3f(0.09, 0.055, 0.03), green, std.select(0.35, 0.8, underwater))
      return Surface({ albedo: wood * (0.7 + 0.6 * bark), normal, ao, gloss: 0 })
    }
    case Part.Leaf: {
      // Nervure centrale claire, pointe plus vive.
      const vein = 1 - std.smoothstep(0.03, 0.12, std.abs(hit.uv.y))
      const ribs = std.abs(std.sin((hit.uv.x * 7 - std.abs(hit.uv.y) * 1.6) * Math.PI))
      const blade = green * (0.75 + 0.5 * hit.uv.x + 0.12 * ribs) + green * (vein * 0.5)
      return Surface({ albedo: blade, normal, ao, gloss: 0 })
    }
    case Part.Petal: {
      let petal = d.vec3f(0.8, 0.78, 0.72)
      if (hit.uv.y > 0.66) {
        petal = d.vec3f(0.62, 0.32, 0.7)
      } else if (hit.uv.y > 0.33) {
        petal = d.vec3f(0.85, 0.62, 0.08)
      }
      const heart = 1 - std.smoothstep(0.22, 0.3, hit.uv.x)
      return Surface({
        albedo: std.mix(petal * (0.7 + 0.4 * hit.uv.x), d.vec3f(0.55, 0.25, 0.02), heart),
        normal,
        ao: 1,
        gloss: 0
      })
    }
    default: {
      // Feuillage vu de loin : relief bosselé.
      const bump = valueNoise(p * 4.3) - 0.5
      normal = std.normalize(normal + d.vec3f(bump, bump * 0.6, -bump) * 0.9)
      return Surface({
        albedo: green * (0.95 + bump * 0.9),
        normal,
        ao: 0.6 + 0.4 * (normal.y * 0.5 + 0.5) - 0.2 * above,
        gloss: 0
      })
    }
  }
}

/** Couleur d'un point touché. Sans ombre portée pour les reflets, où elle coûterait trop. */
export const shade = (
  hit: d.Infer<typeof Hit>,
  origin: d.v3f,
  dir: d.v3f,
  withShadow: boolean
): d.v3f => {
  'use gpu'
  const scene = traceLayout.$.scene
  const p = origin + dir * hit.t
  let surface = Surface()
  if (hit.what === SOIL) {
    surface = soilSurface(hit, p)
  } else if (hit.part >= Part.Creature) {
    const skin = creatureSkin(hit.cell, hit.voxel, p, hit.part === Part.Creature)
    surface = Surface({ albedo: skin.albedo, normal: skin.normal, ao: skin.ao, gloss: skin.gloss })
  } else {
    surface = rootedSurface(hit, p)
  }
  // Décolle le départ du rayon d'ombre de la surface : la face du sol, ou la peau de l'organisme.
  let lift = hit.face * 0.012
  if (hit.what !== SOIL) {
    lift = surface.normal * 0.03
  }

  const lightDir = sampledLightDir()
  const facing = std.dot(surface.normal, lightDir)
  let direct = d.vec3f(0)
  if (facing > 0) {
    direct = d.vec3f(std.min(facing, 1))
    if (withShadow) {
      direct *= lightThrough(p + lift, lightDir, hit.t)
    }
  }
  // Les feuilles laissent passer un peu de lumière.
  if (hit.what !== SOIL && kindOf(hit.cell) === PLANT) {
    const through = std.select(0.12, 0.3, hit.part === Part.Leaf && facing <= 0)
    direct = std.max(direct, d.vec3f(through))
  }

  // Caustiques : la lumière ondule au fond de l'eau.
  if (((cellAt(hit.voxel) >>> 8) & 3) === 1 || hit.waterT >= 0) {
    const q = p.xz * 0.42 + p.y * 0.2
    const wave =
      std.sin(q.x * 1.7 + std.sin(q.y * 1.3 + scene.time * 0.9) * 1.6) +
      std.sin(q.y * 1.9 + std.sin(q.x * 1.1 - scene.time * 0.7) * 1.6)
    direct *= 0.8 + 0.6 * std.pow(1 - std.abs(wave) * 0.5, 4)
  }

  const ambient = std.mix(scene.ambientGround, scene.ambientSky, surface.normal.y * 0.5 + 0.5)
  let color = surface.albedo * (scene.lightColor * direct + ambient * surface.ao)

  if (surface.gloss > 0) {
    const halfway = std.normalize(lightDir - dir)
    const spec = std.pow(std.max(std.dot(surface.normal, halfway), 0), 48)
    color += scene.lightColor * direct * (spec * surface.gloss)
    const rim = std.pow(1 - std.max(-std.dot(surface.normal, dir), 0), 3)
    color += scene.ambientSky * (rim * 0.15)
    // Légère bioluminescence : les animaux restent lisibles la nuit.
    color += surface.albedo * (scene.night * 0.55)
  }
  return color
}

/** Normale de la surface de l'eau : quelques trains de vagues superposés. */
const waveNormal = (p: d.v3f, distance: number): d.v3f => {
  'use gpu'
  const time = traceLayout.$.scene.time
  // Un bruit lent décale les phases : sans lui, les vagues formeraient des bandes régulières.
  const warp = valueNoise(d.vec3f(p.x * 0.07, time * 0.15, p.z * 0.07)) * 9
  const a = std.cos(p.x * 0.31 + p.z * 0.17 + time * 1.1 + warp)
  const b = std.cos(p.z * 0.43 - p.x * 0.12 + time * 1.4 - warp)
  const c = std.cos(p.x * 0.9 + p.z * 0.75 - time * 1.9 + warp * 1.7)
  const e = std.cos(p.x * -1.3 + p.z * 1.1 + time * 2.3 - warp * 1.3)
  const calm = 1 - 0.75 * std.smoothstep(150, 900, distance)
  const slope = d.vec2f(
    a * 0.035 - b * 0.014 + c * 0.03 - e * 0.026,
    a * 0.019 + b * 0.05 + c * 0.025 + e * 0.022
  )
  return std.normalize(d.vec3f(slope.x * calm, 1, slope.y * calm))
}

/** Vue souterraine : la terre devient une brume brune, où les galeries dessinent des tubes clairs. */
export const throughEarth = (hit: d.Infer<typeof Hit>, behind: d.v3f): d.v3f => {
  'use gpu'
  const scene = traceLayout.$.scene
  if (scene.xray === 0) {
    return d.vec3f(behind)
  }
  const glow = scene.ambientSky + scene.lightColor * (0.3 * std.max(scene.lightDir.y, 0))
  const fogged = std.mix(d.vec3f(0.11, 0.07, 0.045) * glow, behind, std.exp(-0.055 * hit.earthLength))
  return std.mix(d.vec3f(0.62, 0.4, 0.17) * glow, fogged, std.exp(-0.16 * hit.tunnelLength))
}

/** Ajoute l'eau traversée devant `behind` : absorption, teinte, reflets et éclat du soleil. */
export const throughWater = (
  hit: d.Infer<typeof Hit>,
  origin: d.v3f,
  dir: d.v3f,
  behind: d.v3f
): d.v3f => {
  'use gpu'
  if (hit.waterT < 0) {
    return d.vec3f(behind)
  }
  const scene = traceLayout.$.scene
  const clear = std.exp(WATER_ABSORPTION * -hit.waterLength)
  const glow = scene.ambientSky * 0.7 + scene.lightColor * (0.22 * std.max(scene.lightDir.y, 0))
  let color = behind * clear + d.vec3f(0.02, 0.17, 0.24) * glow * (1 - clear)

  const p = origin + dir * hit.waterT
  const onTop = hit.waterFace.y > 0.5
  let normal = d.vec3f(hit.waterFace)
  if (onTop) {
    normal = waveNormal(p, hit.waterT)
  }
  const cosine = std.clamp(-std.dot(normal, dir), 0, 1)
  const fresnel = 0.02 + 0.98 * std.pow(1 - cosine, 5)

  if (onTop) {
    let bounce = std.reflect(dir, normal)
    bounce = std.normalize(d.vec3f(bounce.x, std.max(bounce.y, 0.01), bounce.z))
    let mirrored = sky(bounce)
    if (fresnel > 0.04) {
      const start = p + d.vec3f(0, 0.02, 0)
      const seen = march(start, bounce, hit.waterT)
      if (seen.what !== NOTHING) {
        mirrored = shade(seen, start, bounce, false)
      }
    }
    color = std.mix(color, mirrored, fresnel)
  } else if (hit.waterT > 0) {
    // Paroi latérale : simple reflet de vitre.
    color += scene.horizon * (fresnel * 0.35)
  }
  return color
}
