// Terrarium rectangulaire : un relief continu (sol), un lac qui remplit les creux, l'air au-dessus.
// Index : x + y * size_x + z * size_x * size_y

struct Params {
  size_x: u32,
  size_y: u32,
  size_z: u32,
  seed: u32,
  // Nombre approximatif d'organismes au départ (plantes + animaux).
  organisms: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grid: array<u32>;
// Caractères et groupe de chaque animal (découpage : sim/genes.ts).
@group(0) @binding(2) var<storage, read_write> genes: array<u32>;

const EMPTY: u32 = 0u;
const PLANT: u32 = 1u;
const HERBIVORE: u32 = 3u;
const CARNIVORE: u32 = 4u;
const OMNIVORE: u32 = 5u;
const BURROWER: u32 = 6u;
const MEDIUM_EARTH: u32 = 0u;
const MEDIUM_WATER: u32 = 1u;
const MEDIUM_AIR: u32 = 2u;

const PLANT_INITIAL_ENERGY: u32 = 10u;

// Relief, en fraction de la hauteur du monde.
const WATER_LEVEL: f32 = 0.34;
const RELIEF: f32 = 0.24;

// Répartition des organismes de départ (le reste : carnivores).
const PLANT_SHARE: f32 = 0.64;
const HERBIVORE_SHARE: f32 = 0.18;
const OMNIVORE_SHARE: f32 = 0.10;
// Fouisseurs, en plus, dans la terre sous les bosquets.
const BURROWER_SHARE: f32 = 0.16;
const BURROWER_START_DEPTH: i32 = 2;
// Part de la surface couverte par les bosquets où démarre la vie.
const GROVE_COVER: f32 = 0.12;

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn cell(kind: u32, energy: u32, medium: u32) -> u32 {
  return kind | (energy << 3u) | (medium << 8u);
}

/// Organisme de départ : jeune ou adulte, d'un âge tiré au hasard pour que toute une
/// génération ne vieillisse pas en même temps. Le premier tick recalcule le stade exact.
fn settler(kind: u32, energy: u32, medium: u32, column: vec2i, adult_age: f32) -> u32 {
  let age = u32(adult_age * 3.0 * random01(column, 24u));
  let stage = select(0u, 1u, f32(age) >= adult_age);
  let value = cell(kind, energy, medium) | (stage << 10u) | (age << 12u);
  if (kind == PLANT) { return value; }
  // Regard dans une direction horizontale au hasard : 2 à 5 dans REACH, cap 0 à 3 (voir cell.ts).
  let heading = u32(random01(column, 25u) * 4.0);
  return value | ((heading + 2u) << 23u) | (heading << 30u);
}

/// Tirage uniforme dans [0, 1) pour une case donnée.
fn random01(p: vec2i, salt: u32) -> f32 {
  let h = hash(bitcast<u32>(p.x) ^ hash(bitcast<u32>(p.y) ^ hash(params.seed + salt)));
  return f32(h >> 8u) / 16777216.0;
}

/// Bruit de valeur 2D lissé, dans [0, 1].
fn noise(p: vec2f, salt: u32) -> f32 {
  let cell_pos = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = random01(cell_pos, salt);
  let b = random01(cell_pos + vec2i(1, 0), salt);
  let c = random01(cell_pos + vec2i(0, 1), salt);
  let d = random01(cell_pos + vec2i(1, 1), salt);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/// Bruit fractal centré sur 0, dans [-1, 1].
fn relief_noise(p: vec2f) -> f32 {
  return (noise(p, 11u) * 0.60 + noise(p * 2.1, 12u) * 0.28 + noise(p * 4.3, 13u) * 0.12) * 2.0 - 1.0;
}

/// Hauteur du sol (nombre de cases de terre) dans la colonne (x, z).
fn ground_height(x: u32, z: u32) -> i32 {
  let p = vec2f(f32(x), f32(z));
  let xf = f32(x) / f32(params.size_x);
  // Le bassin reste côté +X ; le bruit rend la rive sinueuse.
  let slope = 1.0 - smoothstep(0.15, 0.95, xf) * 2.0;
  let raw = slope * 0.62 + relief_noise(p / 58.0) * 0.75 + 0.08;
  // Aplatit le terrain près du niveau de l'eau : berges en pente douce.
  let shaped = raw * smoothstep(-0.25, 0.75, abs(raw));
  let height = (WATER_LEVEL + clamp(shaped, -1.0, 1.2) * RELIEF) * f32(params.size_y);
  return clamp(i32(round(height)), 3, i32(params.size_y) - 8);
}

/// Gènes d'un fondateur : caractères proches de la moyenne, avec de petites différences entre
/// individus. L'instinct de groupe dépend de l'espèce. Un bosquet = un groupe par espèce.
fn founder_genes(kind: u32, column: vec2i) -> u32 {
  var social = 8;
  if (kind == HERBIVORE) { social = 10; }
  if (kind == OMNIVORE) { social = 6; }
  if (kind == BURROWER) { social = 3; }
  var result = 0u;
  for (var i = 0u; i < 4u; i++) {
    let value = select(8, social, i == 2u) + i32(random01(column, 30u + i) * 5.0) - 2;
    result |= u32(clamp(value, 0, 15)) << (i * 4u);
  }
  let clan = u32(random01(column / 12, 40u + kind) * 256.0);
  return result | (clan << 16u);
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let sx = params.size_x;
  let sy = params.size_y;
  if (id.x >= sx || id.y >= sy || id.z >= params.size_z) {
    return;
  }
  let index = id.x + id.y * sx + id.z * sx * sy;
  let y = i32(id.y);
  let ground = ground_height(id.x, id.z);
  let water = i32(round(WATER_LEVEL * f32(sy)));

  var medium = MEDIUM_AIR;
  if (y < ground) {
    medium = MEDIUM_EARTH;
  } else if (y < water) {
    medium = MEDIUM_WATER;
  }
  var value = cell(EMPTY, 0u, medium);

  let column = vec2i(i32(id.x), i32(id.z));
  // Tout ce qui vit démarre posé sur le sol (ou sur le fond du lac), groupé en bosquets :
  // lisible, et les animaux ont à manger.
  if (y == ground && random01(column / 12, 22u) < GROVE_COVER) {
    let density = f32(params.organisms) / f32(sx * params.size_z);
    let pick = random01(column, 23u);
    // Plafond pour les petits mondes : sinon les plantes prendraient toute la place.
    let local = min(density / GROVE_COVER, 0.6);
    if (pick < local * PLANT_SHARE) {
      value = settler(PLANT, PLANT_INITIAL_ENERGY, medium, column, 150.0);
    } else if (pick < local * (PLANT_SHARE + HERBIVORE_SHARE)) {
      value = settler(HERBIVORE, 16u, medium, column, 120.0);
    } else if (pick < local * (PLANT_SHARE + HERBIVORE_SHARE + OMNIVORE_SHARE)) {
      value = settler(OMNIVORE, 20u, medium, column, 160.0);
    } else if (pick < local) {
      value = settler(CARNIVORE, 28u, medium, column, 200.0);
    }
  }

  // Les fouisseurs démarrent sous la terre ferme, là où pousseront les racines.
  if (y == ground - BURROWER_START_DEPTH && ground > water + 1
      && random01(column / 12, 22u) < GROVE_COVER) {
    let density = f32(params.organisms) / f32(sx * params.size_z);
    if (random01(column, 26u) < min(density / GROVE_COVER, 0.6) * BURROWER_SHARE) {
      value = settler(BURROWER, 24u, medium, column, 140.0);
    }
  }

  grid[index] = value;
  let kind = value & 7u;
  genes[index] = select(0u, founder_genes(kind, column), kind >= HERBIVORE);
}
