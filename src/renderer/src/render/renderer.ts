import { common, d, setGlobalJITPreference, tgpu } from 'typegpu'
import type { Grid } from '../sim/grid'
import type { Filter } from '../ui/panel'
import { DEFAULT_RULES, type Rules } from '../sim/rules'
import { basis, tanHalfFov, type Orbit } from './camera'
import { lightingAt } from './lighting'
import { createPacing } from './pacing'
import { listBodies } from './shaders/bodies'
import { buildBricks } from './shaders/bricks'
import { BRICK, Scene, bodyLayout, brickLayout, traceLayout } from './shaders/layout'
import { postFragment, postLayout } from './shaders/post'
import { Look, SPECIES } from './shaders/species'
import { traceFragment } from './shaders/trace'

export type DrawFn = (
  orbit: Orbit,
  filter: Filter,
  tick?: number,
  rules?: Rules,
  /** Résolution du lancer de rayons par rapport à l'écran (1 = un rayon par pixel). */
  scale?: number
) => void

export interface Renderer {
  draw: DrawFn
  /** Change seulement le point de vue : la grille n'est pas relue, bien moins cher que `draw`. */
  look: (orbit: Orbit) => void
}

// La page interdit l'évaluation de code (CSP) : TypeGPU doit écrire les buffers sans `new Function`.
setGlobalJITPreference('disabled')

const HDR_FORMAT = 'rgba16float'
/** À l'arrêt, on moyenne ce nombre d'images : contours lisses et ombres douces. */
const MAX_SAMPLES = 24
/** Durée d'animation (eau, soleil, organismes) après un tick : couvre l'écart entre ticks à 1 tick/s. */
const ANIMATION_MS = 1200
const SUN_RADIUS = 0.018

/** Suite de Halton : des points bien répartis dans [0, 1[. */
function halton(index: number, base: number): number {
  let result = 0
  let fraction = 1
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    fraction /= base
    result += fraction * (i % base)
  }
  return result
}

