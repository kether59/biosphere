// Rendu terrarium rectangulaire : strates sol/eau visibles, sphères organiques, AO, jour/nuit.
struct Camera {
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  size_x: f32,
  size_y: f32,
  size_z: f32,
  aspect: f32,
  tanFov: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
}

struct Filter {
  cut: vec3f,
  mask: u32,
}

struct Env {
  tick: u32,
  day_length: u32,
  day_percent: u32,
  _pad: u32,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> grid: array<u32>;
@group(0) @binding(2) var<uniform> filters: Filter;
@group(0) @binding(3) var<uniform> env: Env;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) screen: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VertexOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return VertexOut(vec4f(p, 0.0, 1.0), p);
}

fn hash31(p: vec3i) -> f32 {
  var n = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2246822519u;
  n = (n ^ (n >> 13u)) * 1274126177u;
  return f32(n & 0x00ffffffu) / f32(0x01000000u);
}

fn base_color(kind: u32, energy: u32) -> vec3f {
  let e = f32(energy) / 31.0;
  switch kind {
    case 1u: {
      return mix(vec3f(0.12, 0.35, 0.12), vec3f(0.35, 0.85, 0.30), 0.35 + 0.65 * e);
    }
    case 2u: {
      return mix(vec3f(0.35, 0.22, 0.10), vec3f(0.65, 0.45, 0.20), e);
    }
    case 3u: {
      return mix(vec3f(0.15, 0.30, 0.70), vec3f(0.35, 0.65, 1.0), 0.3 + 0.7 * e);
    }
    case 4u: {
      return mix(vec3f(0.55, 0.08, 0.08), vec3f(1.0, 0.25, 0.20), 0.3 + 0.7 * e);
    }
    default: {
      return vec3f(0.42, 0.40, 0.38);
    }
  }
}

fn radius_for(kind: u32) -> f32 {
  switch kind {
    case 1u: { return 0.42; }
    case 2u: { return 0.28; }
    case 3u: { return 0.34; }
    case 4u: { return 0.36; }
    default: { return 0.48; }
  }
}

fn is_day() -> bool {
  let len = max(env.day_length, 1u);
  let phase = env.tick % len;
  let day_ticks = len * min(env.day_percent, 100u) / 100u;
  return phase < max(day_ticks, 1u);
}

fn sky_color() -> vec3f {
  if (is_day()) {
    return vec3f(0.55, 0.72, 0.90);
  }
  return vec3f(0.04, 0.05, 0.12);
}

fn idx3(p: vec3i, sx: i32, sy: i32) -> u32 {
  return u32(p.x + p.y * sx + p.z * sx * sy);
}

fn ao(voxel: vec3i, sx: i32, sy: i32, sz: i32) -> f32 {
  var blocked = 0;
  let offs = array<vec3i, 6>(
    vec3i(1,0,0), vec3i(-1,0,0), vec3i(0,1,0), vec3i(0,-1,0), vec3i(0,0,1), vec3i(0,0,-1)
  );
  for (var i = 0; i < 6; i++) {
    let p = voxel + offs[i];
    if (p.x < 0 || p.y < 0 || p.z < 0 || p.x >= sx || p.y >= sy || p.z >= sz) {
      blocked += 1;
      continue;
    }
    if ((grid[idx3(p, sx, sy)] & 7u) != 0u) { blocked += 1; }
  }
  return 1.0 - 0.09 * f32(blocked);
}

