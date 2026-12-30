export type Vec3 = [number, number, number]

export interface Orbit {
  yaw: number
  pitch: number
  distance: number
  target: Vec3
}

const MAX_PITCH = 1.5

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const normalize = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]

export function initialOrbit(dims: { x: number; y: number; z: number }): Orbit {
  return {
    yaw: 0.85,
    pitch: 0.32,
    distance: Math.max(dims.x, dims.z) * 1.85,
    target: [dims.x / 2, dims.y * 0.38, dims.z / 2]
  }
}

export function rotate(orbit: Orbit, dYaw: number, dPitch: number): Orbit {
  return {
    ...orbit,
    yaw: orbit.yaw + dYaw,
    pitch: clamp(orbit.pitch + dPitch, -MAX_PITCH, MAX_PITCH)
  }
}

export function zoom(
  orbit: Orbit,
  factor: number,
  dims: { x: number; y: number; z: number }
): Orbit {
  const ref = Math.max(dims.x, dims.y, dims.z)
  return { ...orbit, distance: clamp(orbit.distance * factor, ref * 0.03, ref * 6) }
}

export function basis({ yaw, pitch, distance, target }: Orbit) {
  const eye: Vec3 = [
    target[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    target[1] + distance * Math.sin(pitch),
    target[2] + distance * Math.cos(pitch) * Math.cos(yaw)
  ]
  const forward = normalize([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]])
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  return { eye, forward, right, up }
}

export function pan(orbit: Orbit, dx: number, dy: number): Orbit {
  const { right, up } = basis(orbit)
  const [x, y, z] = orbit.target
  return {
    ...orbit,
    target: [
      x + right[0] * dx + up[0] * dy,
      y + right[1] * dx + up[1] * dy,
      z + right[2] * dx + up[2] * dy
    ]
  }
}

/** Tangente du demi-angle vertical (champ de 42°). */
export const tanHalfFov = Math.tan((42 * Math.PI) / 360)

/** Direction du regard passant par le pixel (x, y) d'une vue de `width` × `height`. */
export function pixelRay(orbit: Orbit, x: number, y: number, width: number, height: number): Vec3 {
  const { forward, right, up } = basis(orbit)
  const sx = ((2 * x) / width - 1) * ((tanHalfFov * width) / height)
  const sy = (1 - (2 * y) / height) * tanHalfFov
  return normalize([0, 1, 2].map((i) => forward[i] + right[i] * sx + up[i] * sy) as Vec3)
}

/** Pixel où apparaît un point du monde ; null s'il est derrière l'œil. */
export function project(
  orbit: Orbit,
  point: Vec3,
  width: number,
  height: number
): [number, number] | null {
  const { eye, forward, right, up } = basis(orbit)
  const along = (axis: Vec3): number => axis.reduce((sum, a, i) => sum + a * (point[i] - eye[i]), 0)
  const depth = along(forward)
  if (depth < 0.1) return null
  const scale = height / (2 * tanHalfFov * depth)
  return [width / 2 + along(right) * scale, height / 2 - along(up) * scale]
}

/** Part du chemin à parcourir en `dt` secondes ; le résultat ne dépend pas du nombre d'images/s. */
export const easing = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

export const lerp = (from: number, to: number, t: number): number => from + (to - from) * t

export const lerpVec = (from: Vec3, to: Vec3, t: number): Vec3 => [
  lerp(from[0], to[0], t),
  lerp(from[1], to[1], t),
  lerp(from[2], to[2], t)
]

/** Comme lerp, par le plus court chemin autour du cercle. */
export const lerpAngle = (from: number, to: number, t: number): number =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t

/** Vue identique, avec le point visé à une autre distance de l'œil. */
export function reframe(orbit: Orbit, distance: number): Orbit {
  return withEye({ ...orbit, distance }, basis(orbit).eye)
}

/** Déplace l'œil sans changer la direction du regard. */
export function withEye(orbit: Orbit, eye: Vec3): Orbit {
  const { forward } = basis(orbit)
  return {
    ...orbit,
    target: [
      eye[0] + forward[0] * orbit.distance,
      eye[1] + forward[1] * orbit.distance,
      eye[2] + forward[2] * orbit.distance
    ]
  }
}

/** Angles pour regarder `to` depuis `from`. */
export function anglesTowards(from: Vec3, to: Vec3): { yaw: number; pitch: number } {
  const [x, y, z] = [from[0] - to[0], from[1] - to[1], from[2] - to[2]]
  return {
    yaw: Math.atan2(x, z),
    pitch: clamp(Math.atan2(y, Math.hypot(x, z)), -MAX_PITCH, MAX_PITCH)
  }
}
