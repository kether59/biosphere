// Terrarium rectangulaire : terre / eau / air, gravité −Y, jour/nuit.
// Chaque invocation n'écrit que sa propre case.
// Index : x + y * size_x + z * size_x * size_y

struct Params {
  size_x: u32,
  size_y: u32,
  size_z: u32,
  seed: u32,
  tick: u32,
  _pad0: u32,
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
  gravity_chance: u32,
  day_length: u32,
  day_percent: u32,
  night_growth_percent: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> current: array<u32>;
@group(0) @binding(2) var<storage, read_write> next: array<u32>;

const EMPTY: u32 = 0u;
const PLANT: u32 = 1u;
const NUTRIENT: u32 = 2u;
const HERBIVORE: u32 = 3u;
const CARNIVORE: u32 = 4u;
const OBSTACLE: u32 = 5u;
const MAX_ENERGY: u32 = 31u;
const MEDIUM_EARTH: u32 = 0u;
const MEDIUM_WATER: u32 = 1u;
const MEDIUM_AIR: u32 = 2u;

// Ordre : haut d'abord, puis côtés, puis bas — favorise pousse latérale / verticale.
const NEIGHBORS = array<vec3i, 6>(
  vec3i(0, 1, 0),
  vec3i(1, 0, 0), vec3i(-1, 0, 0),
  vec3i(0, 0, 1), vec3i(0, 0, -1),
  vec3i(0, -1, 0),
);
const DOWN: vec3i = vec3i(0, -1, 0);

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn cell_kind(v: u32) -> u32 { return v & 7u; }
fn cell_energy(v: u32) -> u32 { return (v >> 3u) & MAX_ENERGY; }
fn cell_medium(v: u32) -> u32 { return (v >> 8u) & 3u; }

fn make_cell(kind: u32, energy: u32, medium: u32) -> u32 {
  return kind | (min(energy, MAX_ENERGY) << 3u) | ((medium & 3u) << 8u);
}

fn index_of(p: vec3i) -> u32 {
  let sx = i32(params.size_x);
  let sy = i32(params.size_y);
  return u32(p.x + p.y * sx + p.z * sx * sy);
}

fn in_bounds(p: vec3i) -> bool {
  return p.x >= 0 && p.y >= 0 && p.z >= 0
      && p.x < i32(params.size_x)
      && p.y < i32(params.size_y)
      && p.z < i32(params.size_z);
}

fn rng(pos: vec3i, salt: u32) -> u32 {
  return hash(index_of(pos) ^ hash(params.seed + hash(params.tick + salt)));
}

fn is_day() -> bool {
  let len = max(params.day_length, 1u);
  let phase = params.tick % len;
  let day_ticks = len * min(params.day_percent, 100u) / 100u;
  return phase < max(day_ticks, 1u);
}

fn effective_growth() -> u32 {
  if (is_day()) { return params.growth_chance; }
  return params.growth_chance * min(params.night_growth_percent, 100u) / 100u;
}

fn energy_after_cost(raw: u32) -> u32 {
  var e = cell_energy(raw);
  let period = max(params.energy_cost_period, 1u);
  if (params.tick % period == 0u && e > 0u) { e -= 1u; }
  return e;
}

fn animal_ok_medium(medium: u32) -> bool {
  return medium == MEDIUM_EARTH || medium == MEDIUM_WATER;
}

// Une case vide peut accueillir une plante si :
// - milieu terre ou eau, ou
// - air mais supporté par dessous (plante / obstacle / terre / eau non vide structurel).
fn can_grow_plant_here(pos: vec3i, medium: u32) -> bool {
  if (medium == MEDIUM_EARTH || medium == MEDIUM_WATER) {
    return true;
  }
  // Air : uniquement si appui vertical (grimpantes / piles).
  let below = pos + DOWN;
  if (!in_bounds(below)) { return false; }
  let bv = current[index_of(below)];
  let bk = cell_kind(bv);
  let bm = cell_medium(bv);
  if (bk == PLANT || bk == OBSTACLE) { return true; }
  if (bk == EMPTY && (bm == MEDIUM_EARTH || bm == MEDIUM_WATER)) { return true; }
  return false;
}

fn food_dir(pos: vec3i) -> i32 {
  for (var i = 0; i < 6; i++) {
    let npos = pos + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    let k = cell_kind(current[index_of(npos)]);
    if (k == PLANT || k == NUTRIENT) { return i; }
  }
  return -1;
}

fn prey_dir(pos: vec3i) -> i32 {
  for (var i = 0; i < 6; i++) {
    let npos = pos + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) == HERBIVORE) { return i; }
  }
  return -1;
}

