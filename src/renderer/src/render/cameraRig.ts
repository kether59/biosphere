import type { GridDims } from '../sim/grid'
import {
  anglesTowards,
  basis,
  clamp,
  easing,
  initialOrbit,
  lerp,
  lerpAngle,
  lerpVec,
  pan,
  reframe,
  rotate,
  withEye,
  zoom,
  type Orbit,
  type Vec3
} from './camera'
import { clearPitch, keepInside, lookedAt, type Landscape } from './landscape'
import type { Tracker } from './tracker'

/** orbit : la souris tourne autour d'un point ; tour : balade ; follow : poursuite. */
export type CameraMode = 'orbit' | 'tour' | 'follow'

/** Déplacement demandé au clavier, chaque axe entre -1 et 1. */
export interface Thrust {
  forward: number
  right: number
  up: number
  fast: boolean
}

export interface CameraRig {
  readonly orbit: Orbit
  readonly mode: CameraMode
  /** Suivi ou balade guidée suspendus parce que l'utilisateur a pris la main. */
  readonly paused: boolean
  /** La cible est sous terre : il faut rendre le sol translucide pour la voir. */
  readonly underground: boolean
  spin: boolean
  setMode: (mode: CameraMode) => void
  resume: () => void
  /** Revient doucement à la vue d'ensemble. */
  overview: () => void
  setLandscape: (land: Landscape) => void
  /** Point du paysage au centre de la vue. */
  lookedAt: () => Vec3
  grab: () => void
  drag: (dx: number, dy: number) => void
  slide: (dx: number, dy: number, viewHeight: number) => void
  wheel: (delta: number) => void
  thrust: (thrust: Thrust) => void
  /** Avance de `dt` secondes ; true si la vue a changé. */
  update: (dt: number) => boolean
}

/** Glisser plus que ça (en pixels) pendant un suivi, c'est reprendre la main. */
const HEAVY_DRAG = 200
const HEAVY_SLIDE = 12
/** Attente après un geste avant de se remettre à tourner. */
const SPIN_DELAY = 2.5
const SPIN_SPEED = 0.07
const FOLLOW_RATE = 2.2
const FLY_SPEED = 24
const TOUR_SPEED = 9
/** La balade regarde ce nombre de cases devant elle. */
const TOUR_AHEAD = 45
const STILL: Thrust = { forward: 0, right: 0, up: 0, fast: false }

/** Circuit fermé en huit au-dessus du paysage ; `s` de 0 à 2π pour un tour. */
export function tourPoint(land: Landscape, s: number): Vec3 {
  const { x, y, z } = land.dims
  const px = x * (0.5 + 0.38 * Math.sin(s))
  const pz = z * (0.5 + 0.36 * Math.sin(2 * s + 0.6))
  let highest = land.waterLevel
  for (let dz = -12; dz <= 12; dz += 6) {
    for (let dx = -12; dx <= 12; dx += 6) highest = Math.max(highest, land.ground(px + dx, pz + dz))
  }
  return [px, Math.min(highest + 15 + 5 * Math.sin(3 * s), y - 3), pz]
}

const tourSpeed = (land: Landscape, s: number): number =>
  Math.hypot(land.dims.x * 0.38 * Math.cos(s), land.dims.z * 0.72 * Math.cos(2 * s + 0.6))

const isFiniteOrbit = ({ yaw, pitch, distance, target }: Orbit): boolean =>
  [yaw, pitch, distance, ...target].every(Number.isFinite)

const hasMoved = (a: Orbit, b: Orbit): boolean =>
  Math.abs(a.yaw - b.yaw) + Math.abs(a.pitch - b.pitch) > 1e-5 ||
  Math.abs(a.distance - b.distance) > 1e-3 ||
  a.target.some((value, i) => Math.abs(value - b.target[i]) > 1e-3)

