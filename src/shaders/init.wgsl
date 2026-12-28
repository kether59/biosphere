struct Params {
  size: u32,
  seed: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grid: array<u32>;

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn cell(kind: u32, energy: u32) -> u32 {
  return kind | (energy << 3u);
}

const PLANT_INITIAL_ENERGY: u32 = 10u;

fn in_sphere(id: vec3u, n: u32) -> bool {
  let c = f32(n) * 0.5;
  let p = vec3f(f32(id.x), f32(id.y), f32(id.z)) + 0.5;
  let r = c - 0.5;
  return distance(p, vec3f(c)) <= r;
}

// Densités très faibles : beaucoup de vide, îlots et essaims lisibles.
// roll sur 100 000 → précision 0,001 %.
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = params.size;
  if (any(id >= vec3<u32>(n))) {
    return;
  }
  let index = id.x + id.y * n + id.z * n * n;

  if (!in_sphere(id, n)) {
    grid[index] = 0u;
    return;
  }

  let roll = hash(index ^ hash(params.seed)) % 100000u;

  var value = 0u;
  if (roll < 80u) {
    // Plantes : 0,08 %
    value = cell(1u, PLANT_INITIAL_ENERGY);
  } else if (roll < 100u) {
    // Nutriments : 0,02 %
    value = cell(2u, 0u);
  } else if (roll < 120u) {
    // Herbivores : 0,02 %
    value = cell(3u, 10u);
  } else if (roll < 125u) {
    // Carnivores : 0,005 %
    value = cell(4u, 15u);
  } else if (roll < 400u) {
    // Obstacles : 0,275 %
    value = cell(5u, 0u);
  }
  grid[index] = value;
}
