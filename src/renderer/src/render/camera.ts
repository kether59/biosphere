export type Vec3 = [number, number, number]

export interface Orbit {
  yaw: number
  pitch: number
  distance: number
  target: Vec3
}

const MAX_PITCH = 1.5

const clamp = (value: number, min: number, max: number): number =>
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
  return { ...orbit, distance: clamp(orbit.distance * factor, ref * 0.15, ref * 6) }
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

/** Layout Camera WGSL : 4×vec4 + size_x/y/z + aspect + tanFov + 3 pad = 96 octets. */
export function cameraData(
  orbit: Orbit,
  dims: { x: number; y: number; z: number },
  aspect: number
): Float32Array<ArrayBuffer> {
  const { eye, forward, right, up } = basis(orbit)
  const tanFov = Math.tan((42 * Math.PI) / 360)

  return new Float32Array([
    ...eye, 0,
    ...right, 0,
    ...up, 0,
    ...forward, 0,
    dims.x, dims.y, dims.z, aspect,
    tanFov, 0, 0, 0
  ])
}