fn empty_dir(pos: vec3i, salt: u32, for_animal: bool) -> i32 {
  var candidates: array<i32, 6>;
  var count = 0;
  for (var i = 0; i < 6; i++) {
    let npos = pos + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    let nv = current[index_of(npos)];
    if (cell_kind(nv) != EMPTY) { continue; }
    if (for_animal && !animal_ok_medium(cell_medium(nv))) { continue; }
    candidates[count] = i;
    count += 1;
  }
  if (count == 0) { return -1; }
  return candidates[i32(rng(pos, salt) % u32(count))];
}

fn herb_intends_move(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != HERBIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u) { return false; }
  if (food_dir(src) >= 0) { return false; }
  if (energy >= params.herb_repro && empty_dir(src, 1u, true) >= 0) { return false; }
  let dir = empty_dir(src, 2u, true);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn herb_wants_repro(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != HERBIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u || energy < params.herb_repro) { return false; }
  if (food_dir(src) >= 0) { return false; }
  let dir = empty_dir(src, 1u, true);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn carn_intends_move(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != CARNIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u) { return false; }
  if (prey_dir(src) >= 0) { return false; }
  // Sous le seuil de conversion, on ne se déplace plus en chasseur (voir conversion).
  if (energy < 8u) { return false; }
  if (energy >= params.carn_repro && empty_dir(src, 3u, true) >= 0) { return false; }
  let dir = empty_dir(src, 4u, true);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn carn_wants_repro(src: vec3i, dst: vec3i) -> bool {
  let value = current[index_of(src)];
  if (cell_kind(value) != CARNIVORE) { return false; }
  let energy = energy_after_cost(value);
  if (energy == 0u || energy < params.carn_repro) { return false; }
  if (prey_dir(src) >= 0) { return false; }
  let dir = empty_dir(src, 3u, true);
  if (dir < 0) { return false; }
  return all(src + NEIGHBORS[dir] == dst);
}

fn carn_wants_move(src: vec3i, dst: vec3i) -> bool {
  if (!carn_intends_move(src, dst)) { return false; }
  for (var i = 0; i < 6; i++) {
    let npos = dst + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    if (carn_intends_move(npos, dst)) { return all(npos == src); }
  }
  return false;
}

fn herb_wants_move(src: vec3i, dst: vec3i) -> bool {
  if (!herb_intends_move(src, dst)) { return false; }
  for (var i = 0; i < 6; i++) {
    let npos = dst + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    if (carn_intends_move(npos, dst)) { return false; }
  }
  for (var i = 0; i < 6; i++) {
    let npos = dst + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    if (herb_intends_move(npos, dst)) { return all(npos == src); }
  }
  return false;
}

fn plant_bite_count(food_pos: vec3i) -> u32 {
  var count = 0u;
  for (var i = 0; i < 6; i++) {
    let npos = food_pos + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    let nk = cell_kind(current[index_of(npos)]);
    // Herbivores + carnivores convertis (qui mangent encore des plantes).
    if (nk != HERBIVORE) { continue; }
    if (energy_after_cost(current[index_of(npos)]) == 0u) { continue; }
    if (food_dir(npos) == (i ^ 1)) { count += 1u; }
  }
  // Note: i^1 n'est plus l'opposé exact avec le nouvel ordre NEIGHBORS.
  // On re-vérifie directionnellement via food_dir égalité inverse.
  return count;
}

fn plant_bite_count_fixed(food_pos: vec3i) -> u32 {
  var count = 0u;
  for (var i = 0; i < 6; i++) {
    let npos = food_pos + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) != HERBIVORE) { continue; }
    if (energy_after_cost(current[index_of(npos)]) == 0u) { continue; }
    // L'herbivore choisit-il bien cette case comme nourriture ?
    if (food_dir(npos) >= 0 && all(npos + NEIGHBORS[food_dir(npos)] == food_pos)) {
      count += 1u;
    }
  }
  return count;
}

