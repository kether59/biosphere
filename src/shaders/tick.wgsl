struct Params {
  size: u32,
  seed: u32,
  tick: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> current: array<u32>;
@group(0) @binding(2) var<storage, read_write> next: array<u32>;

const EMPTY = 0u;
const PLANT = 1u;
const GROWTH = 20u; // chances sur 1000, par plante voisine

const NEIGHBORS = array<vec3i, 6>(
  vec3i(1, 0, 0), vec3i(-1, 0, 0),
  vec3i(0, 1, 0), vec3i(0, -1, 0),
  vec3i(0, 0, 1), vec3i(0, 0, -1),
);

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn indexOf(p: vec3i) -> u32 {
  let n = i32(params.size);
  return u32(p.x + p.y * n + p.z * n * n);
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = params.size;
  if (any(id >= vec3<u32>(n))) {
    return;
  }
  let position = vec3i(id);
  let index = indexOf(position);
  var value = current[index];

  // Chaque invocation n'écrit que sa propre case : aucun conflit possible.
  if ((value & 7u) == EMPTY) {
    var random = hash(index ^ hash(params.seed + hash(params.tick)));
    for (var i = 0; i < 6; i++) {
      let neighbor = position + NEIGHBORS[i];
      if (any(neighbor < vec3i(0)) || any(neighbor >= vec3i(i32(n)))) {
        continue;
      }
      if ((current[indexOf(neighbor)] & 7u) == PLANT) {
        random = hash(random);
        if (random % 1000u < GROWTH) {
          value = PLANT;
        }
      }
    }
  }
  next[index] = value;
}