export function createRenderer(device: GPUDevice, canvas: HTMLCanvasElement, grid: Grid): Renderer {
  // TypeGPU se pose sur le GPUDevice existant : la simulation garde son code WebGPU et son WGSL.
  const root = tgpu.initFromDevice({ device })
  const context = root.configureContext({ canvas })

  const { x, y, z } = grid.dims
  const brickDims = [x, y, z].map((n) => Math.ceil(n / BRICK)) as [number, number, number]
  const scene = root.createBuffer(Scene).$usage('uniform')
  const smoothing = root.createBuffer(d.f32, 1).$usage('uniform')
  const bricks = root
    .createBuffer(d.arrayOf(d.u32, brickDims[0] * brickDims[1] * brickDims[2]))
    .$usage('storage')
  // Deux mots de 32 bits par case : quels animaux voisins peuvent la toucher.
  const bodies = root.createBuffer(d.arrayOf(d.u32, grid.volume * 2)).$usage('storage')
  const bodyBits = root
    .createBuffer(d.arrayOf(d.atomic(d.u32), grid.volume * 2), root.unwrap(bodies))
    .$usage('storage')
  const species = root.createBuffer(d.arrayOf(Look, SPECIES.length), SPECIES).$usage('uniform')
  const linear = root.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  const bodyPipeline = root
    .createComputePipeline({ compute: listBodies })
    .with(root.createBindGroup(bodyLayout, { scene, cells: grid.buffer, bodies: bodyBits }))
  const brickPipeline = root.createComputePipeline({ compute: buildBricks }).with(
    root.createBindGroup(brickLayout, { scene, cells: grid.buffer, bodies, bricks })
  )
  const tracePipeline = root
    .createRenderPipeline({
      vertex: common.fullScreenTriangle,
      fragment: traceFragment,
      targets: {
        format: HDR_FORMAT,
        // Moyenne glissante : la constante vaut 1/n pour la n-ième image accumulée.
        blend: {
          color: { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'zero', operation: 'add' }
        }
      }
    })
    .with(root.createBindGroup(traceLayout, { scene, cells: grid.buffer, bricks, bodies, species, genes: grid.genes }))
  const postPipeline = root.createRenderPipeline({
    vertex: common.fullScreenTriangle,
    fragment: postFragment
  })

  const createTarget = (width: number, height: number) => {
    const texture = root
      .createTexture({ size: [width, height], format: HDR_FORMAT })
      .$usage('render', 'sampled')
    const bindGroup = root.createBindGroup(postLayout, { hdr: texture, linear, smoothing })
    return { texture, bindGroup, width, height }
  }
  let target: ReturnType<typeof createTarget> | undefined

  let latest: [Orbit, Filter, number, Rules, number] | undefined
  let pending = false
  let changed = false
  let samples = 0
  let shownTick: number | undefined
  let animateUntil = 0
  let previousTime = 0
  let sceneTime = 0
  const pacing = createPacing()

  /** Ajuste le canvas et la cible HDR ; renvoie la cible à utiliser. */
  const resize = (scale: number) => {
    const limit = device.limits.maxTextureDimension2D
    const ratio = window.devicePixelRatio || 1
    const fit = (size: number): number => Math.min(limit, Math.max(1, Math.round(size)))
    const width = fit(canvas.clientWidth * ratio)
    const height = fit(canvas.clientHeight * ratio)
    // Réassigner la taille efface le canvas : seulement si elle change.
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height

    const traceWidth = fit(width * scale)
    const traceHeight = fit(height * scale)
    if (!target || target.width !== traceWidth || target.height !== traceHeight) {
      target?.texture.destroy()
      target = createTarget(traceWidth, traceHeight)
      samples = 0
    }
    return target
  }

  const frame = (now: number): void => {
    pending = false
    if (!latest) return
    const [orbit, filter, tick, rules, scale] = latest

    const animating = now < animateUntil
    const elapsed = Math.min((now - previousTime) / 1000, 0.1)
    previousTime = now
    if (shownTick === undefined || tick < shownTick || !animating) {
      shownTick = tick
    } else {
      // Le soleil glisse vers le tick courant au lieu de sauter.
      shownTick += (tick - shownTick) * (1 - Math.exp(-elapsed * 6))
    }
    if (animating) sceneTime += elapsed

    const rebuild = changed
    if (changed || animating) samples = 0
    changed = false
    const hdr = resize(scale)

    const { eye, right, up, forward } = basis(orbit)
    const jitter = (base: number): number => (samples === 0 ? 0 : halton(samples, base) - 0.5)
    const angle = 2 * Math.PI * halton(samples, 5)
    const radius = SUN_RADIUS * Math.sqrt(halton(samples, 7))
    scene.write({
      eye,
      right,
      up,
      forward,
      dims: [x, y, z],
      brickDims,
      cut: filter.cut,
      ...lightingAt(shownTick, rules),
      fov: [(tanHalfFov * canvas.width) / canvas.height, tanHalfFov],
      resolution: [hdr.width, hdr.height],
      jitter: [jitter(2), jitter(3)],
      sunJitter: [radius * Math.cos(angle), radius * Math.sin(angle)],
      mask: filter.mask,
      time: sceneTime,
      progress: pacing.progress(now),
      tick,
      xray: filter.xray ? 1 : 0,
      tribes: filter.tribes ? 1 : 0
    })
    smoothing.write(samples < 4 ? 1 : 0)

    const encoder = root.createCommandEncoder()
    if (rebuild) {
      // La grille a pu changer : on relève les animaux, puis on refait le résumé en briques.
      bodies.clear(encoder)
      bodyPipeline
        .with(encoder)
        .dispatchWorkgroups(Math.ceil(x / 4), Math.ceil(y / 4), Math.ceil(z / 4))
      const [bx, by, bz] = brickDims.map((n) => Math.ceil(n / 4))
      brickPipeline.with(encoder).dispatchWorkgroups(bx, by, bz)
    }
    const weight = 1 / (samples + 1)
    const pass = encoder.beginRenderPass({
      colorAttachments: { view: hdr.texture, loadOp: samples === 0 ? 'clear' : 'load' }
    })
    pass.setBlendConstant([weight, weight, weight, weight])
    tracePipeline.with(pass).draw(3)
    pass.end()
    postPipeline
      .with(encoder)
      .with(hdr.bindGroup)
      .withColorAttachment({ view: context })
      .draw(3)
    encoder.submit()

    samples++
    // Rien ne bouge et l'image est convergée : on s'arrête, le GPU se repose.
    if (animating || samples < MAX_SAMPLES) schedule()
  }

  const schedule = (): void => {
    if (pending) return
    pending = true
    requestAnimationFrame(frame)
  }

  const draw: DrawFn = (orbit, filter, tick = 0, rules = DEFAULT_RULES, scale = 1) => {
    if (latest && latest[2] !== tick) {
      const now = performance.now()
      animateUntil = now + ANIMATION_MS
      pacing.tick(now)
    }
    latest = [orbit, filter, tick, rules, scale]
    changed = true
    schedule()
  }
  const look = (orbit: Orbit): void => {
    if (!latest) return
    latest[0] = orbit
    samples = 0
    schedule()
  }
  return { draw, look }
}
