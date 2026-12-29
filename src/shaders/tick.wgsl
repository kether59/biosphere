// Terrarium rectangulaire : terre / eau / air, gravité −Y, jour/nuit.
// Un tick = 3 passes sur la grille, chaque invocation n'écrivant que sa propre case :
//   1. `carnivores` : chaque carnivore note son intention ;
//   2. `herbivores` : chaque herbivore note la sienne (il sait s'il est chassé) ;
//   3. `resolve`    : chaque case calcule son prochain état à partir des intentions.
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
  root_depth: u32,
  max_height: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> current: array<u32>;
@group(0) @binding(2) var<storage, read_write> next: array<u32>;
// Intention des animaux : bits 0-2 action, bits 3-6 direction dans REACH.
// N'a de sens que pour une case occupée par un animal.
@group(0) @binding(3) var<storage, read_write> intents: array<u32>;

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

const UP: vec3i = vec3i(0, 1, 0);
const DOWN: vec3i = vec3i(0, -1, 0);
const NEIGHBORS = array<vec3i, 6>(
  vec3i(0, 1, 0),
  vec3i(1, 0, 0), vec3i(-1, 0, 0),
  vec3i(0, 0, 1), vec3i(0, 0, -1),
  vec3i(0, -1, 0),
);

// Voisinage des animaux : haut, bas, et chaque côté à plat, une marche plus haut
// ou une marche plus bas. Sans les marches, ils resteraient bloqués sur leur palier.
// L'opposé de chaque direction est aussi dans la liste.
const REACH_COUNT: i32 = 14;
const REACH = array<vec3i, 14>(
  vec3i(0, 1, 0), vec3i(0, -1, 0),
  vec3i(1, 0, 0), vec3i(-1, 0, 0), vec3i(0, 0, 1), vec3i(0, 0, -1),
  vec3i(1, 1, 0), vec3i(-1, 1, 0), vec3i(0, 1, 1), vec3i(0, 1, -1),
  vec3i(1, -1, 0), vec3i(-1, -1, 0), vec3i(0, -1, 1), vec3i(0, -1, -1),
);

// Ce qu'un animal décide de faire pendant ce tick.
const ACT_STAY: u32 = 0u;
const ACT_DIE: u32 = 1u;
const ACT_EATEN: u32 = 2u;
const ACT_FALL: u32 = 3u;
const ACT_EAT: u32 = 4u;
const ACT_CONVERT: u32 = 5u;
const ACT_REPRO: u32 = 6u;
const ACT_MOVE: u32 = 7u;

const NO_DIR: i32 = -1;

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

fn load(p: vec3i) -> u32 { return current[index_of(p)]; }

/// Sol sur lequel on peut se tenir : terre (même traversée de racines) ou rocher.
fn is_ground(p: vec3i) -> bool {
  if (!in_bounds(p)) { return false; }
  let v = load(p);
  return cell_medium(v) == MEDIUM_EARTH || cell_kind(v) == OBSTACLE;
}

/// Case vide où l'on peut tomber : jamais dans la terre.
fn is_open(p: vec3i) -> bool {
  if (!in_bounds(p)) { return false; }
  let v = load(p);
  return cell_kind(v) == EMPTY && cell_medium(v) != MEDIUM_EARTH;
}

/// Case où un animal peut aller : à la surface du sol, ou en nageant dans l'eau.
fn is_walkable(p: vec3i) -> bool {
  if (!is_open(p)) { return false; }
  return cell_medium(load(p)) == MEDIUM_WATER || is_ground(p + DOWN);
}

// --- Plantes -----------------------------------------------------------------

/// La case de terre est-elle à moins de `root_depth` cases de la surface ?
fn in_root_zone(p: vec3i) -> bool {
  for (var k = 1; k <= i32(params.root_depth); k++) {
    let above = p + UP * k;
    if (!in_bounds(above)) { return false; }
    if (cell_medium(load(above)) != MEDIUM_EARTH) { return true; }
  }
  return false;
}

/// Une plante tient-elle ici ? Tige : sur le sol ou sur une autre tige du même milieu
/// (une plante aquatique ne sort pas de l'eau). Racine : sous une plante, près de la surface.
fn plant_supported(p: vec3i, medium: u32) -> bool {
  if (medium == MEDIUM_EARTH) {
    return in_bounds(p + UP) && cell_kind(load(p + UP)) == PLANT && in_root_zone(p);
  }
  if (is_ground(p + DOWN)) { return true; }
  if (!in_bounds(p + DOWN)) { return false; }
  let below = load(p + DOWN);
  return cell_kind(below) == PLANT && cell_medium(below) == medium;
}