fn predator_count(prey_pos: vec3i) -> u32 {
  var count = 0u;
  for (var i = 0; i < 6; i++) {
    let npos = prey_pos + NEIGHBORS[i];
    if (!in_bounds(npos)) { continue; }
    if (cell_kind(current[index_of(npos)]) != CARNIVORE) { continue; }
    if (energy_after_cost(current[index_of(npos)]) == 0u) { continue; }
    if (prey_dir(npos) >= 0 && all(npos + NEIGHBORS[prey_dir(npos)] == prey_pos)) {
      count += 1u;
    }
  }
  return count;
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= params.size_x || id.y >= params.size_y || id.z >= params.size_z) { return; }
  let position = vec3i(id);
  let index = index_of(position);
  let value = current[index];
  let kind = cell_kind(value);
  let medium = cell_medium(value);

  if (kind == OBSTACLE) {
    next[index] = value;
    return;
  }

  if (kind == PLANT) {
    let bites = plant_bite_count_fixed(position);
    if (bites == 0u) { next[index] = value; return; }
    let loss = bites * max(params.plant_bite_loss, 1u);
    let energy = cell_energy(value);
    if (loss >= energy) { next[index] = make_cell(EMPTY, 0u, medium); }
    else { next[index] = make_cell(PLANT, energy - loss, medium); }
    return;
  }

  if (kind == NUTRIENT) {
    if (plant_bite_count_fixed(position) > 0u) {
      next[index] = make_cell(EMPTY, 0u, medium);
      return;
    }
    let below = position + DOWN;
    if (in_bounds(below) && cell_kind(current[index_of(below)]) == EMPTY) {
      if ((medium == MEDIUM_AIR || medium == MEDIUM_WATER)
          && rng(position, 9u) % 1000u < max(params.gravity_chance, 1u)) {
        next[index] = make_cell(EMPTY, 0u, medium);
        return;
      }
    }
    let age = cell_energy(value) + 1u;
    // Nutriment → plante seulement si le support le permet (pas de flottaison).
    if (age >= max(params.nutrient_to_plant, 1u) && can_grow_plant_here(position, medium)) {
      next[index] = make_cell(PLANT, max(params.plant_initial, 1u), medium);
    } else if (age >= max(params.nutrient_to_plant, 1u)) {
      // Trop vieux sans support : reste nutriment (ou disparaît doucement).
      next[index] = make_cell(NUTRIENT, min(age, MAX_ENERGY), medium);
    } else {
      next[index] = make_cell(NUTRIENT, age, medium);
    }
    return;
  }

  if (kind == HERBIVORE) {
    if (predator_count(position) > 0u) {
      next[index] = make_cell(EMPTY, 0u, medium);
      return;
    }
    var energy = energy_after_cost(value);
    if (energy == 0u) {
      next[index] = make_cell(NUTRIENT, 0u, medium);
      return;
    }
    let below = position + DOWN;
    if (medium == MEDIUM_AIR && in_bounds(below) && cell_kind(current[index_of(below)]) == EMPTY) {
      if (rng(position, 10u) % 1000u < max(params.gravity_chance, 1u)) {
        next[index] = make_cell(EMPTY, 0u, medium);
        return;
      }
    }
    let fdir = food_dir(position);
    if (fdir >= 0) {
      let food_kind = cell_kind(current[index_of(position + NEIGHBORS[fdir])]);
      let gain = select(params.gain_nutrient, params.gain_plant, food_kind == PLANT);
      energy = min(energy + gain, MAX_ENERGY);
      next[index] = make_cell(HERBIVORE, energy, medium);
      return;
    }
    if (energy >= params.herb_repro) {
      let rdir = empty_dir(position, 1u, true);
      if (rdir >= 0) {
        next[index] = make_cell(HERBIVORE, energy - energy / 2u, medium);
        return;
      }
    }
    let mdir = empty_dir(position, 2u, true);
    if (mdir >= 0) {
      let dst = position + NEIGHBORS[mdir];
      if (herb_wants_move(position, dst)) {
        next[index] = make_cell(EMPTY, 0u, medium);
        return;
      }
    }
    next[index] = make_cell(HERBIVORE, energy, medium);
    return;
  }

  if (kind == CARNIVORE) {
    var energy = energy_after_cost(value);
    if (energy == 0u) {
      next[index] = make_cell(NUTRIENT, 0u, medium);
      return;
    }
    let below = position + DOWN;
    if (medium == MEDIUM_AIR && in_bounds(below) && cell_kind(current[index_of(below)]) == EMPTY) {
      if (rng(position, 11u) % 1000u < max(params.gravity_chance, 1u)) {
        next[index] = make_cell(EMPTY, 0u, medium);
        return;
      }
    }
    let pdir = prey_dir(position);
    if (pdir >= 0) {
      energy = min(energy + max(params.gain_prey, 1u), MAX_ENERGY);
      next[index] = make_cell(CARNIVORE, energy, medium);
      return;
    }

    // Survie : plus de proie + énergie faible → devient herbivore.
    if (energy < 8u) {
      next[index] = make_cell(HERBIVORE, max(energy, 4u), medium);
      return;
    }

    if (energy >= params.carn_repro) {
      let rdir = empty_dir(position, 3u, true);
      if (rdir >= 0) {
        next[index] = make_cell(CARNIVORE, energy - energy / 2u, medium);
        return;
      }
    }
    let mdir = empty_dir(position, 4u, true);
    if (mdir >= 0) {
      let dst = position + NEIGHBORS[mdir];
      if (carn_wants_move(position, dst)) {
        next[index] = make_cell(EMPTY, 0u, medium);
        return;
      }
    }
    next[index] = make_cell(CARNIVORE, energy, medium);
    return;
  }

  if (kind == EMPTY) {
    let above = position + vec3i(0, 1, 0);
    if (in_bounds(above)) {
      let av = current[index_of(above)];
      let ak = cell_kind(av);
      let am = cell_medium(av);
      var falling = false;
      if (ak == NUTRIENT && (am == MEDIUM_AIR || am == MEDIUM_WATER)) {
        falling = rng(above, 9u) % 1000u < max(params.gravity_chance, 1u);
      } else if ((ak == HERBIVORE || ak == CARNIVORE) && am == MEDIUM_AIR) {
        falling = rng(above, 10u) % 1000u < max(params.gravity_chance, 1u);
      }
      if (falling) {
        let e = select(cell_energy(av), energy_after_cost(av), ak != NUTRIENT);
        next[index] = make_cell(ak, e, medium);
        return;
      }
    }

    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_bounds(npos)) { continue; }
      if (carn_wants_move(npos, position)) {
        next[index] = make_cell(CARNIVORE, energy_after_cost(current[index_of(npos)]), medium);
        return;
      }
    }
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_bounds(npos)) { continue; }
      if (carn_wants_repro(npos, position)) {
        let e = energy_after_cost(current[index_of(npos)]);
        next[index] = make_cell(CARNIVORE, e / 2u, medium);
        return;
      }
    }
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_bounds(npos)) { continue; }
      if (herb_wants_move(npos, position)) {
        next[index] = make_cell(HERBIVORE, energy_after_cost(current[index_of(npos)]), medium);
        return;
      }
    }
    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_bounds(npos)) { continue; }
      if (herb_wants_repro(npos, position)) {
        let e = energy_after_cost(current[index_of(npos)]);
        next[index] = make_cell(HERBIVORE, e / 2u, medium);
        return;
      }
    }

    // Pousse : uniquement si support OK, priorité haut + côtés (ordre NEIGHBORS).
    if (can_grow_plant_here(position, medium)) {
      var random = rng(position, 0u);
      let growth = effective_growth();
      // Neighbors 0..4 = haut + côtés ; 5 = bas (moins favorisé pour coloniser l'air).
      for (var i = 0; i < 6; i++) {
        let npos = position + NEIGHBORS[i];
        if (!in_bounds(npos)) { continue; }
        if (cell_kind(current[index_of(npos)]) != PLANT) { continue; }
        // Croissance vers le bas dans l'air : proba réduite.
        var chance = growth;
        if (i == 5 && medium == MEDIUM_AIR) {
          chance = growth / 4u;
        }
        random = hash(random);
        if (random % 1000u < max(chance, 1u)) {
          next[index] = make_cell(PLANT, max(params.plant_initial, 1u), medium);
          return;
        }
      }
    }

    for (var i = 0; i < 6; i++) {
      let npos = position + NEIGHBORS[i];
      if (!in_bounds(npos)) { continue; }
      let nv = current[index_of(npos)];
      let k = cell_kind(nv);
      if (k != HERBIVORE && k != CARNIVORE) { continue; }
      if (energy_after_cost(nv) == 0u) {
        let random = hash(rng(position, 7u) + u32(i));
        if (random % 1000u < 400u) {
          next[index] = make_cell(NUTRIENT, 0u, medium);
          return;
        }
      }
    }

    next[index] = make_cell(EMPTY, 0u, medium);
    return;
  }

  next[index] = value;
}