export function createCameraRig(dims: GridDims, initial: Landscape, tracker: Tracker): CameraRig {
  let land = initial
  let orbit = initialOrbit(dims)
  let shown = orbit
  let mode: CameraMode = 'orbit'
  let paused = false
  let dragged = 0
  let slid = 0
  let idle = Infinity
  let returning = false
  let thrust = STILL
  // Balade
  let along = 0
  let entering = false
  // Suivi
  let subject = -1
  let wantedDistance = orbit.distance
  let wantedPitch = 0.5

  const takeOver = (): void => {
    if (paused) return
    paused = true
    entering = true
  }

  const startTour = (): void => {
    orbit = reframe(orbit, 1)
    paused = false
    // Rejoint le circuit au plus près au lieu de traverser le monde.
    const { eye } = basis(orbit)
    let best = Infinity
    for (let i = 0; i < 64; i++) {
      const s = (i / 64) * 2 * Math.PI
      const [x, , z] = tourPoint(land, s)
      const d2 = (x - eye[0]) ** 2 + (z - eye[2]) ** 2
      if (d2 < best) [best, along] = [d2, s]
    }
  }

  const guidedTour = (dt: number): void => {
    along = (along + (TOUR_SPEED * dt) / Math.max(tourSpeed(land, along), 20)) % (2 * Math.PI)
    const eye = lerpVec(basis(orbit).eye, tourPoint(land, along), easing(0.9, dt))
    const ahead = along + TOUR_AHEAD / Math.max(tourSpeed(land, along), 20)
    const [x, , z] = tourPoint(land, ahead)
    const look = anglesTowards(eye, [x, Math.max(land.ground(x, z), land.waterLevel), z])
    const t = easing(0.8, dt)
    orbit = withEye(
      { ...orbit, yaw: lerpAngle(orbit.yaw, look.yaw, t), pitch: lerp(orbit.pitch, look.pitch, t) },
      eye
    )
  }

  const freeFlight = (dt: number): void => {
    const { eye, forward, right } = basis(orbit)
    const step = FLY_SPEED * (thrust.fast ? 3 : 1) * dt
    const moved = eye.map(
      (value, i) =>
        value +
        step * (forward[i] * thrust.forward + right[i] * thrust.right + (i === 1 ? thrust.up : 0))
    ) as Vec3
    const inside = keepInside(land, moved)
    // En venant de l'extérieur, on glisse vers le terrarium au lieu d'y sauter.
    const next = entering ? lerpVec(moved, inside, easing(2.5, dt)) : inside
    if (Math.hypot(...next.map((value, i) => value - inside[i])) < 0.2) entering = false
    orbit = withEye(orbit, next)
  }

  const follow = (dt: number): void => {
    const aim = tracker.aim()
    if (!aim) return
    if (subject !== tracker.subject()) {
      subject = tracker.subject()
      wantedDistance = clamp(14 + aim.radius * 2.6, 18, Math.max(dims.x, dims.z))
    }
    const t = easing(FOLLOW_RATE, dt)
    const yaw = orbit.yaw + (spinning() ? SPIN_SPEED * dt : 0)
    const next = {
      ...orbit,
      yaw,
      target: lerpVec(orbit.target, aim.point, t),
      distance: lerp(orbit.distance, wantedDistance, t)
    }
    const pitch = clearPitch(land, next, wantedPitch, aim.underground)
    orbit = { ...next, pitch: lerp(orbit.pitch, pitch, t) }
  }

  const spinning = (): boolean => rig.spin && idle > SPIN_DELAY

  const rig: CameraRig = {
    get orbit() {
      return orbit
    },
    get mode() {
      return mode
    },
    get paused() {
      return paused
    },
    get underground() {
      return mode === 'follow' && !paused && (tracker.aim()?.underground ?? false)
    },
    spin: false,
    setMode(next) {
      if (mode === 'tour' && next !== 'tour') {
        // L'œil ne bouge pas : seul le point autour duquel on tourne change.
        const { eye } = basis(orbit)
        const seen = lookedAt(land, orbit)
        orbit = reframe(orbit, Math.max(20, Math.hypot(...seen.map((v, i) => v - eye[i]))))
      }
      mode = next
      paused = false
      returning = false
      idle = Infinity
      if (mode === 'tour') startTour()
      if (mode === 'follow') rig.resume()
    },
    resume() {
      if (mode === 'tour') startTour()
      paused = false
      subject = -1
      wantedPitch = clamp(orbit.pitch, 0.35, 0.8)
    },
    overview() {
      rig.setMode('orbit')
      returning = true
    },
    setLandscape(next) {
      land = next
      tracker.reset(next)
      entering = true
    },
    lookedAt: () => lookedAt(land, orbit),
    grab() {
      dragged = 0
      slid = 0
      returning = false
    },
    drag(dx, dy) {
      idle = 0
      dragged += Math.abs(dx) + Math.abs(dy)
      if (mode === 'tour') {
        // Ici on tourne la tête, au lieu de tourner autour d'un point.
        const { eye } = basis(orbit)
        orbit = withEye(rotate(orbit, dx * 0.004, -dy * 0.004), eye)
        if (dragged > 4) takeOver()
        return
      }
      orbit = rotate(orbit, -dx * 0.005, dy * 0.005)
      wantedPitch = orbit.pitch
      if (mode === 'follow' && dragged > HEAVY_DRAG) takeOver()
    },
    slide(dx, dy, viewHeight) {
      idle = 0
      slid += Math.abs(dx) + Math.abs(dy)
      const scale = (mode === 'tour' ? 60 : orbit.distance) / viewHeight
      // Pendant un suivi, un petit glissement involontaire ne compte pas.
      if (mode !== 'orbit' && slid <= HEAVY_SLIDE) return
      if (mode !== 'orbit') takeOver()
      orbit = pan(orbit, -dx * scale, dy * scale)
    },
    wheel(delta) {
      returning = false
      if (mode === 'tour') {
        takeOver()
        const { eye, forward } = basis(orbit)
        const step = clamp(-delta * 0.05, -12, 12)
        orbit = withEye(orbit, keepNear(eye, forward, step))
      } else if (mode === 'follow' && !paused) {
        wantedDistance = zoom({ ...orbit, distance: wantedDistance }, Math.exp(delta * 0.001), dims).distance
      } else {
        orbit = zoom(orbit, Math.exp(delta * 0.001), dims)
      }
    },
    thrust(next) {
      thrust = next
      if (mode === 'tour' && (next.forward || next.right || next.up)) takeOver()
    },
    update(dt) {
      idle += dt
      const before = orbit
      if (mode === 'follow' && !paused) follow(dt)
      else if (mode === 'tour') paused ? freeFlight(dt) : guidedTour(dt)
      else if (returning) {
        const home = initialOrbit(dims)
        const t = easing(2, dt)
        orbit = {
          yaw: lerpAngle(orbit.yaw, home.yaw, t),
          pitch: lerp(orbit.pitch, home.pitch, t),
          distance: lerp(orbit.distance, home.distance, t),
          target: lerpVec(orbit.target, home.target, t)
        }
        returning = hasMoved(orbit, home)
      }
      if (!isFiniteOrbit(orbit)) orbit = isFiniteOrbit(before) ? before : initialOrbit(dims)
      const moved = hasMoved(orbit, shown)
      if (moved) shown = orbit
      return moved
    }
  }

  const keepNear = (eye: Vec3, forward: Vec3, step: number): Vec3 => {
    const moved = eye.map((value, i) => value + forward[i] * step) as Vec3
    return entering ? moved : keepInside(land, moved)
  }

  return rig
}