fn is_plant(p: vec3i) -> bool {
  return in_bounds(p) && cell_kind(load(p)) == PLANT;
}

/// La tige peut-elle encore monter jusqu'à `p` ? La limite varie un peu d'une colonne
/// à l'autre, pour que les bosquets n'aient pas un sommet plat.
fn below_max_height(p: vec3i) -> bool {
  let tallest = max(params.max_height, 1u);
  let column = hash(u32(p.x) ^ hash(u32(p.z) ^ params.seed));
  let limit = i32(tallest - column % (tallest / 2u + 1u));
  for (var k = 1; k <= limit; k++) {
    if (!is_stem(p + DOWN * k)) { return true; }
  }
  return false;
}

/// Une plante gagne-t-elle cette case vide pendant ce tick ?
fn plant_grows(p: vec3i, medium: u32) -> bool {
  if (!plant_supported(p, medium)) { return false; }
  if (medium != MEDIUM_EARTH && !below_max_height(p)) { return false; }
  let chance = max(effective_growth(), 1u);
  var random = rng(p, 0u);
  // Verticalement : repousse depuis la racine, tige qui monte, racine qui descend.
  if (is_plant(p + DOWN) || is_plant(p + UP)) {
    random = hash(random);
    if (random % 1000u < chance) { return true; }
  }
  if (medium == MEDIUM_EARTH) { return false; }
  // De côté : la plante suit la pente, une marche plus haut ou plus bas.
  for (var i = 1; i <= 4; i++) {
    let side = p + NEIGHBORS[i];
    if (is_stem(side) || is_stem(side + UP) || is_stem(side + DOWN)) {
      random = hash(random);
      if (random % 1000u < chance) { return true; }
    }
  }
  return false;
}

/// Plante hors du sol (les racines ne colonisent pas les cases voisines).
fn is_stem(p: vec3i) -> bool {
  return is_plant(p) && cell_medium(load(p)) != MEDIUM_EARTH;
}

// --- Animaux -----------------------------------------------------------------

/// Direction de départ aléatoire : évite que tous préfèrent le même côté.
fn first_reach(p: vec3i, salt: u32) -> i32 {
  return i32(rng(p, salt) % u32(REACH_COUNT));
}

fn herb_food(v: u32) -> bool {
  // Seul ce qui dépasse du sol se mange : les racines permettent la repousse.
  let k = cell_kind(v);
  return (k == PLANT || k == NUTRIENT) && cell_medium(v) != MEDIUM_EARTH;
}

/// Direction de la première nourriture à portée, ou NO_DIR.
fn find_food(p: vec3i, carnivore: bool) -> i32 {
  let first = first_reach(p, 5u);
  for (var i = 0; i < REACH_COUNT; i++) {
    let dir = (first + i) % REACH_COUNT;
    let q = p + REACH[dir];
    if (!in_bounds(q)) { continue; }
    let v = load(q);
    if (select(herb_food(v), cell_kind(v) == HERBIVORE, carnivore)) { return dir; }
  }
  return NO_DIR;
}

/// Direction d'une case libre à portée, tirée au hasard, ou NO_DIR.
fn find_free(p: vec3i) -> i32 {
  let first = first_reach(p, 2u);
  for (var i = 0; i < REACH_COUNT; i++) {
    let dir = (first + i) % REACH_COUNT;
    if (is_walkable(p + REACH[dir])) { return dir; }
  }
  return NO_DIR;
}

fn intent(act: u32, dir: i32) -> u32 { return act | (u32(max(dir, 0)) << 3u); }
fn act_of(p: vec3i) -> u32 { return intents[index_of(p)] & 7u; }
fn target_of(p: vec3i) -> vec3i {
  return p + REACH[(intents[index_of(p)] >> 3u) & 15u];
}

/// L'espèce `kind` occupe-t-elle `q`, avec l'action `act` visant `dst` ?
fn aims_at(q: vec3i, kind: u32, act: u32, dst: vec3i) -> bool {
  return in_bounds(q) && cell_kind(load(q)) == kind
      && act_of(q) == act && all(target_of(q) == dst);
}

