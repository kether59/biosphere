type Vec3 = [number, number, number]

const normalize = ([x, y, z]: Vec3): Vec3 => {
    const length = Math.hypot(x, y, z)
    return [x / length, y / length, z / length]
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
]

// Caméra fixe de trois quarts, qui vise le centre du cube.
// La disposition suit la struct Camera de render.wgsl (80 octets).
export function cameraData(size: number, aspect: number): Float32Array<ArrayBuffer> {
    const center = size / 2
    const eye: Vec3 = [center + size * 1.3, center + size * 0.9, center + size * 1.6]
    const forward = normalize([center - eye[0], center - eye[1], center - eye[2]])
    const right = normalize(cross(forward, [0, 1, 0]))
    const up = cross(right, forward)
    const tanFov = Math.tan((45 * Math.PI) / 360)

    return new Float32Array([
        ...eye, 0,
        ...right, 0,
        ...up, 0,
        ...forward, 0,
        size, aspect, tanFov, 0
    ])
}