// Outils du jardinier : pose quelques organismes autour d'un point, sur des cases libres.
// Une seule invocation, donc les cases sont essayées l'une après l'autre : le nombre posé est
// exact, et rien de ce qui vit déjà là n'est écrasé.
// Index : x + y * size_x + z * size_x * size_y

struct Params {
  size_x: u32,
  size_y: u32,
  size_z: u32,
  seed: u32,
  center_x: i32,
  center_z: i32,
  radius: i32,
  // Nombre d'organismes voulus.
  count: u32,
  kind: u32,
  energy: u32,
  // Âge tiré entre age_min et age_min + age_span ; 0 pour ce qui n'a pas d'âge.
  age_min: u32,
  age_span: u32,
  // Caractère « instinct de groupe » moyen de l'espèce.
  social: i32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grid: array<u32>;
@group(0) @binding(2) var<storage, read_write> genes: array<u32>;
@group(0) @binding(3) var<storage, read_write> placed: u32;

const EMPTY: u32 = 0u;
const HERBIVORE: u32 = 3u;
const BURROWER: u32 = 6u;
const MEDIUM_EARTH: u32 = 0u;
const MEDIUM_WATER: u32 = 1u;
const ADULT: u32 = 1u;
/// Un fouisseur démarre à cette profondeur, comme dans init.wgsl.
const BURROWER_DEPTH: i32 = 2;

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn in_bounds(p: vec3i) -> bool {
  return all(p >= vec3i(0))
    && all(p < vec3i(i32(params.size_x), i32(params.size_y), i32(params.size_z)));
}

fn index_of(p: vec3i) -> u32 {
  return u32(p.x) + (u32(p.y) + u32(p.z) * params.size_y) * params.size_x;
}

fn medium_at(p: vec3i) -> u32 { return (grid[index_of(p)] >> 8u) & 3u; }

/// Première case au-dessus de la terre.
fn surface(x: i32, z: i32) -> i32 {
  var y = i32(params.size_y);
  while (y > 0 && medium_at(vec3i(x, y - 1, z)) != MEDIUM_EARTH) { y--; }
  return y;
}

fn touches_water(p: vec3i) -> bool {
  let around = array<vec3i, 5>(
    vec3i(1, 0, 0), vec3i(-1, 0, 0), vec3i(0, 0, 1), vec3i(0, 0, -1), vec3i(0, 1, 0)
  );
  for (var i = 0; i < 5; i++) {
    let q = p + around[i];
    if (in_bounds(q) && medium_at(q) == MEDIUM_WATER) { return true; }
  }
  return false;
}

/// Quatre caractères proches de la moyenne, et un groupe commun à ceux qu'on pose ensemble.
fn new_genes(salt: u32) -> u32 {
  var result = (hash(params.seed) & 255u) << 16u;
  for (var i = 0u; i < 4u; i++) {
    let value = select(8, params.social, i == 2u) + i32(hash(salt + i + 1u) % 5u) - 2;
    result |= u32(clamp(value, 0, 15)) << (i * 4u);
  }
  return result;
}

@compute @workgroup_size(1)
fn main() {
  let side = 2 * params.radius + 1;
  let total = side * side;
  let start = i32(hash(params.seed ^ 77u) % u32(total));
  var done = 0u;
  for (var k = 0; k < total && done < params.count; k++) {
    // `total` est impair : avancer de 16 en 16 passe une fois et une seule par chaque case.
    let slot = (start + k * 16) % total;
    let offset = vec2i(slot % side, slot / side) - params.radius;
    if (dot(offset, offset) > params.radius * params.radius) { continue; }
    var p = vec3i(params.center_x + offset.x, 0, params.center_z + offset.y);
    if (!in_bounds(p)) { continue; }
    p.y = surface(p.x, p.z);
    if (params.kind == BURROWER) { p.y -= BURROWER_DEPTH; }
    if (!in_bounds(p)) { continue; }
    let index = index_of(p);
    if ((grid[index] & 7u) != EMPTY) { continue; }
    if (params.kind == BURROWER && touches_water(p)) { continue; }

    let salt = hash(params.seed + u32(slot) * 31u);
    var value = params.kind | (params.energy << 3u) | (medium_at(p) << 8u);
    if (params.age_min > 0u) {
      let age = params.age_min + salt % max(params.age_span, 1u);
      value |= (ADULT << 10u) | (age << 12u);
    }
    if (params.kind >= HERBIVORE) {
      // Regard dans une direction horizontale au hasard (voir cell.ts).
      let heading = (salt >> 16u) % 4u;
      value |= ((heading + 2u) << 23u) | (heading << 30u);
      genes[index] = new_genes(salt);
    } else {
      genes[index] = 0u;
    }
    grid[index] = value;
    done++;
  }
  placed = done;
}