/// Combien d'animaux `kind` visent, pour la manger, la case `p` ?
fn eaters(p: vec3i, kind: u32) -> u32 {
  var count = 0u;
  for (var i = 0; i < REACH_COUNT; i++) {
    if (aims_at(p + REACH[i], kind, ACT_EAT, p)) { count += 1u; }
  }
  return count;
}

/// Le carnivore qui obtient la proie `p` (elle ne nourrit qu'un seul chasseur), ou `p`.
fn hunter_of(p: vec3i) -> vec3i {
  let first = first_reach(p, 8u);
  for (var i = 0; i < REACH_COUNT; i++) {
    let q = p + REACH[(first + i) % REACH_COUNT];
    if (aims_at(q, CARNIVORE, ACT_EAT, p)) { return q; }
  }
  return p;
}

fn decide(p: vec3i, value: u32, carnivore: bool) -> u32 {
  let energy = energy_after_cost(value);
  if (energy == 0u) { return intent(ACT_DIE, 0); }
  if (cell_medium(value) == MEDIUM_AIR && is_open(p + DOWN)
      && rng(p, 10u) % 1000u < max(params.gravity_chance, 1u)) {
    return intent(ACT_FALL, 1); // REACH[1] = bas
  }
  let food = find_food(p, carnivore);
  if (food != NO_DIR) { return intent(ACT_EAT, food); }
  // Survie : plus de proie + énergie faible → devient herbivore.
  if (carnivore && energy < 8u) { return intent(ACT_CONVERT, 0); }
  let free = find_free(p);
  if (free == NO_DIR) { return intent(ACT_STAY, 0); }
  let threshold = select(params.herb_repro, params.carn_repro, carnivore);
  return intent(select(ACT_MOVE, ACT_REPRO, energy >= threshold), free);
}

fn nutrient_falls(p: vec3i) -> bool {
  return is_open(p + DOWN)
      && rng(p, 9u) % 1000u < max(params.gravity_chance, 1u)
      && eaters(p, HERBIVORE) == 0u;
}

/// Qui occupe la case vide `dst` au prochain tick ? Un seul gagnant, calculé de la même
/// façon par la case d'arrivée et par celles de départ : personne ne disparaît ni ne se dédouble.
/// Renvoie `dst` si personne ne vient. Priorité : chute, carnivores, herbivores.
fn claimant(dst: vec3i) -> vec3i {
  let above = dst + UP;
  if (in_bounds(above)) {
    let k = cell_kind(load(above));
    if (k == NUTRIENT && nutrient_falls(above)) { return above; }
    if ((k == CARNIVORE || k == HERBIVORE) && act_of(above) == ACT_FALL) { return above; }
  }
  if (!is_walkable(dst)) { return dst; }
  let first = first_reach(dst, 6u);
  var herbivore = dst;
  for (var i = 0; i < REACH_COUNT; i++) {
    let q = dst + REACH[(first + i) % REACH_COUNT];
    if (!in_bounds(q)) { continue; }
    let k = cell_kind(load(q));
    if (k != CARNIVORE && k != HERBIVORE) { continue; }
    if (act_of(q) < ACT_REPRO || any(target_of(q) != dst)) { continue; }
    if (k == CARNIVORE) { return q; }
    if (all(herbivore == dst)) { herbivore = q; }
  }
  return herbivore;
}

// --- Prochain état de chaque type de case --------------------------------------

fn next_plant(p: vec3i, value: u32, medium: u32) -> u32 {
  var energy = cell_energy(value);
  if (medium == MEDIUM_EARTH) {
    // Racine privée de sa plante : elle s'épuise peu à peu, mais peut encore repousser.
    if (!plant_supported(p, medium)) { energy = energy_after_cost(value); }
    if (energy == 0u) { return make_cell(EMPTY, 0u, medium); }
    return make_cell(PLANT, energy, medium);
  }
  let loss = eaters(p, HERBIVORE) * max(params.plant_bite_loss, 1u);
  if (loss >= energy) { return make_cell(EMPTY, 0u, medium); }
  // Tige coupée à la base : elle tombe en nutriments au lieu de flotter.
  if (!plant_supported(p, medium)) { return make_cell(NUTRIENT, 0u, medium); }
  return make_cell(PLANT, energy - loss, medium);
}

