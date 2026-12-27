struct Params {
  size: u32,
  seed: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grid: array<u32>;

// Hachage PCG : transforme un entier en un autre d'apparence aléatoire.
fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

// Mêmes numéros et même découpage que dans cell.ts.
fn cell(kind: u32, energy: u32) -> u32 {
  return kind | (energy << 3u);
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = params.size;
  if (any(id >= vec3<u32>(n))) {
    return;
  }
  let index = id.x + id.y * n + id.z * n * n;
  let roll = hash(index ^ hash(params.seed)) % 1000u;

  var value = 0u;                      // vide
  if (roll < 50u) {
    value = cell(1u, 0u);              // plante : 5 %
  } else if (roll < 70u) {
    value = cell(2u, 0u);              // nutriment : 2 %
  } else if (roll < 80u) {
    value = cell(3u, 10u);             // végétarien : 1 %
  } else if (roll < 82u) {
    value = cell(4u, 15u);             // carnivore : 0,2 %
  } else if (roll < 112u) {
    value = cell(5u, 0u);              // obstacle : 3 %
  }
  grid[index] = value;
}