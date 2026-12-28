// Tick de simulation : plantes, herbivores, carnivores.
// Chaque invocation n'écrit que sa propre case (pas de conflit d'écriture).
// Les paramètres tunables viennent du uniform `params` (panneau de règles).

struct Params {
  size: u32,
  seed: u32,
  tick: u32,
  _pad0: u32,
  // Règles (voir rules.ts / packRules)
  growth_chance: u32,
  plant_initial: u32,
  plant_bite_loss: u32,
  gain_plant: u32,
  gain_nutrient: u32,
  herb_repro: u32,
  energy_cost_period: u32,
  nutrient_to_plant: u32,
  gain_prey: u32,
  carn_repro: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> current: array<u32>;
@group(0) @binding(2) var<storage, read_write> next: array<u32>;

const EMPTY: u32     = 0u;
const PLANT: u32     = 1u;
const NUTRIENT: u32  = 2u;
const HERBIVORE: u32 = 3u;
const CARNIVORE: u32 = 4u;
const OBSTACLE: u32  = 5u;
const MAX_ENERGY: u32 = 31u;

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

fn cell_kind(v: u32) -> u32 { return v & 7u; }
fn cell_energy(v: u32) -> u32 { return (v >> 3u) & MAX_ENERGY; }
fn make_cell(kind: u32, energy: u32) -> u32 {
  return kind | (min(energy, MAX_ENERGY) << 3u);
}

fn index_of(p: vec3i) -> u32 {
  let n = i32(params.size);
  return u32(p.x + p.y * n + p.z * n * n);
}

fn in_bounds(p: vec3i) -> bool {
  let n = i32(params.size);
  return all(p >= vec3i(0)) && all(p < vec3i(n));
}

fn in_sphere(p: vec3i) -> bool {
  if (!in_bounds(p)) { return false; }
  let c = f32(params.size) * 0.5;
  let r = c - 0.5;
  let center = vec3f(f32(p.x), f32(p.y), f32(p.z)) + 0.5;
  return distance(center, vec3f(c)) <= r;
}

fn rng(pos: vec3i, salt: u32) -> u32 {
  let idx = index_of(pos);
  return hash(idx ^ hash(params.seed + hash(params.tick + salt)));
}

fn energy_after_cost(raw: u32) -> u32 {
  var e = cell_energy(raw);
  let period = max(params.energy_cost_period, 1u);
  if (params.tick % period == 0u && e > 0u) {
    e -= 1u;
  }
  return e;
}

// Nourriture herbivore : plante ou nutriment.
fn food_dir(pos: vec3i) -> i32 {
  for (var i = 0; i < 6; i++) {
    let npos = pos + NEIGHBORS[i];
    if (!in_sphere(npos)) { continue; }
    let k = cell_kind(current[index_of(npos)]);
    if (k == PLANT || k == NUTRIENT) { return i; }
  }
  return -1;
}

// Proie carnivore : herbivore.
fn prey_dir(pos: vec3i) -> i32 {
  for (var i = 0; i < 6; i++) {
    let npos = pos + NEIGHBORS[i];
    if (!in_sphere(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) == HERBIVORE) { return i; }
  }
  return -1;
}

fn empty_dir(pos: vec3i, salt: u32) -> i32 {
  var candidates: array<i32, 6>;
  var count = 0;
  for (var i = 0; i < 6; i++) {
    let npos = pos + NEIGHBORS[i];
    if (!in_sphere(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) == EMPTY) {
      candidates[count] = i;
      count += 1;
    }
  }
  if (count == 0) { return -1; }
  return candidates[i32(rng(pos, salt) % u32(count))];
}

// --- Décisions herbivore ---

fn herb_wants_move(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != HERBIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u) { return false; }
  if (food_dir(src) >= 0) { return false; }
  if (energy >= params.herb_repro && empty_dir(src, 1u) >= 0) { return false; }
  let dir = empty_dir(src, 2u);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn herb_wants_repro(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != HERBIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u || energy < params.herb_repro) { return false; }
  if (food_dir(src) >= 0) { return false; }
  let dir = empty_dir(src, 1u);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

// --- Décisions carnivore ---

fn carn_wants_move(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != CARNIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u) { return false; }
  if (prey_dir(src) >= 0) { return false; }
  if (energy >= params.carn_repro && empty_dir(src, 3u) >= 0) { return false; }
  let dir = empty_dir(src, 4u);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn carn_wants_repro(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != CARNIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u || energy < params.carn_repro) { return false; }
  if (prey_dir(src) >= 0) { return false; }
  let dir = empty_dir(src, 3u);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn plant_bite_count(food_pos: vec3i) -> u32 {
  var count = 0u;
  for (var i = 0; i < 6; i++) {
    let npos = food_pos + NEIGHBORS[i];
    if (!in_sphere(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) != HERBIVORE) { continue; }
    if (energy_after_cost(current[index_of(npos)]) == 0u) { continue; }
    if (food_dir(npos) == (i ^ 1)) { count += 1u; }
  }
  return count;
}

fn nutrient_eaten(food_pos: vec3i) -> bool {
  return plant_bite_count(food_pos) > 0u;
}

// Nombre de carnivores qui ciblent cet herbivore comme proie.
fn predator_count(prey_pos: vec3i) -> u32 {
  var count = 0u;
  for (var i = 0; i < 6; i++) {
    let npos = prey_pos + NEIGHBORS[i];
    if (!in_sphere(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) != CARNIVORE) { continue; }
    if (energy_after_cost(current[index_of(npos)]) == 0u) { continue; }
    if (prey_dir(npos) == (i ^ 1)) { count += 1u; }
  }
  return count;
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = params.size;
  if (any(id >= vec3<u32>(n))) { return; }
  let position = vec3i(id);
  let index = index_of(position);
  let value = current[index];
  let kind = cell_kind(value);

  if (kind == OBSTACLE) {
    next[index] = value;
    return;
  }

  // ----- Plante -----
  if (kind == PLANT) {
    let bites = plant_bite_count(position);
    if (bites == 0u) {
      next[index] = value;
      return;
    }
    let loss = bites * max(params.plant_bite_loss, 1u);
    let energy = cell_energy(value);
    if (loss >= energy) {
      next[index] = EMPTY;
    } else {
      next[index] = make_cell(PLANT, energy - loss);
    }
    return;
  }

  // ----- Nutriment -----
  if (kind == NUTRIENT) {
    if (nutrient_eaten(position)) {
      next[index] = EMPTY;
      return;
    }
    let age = cell_energy(value) + 1u;
    if (age >= max(params.nutrient_to_plant, 1u)) {
      next[index] = make_cell(PLANT, max(params.plant_initial, 1u));
    } else {
      next[index] = make_cell(NUTRIENT, age);
    }
    return;
  }

  // ----- Herbivore -----
  if (kind == HERBIVORE) {
    // Mangé par un carnivore → case vide (le prédateur gagne l'énergie de son côté).
    if (predator_count(position) > 0u) {
      next[index] = EMPTY;
      return;
    }

    var energy = energy_after_cost(value);
    if (energy == 0u) {
      next[index] = make_cell(NUTRIENT, 0u);
      return;
    }

    let fdir = food_dir(position);
    if (fdir >= 0) {
      let food_kind = cell_kind(current[index_of(position + NEIGHBORS[fdir])]);
      let gain = select(params.gain_nutrient, params.gain_plant, food_kind == PLANT);
      energy = min(energy + gain, MAX_ENERGY);
      next[index] = make_cell(HERBIVORE, energy);
      return;
    }

    if (energy >= params.herb_repro) {
      let rdir = empty_dir(position, 1u);
      if (rdir >= 0) {
        let child_energy = energy / 2u;
        next[index] = make_cell(HERBIVORE, energy - child_energy);
        return;
      }
    }

    let mdir = empty_dir(position, 2u);
    if (mdir >= 0) {
      next[index] = EMPTY;
      return;
    }

    next[index] = make_cell(HERBIVORE, energy);
    return;
  }

  // ----- Carnivore -----
  if (kind == CARNIVORE) {
    var energy = energy_after_cost(value);
    if (energy == 0u) {
      next[index] = make_cell(NUTRIENT, 0u);
      return;
    }

    // Manger un herbivore adjacent.
    let pdir = prey_dir(position);
    if (pdir >= 0) {
      energy = min(energy + params.gain_prey, MAX_ENERGY);
      next[index] = make_cell(CARNIVORE, energy);
      return;
    }

    if (energy >= params.carn_repro) {
      let rdir = empty_dir(position, 3u);
      if (rdir >= 0) {
        let child_energy = energy / 2u;
        next[index] = make_cell(CARNIVORE, energy - child_energy);
        return;
      }
    }

    let mdir = empty_dir(position, 4u);
    if (mdir >= 0) {
      next[index] = EMPTY;
      return;
    }

    next[index] = make_cell(CARNIVORE, energy);
    return;
  }

  // ----- Case vide -----
  if (kind == EMPTY) {
    if (!in_sphere(position)) {
      next[index] = EMPTY;
      return;
    }

    // Carnivore qui se déplace ici.
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_sphere(npos)) { continue; }
      if (carn_wants_move(npos, position)) {
        next[index] = make_cell(CARNIVORE, energy_after_cost(current[index_of(npos)]));
        return;
      }
    }