fn next_nutrient(p: vec3i, value: u32, medium: u32) -> u32 {
  if (eaters(p, HERBIVORE) > 0u || nutrient_falls(p)) { return make_cell(EMPTY, 0u, medium); }
  let age = cell_energy(value) + 1u;
  if (age >= max(params.nutrient_to_plant, 1u) && plant_supported(p, medium)) {
    return make_cell(PLANT, max(params.plant_initial, 1u), medium);
  }
  // Trop vieux sans support : reste nutriment.
  return make_cell(NUTRIENT, age, medium);
}

fn next_animal(p: vec3i, value: u32, kind: u32, medium: u32) -> u32 {
  let act = act_of(p);
  let energy = energy_after_cost(value);
  if (act == ACT_DIE) { return make_cell(NUTRIENT, 0u, medium); }
  if (act == ACT_EATEN || act == ACT_FALL) { return make_cell(EMPTY, 0u, medium); }
  if (act == ACT_CONVERT) { return make_cell(HERBIVORE, max(energy, 4u), medium); }
  if (act == ACT_EAT) {
    let food = target_of(p);
    var gain = select(params.gain_nutrient, params.gain_plant, cell_kind(load(food)) == PLANT);
    if (kind == CARNIVORE) {
      gain = select(0u, max(params.gain_prey, 1u), all(hunter_of(food) == p));
    }
    return make_cell(kind, energy + gain, medium);
  }
  if (act >= ACT_REPRO && all(claimant(target_of(p)) == p)) {
    if (act == ACT_REPRO) { return make_cell(kind, energy - energy / 2u, medium); }
    return make_cell(EMPTY, 0u, medium);
  }
  return make_cell(kind, energy, medium);
}

fn next_empty(p: vec3i, value: u32, medium: u32) -> u32 {
  if (medium != MEDIUM_EARTH) {
    let src = claimant(p);
    if (any(src != p)) {
      let v = load(src);
      let kind = cell_kind(v);
      if (kind == NUTRIENT) { return make_cell(NUTRIENT, cell_energy(v), medium); }
      let energy = energy_after_cost(v);
      return make_cell(kind, select(energy, energy / 2u, act_of(src) == ACT_REPRO), medium);
    }
  }
  if (plant_grows(p, medium)) {
    return make_cell(PLANT, max(params.plant_initial, 1u), medium);
  }
  // Un animal qui meurt de faim enrichit aussi les cases libres autour de lui.
  if (is_walkable(p)) {
    for (var i = 0; i < 6; i++) {
      let q = p + NEIGHBORS[i];
      if (!in_bounds(q)) { continue; }
      let v = load(q);
      let k = cell_kind(v);
      if ((k == HERBIVORE || k == CARNIVORE) && energy_after_cost(v) == 0u
          && hash(rng(p, 7u) + u32(i)) % 1000u < 400u) {
        return make_cell(NUTRIENT, 0u, medium);
      }
    }
  }
  return value;
}

fn outside(id: vec3u) -> bool {
  return id.x >= params.size_x || id.y >= params.size_y || id.z >= params.size_z;
}

@compute @workgroup_size(4, 4, 4)
fn carnivores(@builtin(global_invocation_id) id: vec3u) {
  if (outside(id)) { return; }
  let p = vec3i(id);
  let value = load(p);
  if (cell_kind(value) == CARNIVORE) { intents[index_of(p)] = decide(p, value, true); }
}

@compute @workgroup_size(4, 4, 4)
fn herbivores(@builtin(global_invocation_id) id: vec3u) {
  if (outside(id)) { return; }
  let p = vec3i(id);
  let value = load(p);
  if (cell_kind(value) != HERBIVORE) { return; }
  if (eaters(p, CARNIVORE) > 0u) { intents[index_of(p)] = intent(ACT_EATEN, 0); }
  else { intents[index_of(p)] = decide(p, value, false); }
}

@compute @workgroup_size(4, 4, 4)
fn resolve(@builtin(global_invocation_id) id: vec3u) {
  if (outside(id)) { return; }
  let p = vec3i(id);
  let value = load(p);
  let kind = cell_kind(value);
  let medium = cell_medium(value);

  var result = value;
  switch kind {
    case EMPTY: { result = next_empty(p, value, medium); }
    case PLANT: { result = next_plant(p, value, medium); }
    case NUTRIENT: { result = next_nutrient(p, value, medium); }
    case HERBIVORE, CARNIVORE: { result = next_animal(p, value, kind, medium); }
    default: {}
  }
  next[index_of(p)] = result;
}
