export type Vec3 = [number, number, number]

// La caméra tourne autour d'une cible.
export interface Orbit {
    yaw: number // angle horizontal, en radians
    pitch: number // élévation, en radians
    distance: number
    target: Vec3
}

const MAX_PITCH = 1.5 // un peu moins que la verticale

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

export function initialOrbit(size: number): Orbit {
    const c = size / 2
    return { yaw: 0.68, pitch: 0.41, distance: size * 2.25, target: [c, c, c] }
}

export function rotate(orbit: Orbit, dYaw: number, dPitch: number): Orbit {
    return {
        ...orbit,
        yaw: orbit.yaw + dYaw,
        pitch: clamp(orbit.pitch + dPitch, -MAX_PITCH, MAX_PITCH)
    }
}

export function zoom(orbit: Orbit, factor: number, size: number): Orbit {
    return { ...orbit, distance: clamp(orbit.distance * factor, size * 0.1, size * 5) }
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

// Déplace la cible dans le plan de l'écran.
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

// La disposition suit la struct Camera de render.wgsl (80 octets).
export function cameraData(orbit: Orbit, size: number, aspect: number): Float32Array<ArrayBuffer> {
    const { eye, forward, right, up } = basis(orbit)
    const tanFov = Math.tan((45 * Math.PI) / 360)

    return new Float32Array([
        ...eye, 0,
        ...right, 0,
        ...up, 0,
        ...forward, 0,
        size, aspect, tanFov, 0
    ])
}