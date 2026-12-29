// Terrarium rectangulaire : strates Y (sol / eau / air), profil type aquarium.
// Index : x + y * size_x + z * size_x * size_y

struct Params {
  size_x: u32,
  size_y: u32,
  size_z: u32,
  seed: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grid: array<u32>;

const PLANT_INITIAL_ENERGY: u32 = 10u;
const MEDIUM_EARTH: u32 = 0u;
const MEDIUM_WATER: u32 = 1u;
const MEDIUM_AIR: u32 = 2u;

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn cell(kind: u32, energy: u32, medium: u32) -> u32 {
  return kind | (energy << 3u) | (medium << 8u);
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let sx = params.size_x;
  let sy = params.size_y;
  let sz = params.size_z;
  if (id.x >= sx || id.y >= sy || id.z >= sz) {
    return;
  }
  let index = id.x + id.y * sx + id.z * sx * sy;
  let h = hash(index ^ hash(params.seed));
  let roll = h % 100000u;

  let yf = f32(id.y) / f32(sy);
  let xf = f32(id.x) / f32(sx);
  // Bassin d'eau côté +X (comme un vrai terrarium coupé).
  let water_side = xf > 0.52;

  // --- Profil strates (type coupe terrarium) ---
  // 0–18 % : substrat compact (terre) ; côté eau = galets / fond.
  // 18–32 % : transition surface / rive.
  // 32–42 % : eau libre côté bassin, terre/air côté terre.
  // > 42 %  : air uniquement.
  var medium = MEDIUM_AIR;
  if (yf < 0.18) {
    if (water_side) {
      medium = select(MEDIUM_EARTH, MEDIUM_WATER, (h >> 8u) % 100u < 35u);
    } else {
      medium = MEDIUM_EARTH;
    }
  } else if (yf < 0.32) {
    if (water_side) {
      medium = select(MEDIUM_WATER, MEDIUM_EARTH, (h >> 8u) % 100u < 70u);
    } else {
      // Rive / pente terre
      let r = (h >> 8u) % 100u;
      if (r < 70u) { medium = MEDIUM_EARTH; }
      else if (r < 82u) { medium = MEDIUM_WATER; }
      else { medium = MEDIUM_AIR; }
    }
  } else if (yf < 0.42) {
    if (water_side && (h >> 8u) % 100u < 85u) {
      medium = MEDIUM_WATER;
    } else if (!water_side && (h >> 8u) % 100u < 8u) {
      medium = MEDIUM_EARTH; // quelques buttes
    } else {
      medium = MEDIUM_AIR;
    }
  } else {
    medium = MEDIUM_AIR;
  }

  var value = cell(0u, 0u, medium);

  // Organismes : jamais en suspension pure dans l'air (sauf nutriments rares qui tombent).
  if (medium == MEDIUM_EARTH) {
    if (roll < 90u) {
      value = cell(1u, PLANT_INITIAL_ENERGY, medium); // plantes au sol
    } else if (roll < 110u) {
      value = cell(2u, 0u, medium);
    } else if (roll < 130u) {
      value = cell(3u, 14u, medium);
    } else if (roll < 142u) {
      value = cell(4u, 28u, medium);
    } else if (roll < 280u) {
      value = cell(5u, 0u, medium); // galets / roches
    }
  } else if (medium == MEDIUM_WATER) {
    if (roll < 25u) {
      value = cell(1u, PLANT_INITIAL_ENERGY, medium); // plantes aquatiques
    } else if (roll < 40u) {
      value = cell(2u, 0u, medium);
    } else if (roll < 55u) {
      value = cell(3u, 12u, medium);
    } else if (roll < 100u) {
      value = cell(5u, 0u, medium);
    }
  } else {
    // Air : quasi vide au spawn (pas de plantes flottantes).
    if (roll < 4u) {
      value = cell(2u, 0u, medium); // nutriment qui tombera
    }
  }

  grid[index] = value;
}
