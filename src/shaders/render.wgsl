struct Camera {
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  size: f32,
  aspect: f32,
  tanFov: f32,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> grid: array<u32>;
struct Filter {
  cut: vec3f,
  mask: u32,
}

@group(0) @binding(2) var<uniform> filters: Filter;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) screen: vec2f,
}

// Un seul grand triangle qui recouvre tout l'écran.
@vertex
fn vs(@builtin(vertex_index) i: u32) -> VertexOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return VertexOut(vec4f(p, 0.0, 1.0), p);
}

fn color(kind: u32) -> vec3f {
  switch kind {
    case 1u: { return vec3f(0.2, 0.75, 0.25); }  // plante
    case 2u: { return vec3f(0.55, 0.35, 0.15); } // nutriment
    case 3u: { return vec3f(0.2, 0.45, 0.95); }  // végétarien
    case 4u: { return vec3f(0.9, 0.15, 0.15); }  // carnivore
    default: { return vec3f(0.55); }             // obstacle
  }
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let background = vec4f(0.04, 0.05, 0.07, 1.0);
  let n = camera.size;
  let origin = camera.eye.xyz;
  var dir = normalize(camera.forward.xyz
    + camera.right.xyz * in.screen.x * camera.aspect * camera.tanFov
    + camera.up.xyz * in.screen.y * camera.tanFov);
  // Évite une division par zéro.
  dir = select(dir, vec3f(1e-6), abs(dir) < vec3f(1e-6));

  // Entrée et sortie du rayon dans le cube [0, n].
  let inverse = 1.0 / dir;
  let t0 = -origin * inverse;
  let t1 = (filters.cut - origin) * inverse;
  let near = min(t0, t1);
  let far = max(t0, t1);
  let tEnter = max(max(near.x, near.y), max(near.z, 0.0));
  let tExit = min(far.x, min(far.y, far.z));
  if (tEnter >= tExit) {
    return background;
  }

  // DDA : on avance d'un voxel à la fois le long du rayon.
  let start = origin + dir * (tEnter + 0.001);
  var voxel = vec3i(clamp(floor(start), vec3f(0.0), filters.cut - 1.0));
  let stepDir = vec3i(sign(dir));
  let tDelta = abs(inverse);
  var tMax = (vec3f(voxel) + max(sign(dir), vec3f(0.0)) - origin) * inverse;
  // Axe de la face touchée, pour l'ombrage.
  var axis = 2;
  if (near.x >= near.y && near.x >= near.z) { axis = 0; }
  else if (near.y >= near.z) { axis = 1; }

  let size = i32(n);
  let cutI = vec3i(filters.cut);
  let maxBound = min(vec3i(size), cutI);

  for (var i = 0; i < 3 * size; i++) {
    if (any(voxel < vec3i(0)) || any(voxel >= maxBound)) {
      break;
    }
    let idx = voxel.x + voxel.y * size + voxel.z * size * size;
    let cell = grid[idx];
    let kind = cell & 7u;
    if (kind != 0u && (filters.mask & (1u << kind)) != 0u) {
      var shade = 0.6;
      if (axis == 0) { shade = 1.0; }
      else if (axis == 1) { shade = 0.8; }
      return vec4f(color(kind) * shade, 1.0);
    }
    if (tMax.x < tMax.y && tMax.x < tMax.z) { axis = 0; }
    else if (tMax.y < tMax.z) { axis = 1; }
    else { axis = 2; }
    voxel[axis] += stepDir[axis];
    tMax[axis] += tDelta[axis];
  }
  return background;
}