    // Carnivore qui se reproduit ici.
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_sphere(npos)) { continue; }
      if (carn_wants_repro(npos, position)) {
        let e = energy_after_cost(current[index_of(npos)]);
        next[index] = make_cell(CARNIVORE, e / 2u);
        return;
      }
    }

    // Herbivore qui se déplace ici.
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_sphere(npos)) { continue; }
      if (herb_wants_move(npos, position)) {
        next[index] = make_cell(HERBIVORE, energy_after_cost(current[index_of(npos)]));
        return;
      }
    }

    // Herbivore qui se reproduit ici.
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_sphere(npos)) { continue; }
      if (herb_wants_repro(npos, position)) {
        let e = energy_after_cost(current[index_of(npos)]);
        next[index] = make_cell(HERBIVORE, e / 2u);
        return;
      }
    }

    // Croissance des plantes.
    var random = rng(position, 0u);
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_sphere(npos)) { continue; }
      if (cell_kind(current[index_of(npos)]) == PLANT) {
        random = hash(random);
        if (random % 1000u < params.growth_chance) {
          next[index] = make_cell(PLANT, max(params.plant_initial, 1u));
          return;
        }
      }
    }

    // Dépôt de nutriment après mort voisine.
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_sphere(npos)) { continue; }
      let nv = current[index_of(npos)];
      let k = cell_kind(nv);
      if (k != HERBIVORE && k != CARNIVORE) { continue; }
      if (energy_after_cost(nv) == 0u) {
        random = hash(random);
        if (random % 1000u < 400u) {
          next[index] = make_cell(NUTRIENT, 0u);
          return;
        }
      }
    }

    next[index] = EMPTY;
    return;
  }

  next[index] = value;
}