// Couleur du « fond » de substrat / eau pour cases vides (lisibilité terrarium).
fn medium_fill(medium: u32, voxel: vec3i) -> vec4f {
  let j = hash31(voxel);
  if (medium == 0u) {
    // Terre : brun varié, opaque.
    let col = mix(vec3f(0.22, 0.14, 0.08), vec3f(0.38, 0.26, 0.14), j);
    return vec4f(col, 0.92);
  }
  if (medium == 1u) {
    // Eau : bleu translucide.
    let col = mix(vec3f(0.15, 0.35, 0.55), vec3f(0.25, 0.50, 0.70), j);
    return vec4f(col, 0.35);
  }
  return vec4f(0.0);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let sky = sky_color();
  let background = vec4f(sky * select(0.15, 0.55, is_day()), 1.0);
  let sx = i32(camera.size_x);
  let sy = i32(camera.size_y);
  let sz = i32(camera.size_z);
  let origin = camera.eye.xyz;
  var dir = normalize(camera.forward.xyz
    + camera.right.xyz * in.screen.x * camera.aspect * camera.tanFov
    + camera.up.xyz * in.screen.y * camera.tanFov);
  dir = select(dir, vec3f(1e-6), abs(dir) < vec3f(1e-6));

  let dims = vec3f(camera.size_x, camera.size_y, camera.size_z);
  let inverse = 1.0 / dir;
  let t0 = -origin * inverse;
  let t1 = (min(filters.cut, dims) - origin) * inverse;
  let near = min(t0, t1);
  let far = max(t0, t1);
  let tEnter = max(max(near.x, near.y), max(near.z, 0.0));
  let tExit = min(far.x, min(far.y, far.z));
  if (tEnter >= tExit) {
    return background;
  }

  let start = origin + dir * (tEnter + 0.001);
  var voxel = vec3i(clamp(floor(start), vec3f(0.0), min(filters.cut, dims) - 1.0));
  let stepDir = vec3i(sign(dir));
  let tDelta = abs(inverse);
  var tMax = (vec3f(voxel) + max(sign(dir), vec3f(0.0)) - origin) * inverse;

  let cutI = vec3i(filters.cut);
  let maxBound = min(vec3i(sx, sy, sz), cutI);
  let maxSteps = sx + sy + sz;

  let light_dir = normalize(select(
    vec3f(0.35, 0.85, 0.25),
    vec3f(-0.2, 0.5, 0.4),
    is_day()
  ));

  // Accumulation simple pour l'eau translucide.
  var accum = vec3f(0.0);
  var transm = 1.0;

  for (var i = 0; i < maxSteps; i++) {
    if (any(voxel < vec3i(0)) || any(voxel >= maxBound)) {
      break;
    }
    let cell = grid[idx3(voxel, sx, sy)];
    let kind = cell & 7u;
    let energy = (cell >> 3u) & 31u;
    let medium = (cell >> 8u) & 3u;

    if (kind != 0u && (filters.mask & (1u << kind)) != 0u) {
      let jitter = vec3f(hash31(voxel), hash31(voxel + vec3i(17, 0, 0)), hash31(voxel + vec3i(0, 17, 0)));
      let center = vec3f(voxel) + 0.5 + (jitter - 0.5) * 0.22;
      let radius = radius_for(kind);
      let oc = origin - center;
      let b = dot(oc, dir);
      let c = dot(oc, oc) - radius * radius;
      let disc = b * b - c;
      if (disc >= 0.0) {
        let tHit = -b - sqrt(disc);
        if (tHit > tEnter - 0.01) {
          let hit = origin + dir * tHit;
          let normal = normalize(hit - center);
          var col = base_color(kind, energy);
          col *= 0.92 + 0.16 * hash31(voxel + vec3i(3, 5, 7));
          let ndl = max(dot(normal, light_dir), 0.0);
          let rim = pow(1.0 - max(dot(normal, -dir), 0.0), 2.0) * 0.25;
          var shade = 0.25 + 0.75 * ndl + rim;
          shade *= ao(voxel, sx, sy, sz);
          if (medium == 1u) {
            col = mix(col, vec3f(0.2, 0.45, 0.7), 0.22);
          }
          if (!is_day()) {
            shade *= 0.55;
            col = mix(col, vec3f(0.15, 0.18, 0.35), 0.15);
          }
          let rgb = col * shade;
          // Compose avec ce qui a déjà été accumulé (eau devant).
          let final_col = accum + transm * rgb;
          return vec4f(final_col, 1.0);
        }
      }
    } else if (kind == 0u && medium != 2u) {
      // Case vide terre ou eau : dessine le substrat (fond terrarium).
      let fill = medium_fill(medium, voxel);
      if (fill.a > 0.01) {
        let jitter = vec3f(hash31(voxel), hash31(voxel + vec3i(9, 0, 0)), hash31(voxel + vec3i(0, 9, 0)));
        let center = vec3f(voxel) + 0.5 + (jitter - 0.5) * 0.08;
        let radius = select(0.52, 0.48, medium == 0u);
        let oc = origin - center;
        let b = dot(oc, dir);
        let c = dot(oc, oc) - radius * radius;
        let disc = b * b - c;
        if (disc >= 0.0) {
          let tHit = -b - sqrt(disc);
          if (tHit > tEnter - 0.01) {
            let hit = origin + dir * tHit;
            let normal = normalize(hit - center);
            let ndl = max(dot(normal, light_dir), 0.0);
            var shade = 0.3 + 0.7 * ndl;
            shade *= ao(voxel, sx, sy, sz);
            if (!is_day()) { shade *= 0.5; }
            let rgb = fill.rgb * shade;
            if (medium == 0u) {
              // Terre opaque : stop.
              let final_col = accum + transm * rgb;
              return vec4f(final_col, 1.0);
            }
            // Eau : accumule et continue (translucide).
            accum += transm * rgb * fill.a;
            transm *= (1.0 - fill.a * 0.85);
            if (transm < 0.05) {
              return vec4f(accum, 1.0);
            }
          }
        }
      }
    }

    var axis = 2;
    if (tMax.x < tMax.y && tMax.x < tMax.z) { axis = 0; }
    else if (tMax.y < tMax.z) { axis = 1; }
    voxel[axis] += stepDir[axis];
    tMax[axis] += tDelta[axis];
  }

  let final_col = accum + transm * background.rgb;
  return vec4f(final_col, 1.0);
}
