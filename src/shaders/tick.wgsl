// Terrarium rectangulaire : terre / eau / air, gravité −Y, jour/nuit.
// Un tick = 4 passes sur la grille, chaque invocation n'écrivant que sa propre case :
//   1. `carnivores` : chaque carnivore note son intention ;
//   2. `omnivores`  : chaque omnivore note la sienne (il sait s'il est capturé) ;
//   3. `herbivores` : chaque herbivore note la sienne (idem) ;
//   4. `resolve`    : chaque case calcule son prochain état à partir des intentions.
// Cet ordre suit la chaîne alimentaire : un animal capturé ne fait plus rien d'autre.
// Index : x + y * size_x + z * size_x * size_y

struct Params {
  size_x: u32,
  size_y: u32,
  size_z: u32,
  seed: u32,
  tick: u32,
  _pad0: u32,
  // Plantes
  growth_chance: u32,
  seed_rain: u32,
  plant_initial: u32,
  plant_regrow: u32,
  plant_bite_loss: u32,
  plant_lifespan: u32,
  max_height: u32,
  root_depth: u32,
  // Nutriments
  decay_ticks: u32,
  germination: u32,
  fertility: u32,
  // Tous les animaux
  energy_cost_period: u32,
  vision: u32,
  alertness: u32,
  youth_percent: u32,
  mate_range: u32,
  // Herbivores
  gain_plant: u32,
  herb_repro: u32,
  herb_crowd: u32,
  herb_lifespan: u32,
  // Omnivores
  gain_nutrient: u32,
  omni_repro: u32,
  omni_lifespan: u32,
  // Carnivores
  gain_prey: u32,
  carn_repro: u32,
  carn_lifespan: u32,
  // Les deux prédateurs
  hunt_success: u32,
  hunter_crowd: u32,
  // Terrarium
  gravity_chance: u32,
  day_length: u32,
  day_percent: u32,
  night_growth_percent: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> current: array<u32>;
@group(0) @binding(2) var<storage, read_write> next: array<u32>;
// Intention des animaux : bits 0-2 action, bits 3-6 direction dans REACH.
// N'a de sens que pour une case occupée par un animal.
@group(0) @binding(3) var<storage, read_write> intents: array<u32>;

// Contenu d'une case : même découpage que sim/cell.ts, qui fait référence.
const EMPTY: u32 = 0u;
const PLANT: u32 = 1u;
const NUTRIENT: u32 = 2u;
const HERBIVORE: u32 = 3u;
const CARNIVORE: u32 = 4u;
const OMNIVORE: u32 = 5u;
const MAX_ENERGY: u32 = 31u;
const MAX_AGE: u32 = 2047u;
const MEDIUM_EARTH: u32 = 0u;
const MEDIUM_WATER: u32 = 1u;
const MEDIUM_AIR: u32 = 2u;
const YOUNG: u32 = 0u;
const ADULT: u32 = 1u;
const OLD: u32 = 2u;

// Ce qu'un animal vient de faire (pour le rendu).
const DID_REST: u32 = 0u;
const DID_MOVE: u32 = 1u;
const DID_EAT: u32 = 2u;
const DID_BIRTH: u32 = 3u;
const DID_FALL: u32 = 4u;

// Ensembles d'espèces, un bit par type.
const HUNTERS: u32 = 48u; // carnivores et omnivores
const APEX: u32 = 16u; // carnivores seuls
const EATERS: u32 = 56u; // les trois

/// Vieillesse : à partir de ces trois quarts de l'espérance de vie.
const OLD_PERCENT: u32 = 75u;
/// Une fois l'espérance de vie dépassée, chance de mourir à chaque tick (/1000).
const AGE_DEATH: u32 = 20u;
/// Distance (au carré) à laquelle une proie s'enfuit.
const FLEE_D2: i32 = 10;
/// Énergie sous laquelle un omnivore se met à chasser.
const OMNI_HUNTS_BELOW: u32 = 12u;
/// Une plante ne s'étend pas là où plus de tiges que ça se disputent déjà la lumière.
const MAX_SIDE_STEMS: u32 = 2u;
const FAR: i32 = 1000000;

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
fn cell_stage(v: u32) -> u32 { return (v >> 10u) & 3u; }
fn cell_age(v: u32) -> u32 { return (v >> 12u) & MAX_AGE; }
fn cell_facing(v: u32) -> u32 { return (v >> 23u) & 15u; }

/// Cap horizontal (0 = +x, 1 = -x, 2 = +z, 3 = -z), déduit de l'orientation dans REACH.
/// Après un pas vertical, l'animal garde son cap précédent.
fn cell_heading(v: u32) -> u32 {
  let facing = cell_facing(v);
  if (facing >= 2u) { return (facing - 2u) % 4u; }
  return v >> 30u;
}

fn is_animal(v: u32) -> bool { return cell_kind(v) >= HERBIVORE; }

fn lifespan(kind: u32) -> u32 {
  if (kind == PLANT) { return max(params.plant_lifespan, 1u); }
  if (kind == HERBIVORE) { return max(params.herb_lifespan, 1u); }
  if (kind == OMNIVORE) { return max(params.omni_lifespan, 1u); }
  return max(params.carn_lifespan, 1u);
}

/// Le stade découle de l'âge ; il est écrit dans la case pour le rendu et les compteurs.
fn stage_at(kind: u32, age: u32) -> u32 {
  let life = lifespan(kind);
  if (age * 100u < life * params.youth_percent) { return YOUNG; }
  if (age * 100u >= life * OLD_PERCENT) { return OLD; }
  return ADULT;
}

/// Case sans âge : vide, nutriment, racine.
fn make_cell(kind: u32, energy: u32, medium: u32) -> u32 {
  return kind | (min(energy, MAX_ENERGY) << 3u) | ((medium & 3u) << 8u);
}

fn make_living(kind: u32, energy: u32, medium: u32, age: u32) -> u32 {
  let a = min(age, MAX_AGE);
  return make_cell(kind, energy, medium) | (stage_at(kind, a) << 10u) | (a << 12u);
}

/// `before` : la case de l'animal (ou de son parent) au tick précédent, dont on garde le cap.
fn make_animal(before: u32, energy: u32, age: u32, facing: u32, did: u32) -> u32 {
  return make_living(cell_kind(before), energy, cell_medium(before), age)
    | (facing << 23u) | (did << 27u) | (cell_heading(before) << 30u);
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

/// Chaque animal paie son métabolisme à son propre rythme, calé sur son âge.
fn energy_after_cost(raw: u32) -> u32 {
  var e = cell_energy(raw);
  let period = max(params.energy_cost_period, 1u);
  if (cell_age(raw) % period == period - 1u && e > 0u) { e -= 1u; }
  return e;
}

/// La vieillesse n'emporte pas toute une génération le même jour : c'est un tirage par tick.
fn dies_of_age(p: vec3i, value: u32) -> bool {
  return cell_age(value) >= lifespan(cell_kind(value)) && rng(p, 11u) % 1000u < AGE_DEATH;
}

fn load(p: vec3i) -> u32 { return current[index_of(p)]; }

/// Sol sur lequel on peut se tenir : terre, même traversée de racines.
fn is_ground(p: vec3i) -> bool {
  if (!in_bounds(p)) { return false; }
  return cell_medium(load(p)) == MEDIUM_EARTH;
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
  var chance = max(effective_growth(), 1u);
  var random = rng(p, 0u);
  // Verticalement : repousse depuis la racine, tige qui monte, racine qui descend.
  if (is_plant(p + DOWN) || is_plant(p + UP)) {
    random = hash(random);
    if (random % 1000u < chance) { return true; }
  }
  if (medium == MEDIUM_EARTH) { return false; }
  // Graines portées par le vent ou enfouies : elles lèvent loin des bosquets, sur un sol nu.
  if (is_ground(p + DOWN) && hash(rng(p, 17u)) % 100000u < params.seed_rain) { return true; }
  // De côté : la plante suit la pente, une marche plus haut ou plus bas. Seules les plantes
  // adultes essaiment, et un nutriment à côté fertilise le sol.
  var parents = 0u;
  var stems = 0u;
  var fertile = false;
  for (var i = 1; i <= 4; i++) {
    let side = p + NEIGHBORS[i];
    var seeds = false;
    for (var dy = -1; dy <= 1; dy++) {
      let q = side + UP * dy;
      if (!in_bounds(q)) { continue; }
      let v = load(q);
      let stem = cell_kind(v) == PLANT && cell_medium(v) != MEDIUM_EARTH;
      if (stem && cell_stage(v) != YOUNG) { seeds = true; }
      if (dy == 0 && stem) { stems += 1u; }
      if (dy == 0 && cell_kind(v) == NUTRIENT) { fertile = true; }
    }
    if (seeds) { parents += 1u; }
  }
  if (fertile) { chance = chance * max(params.fertility, 1u); }
  if (stems > MAX_SIDE_STEMS) { return false; }
  return hash(random) % 1000u < chance * parents;
}

/// Plante hors du sol (les racines ne colonisent pas les cases voisines).
fn is_stem(p: vec3i) -> bool {
  return is_plant(p) && cell_medium(load(p)) != MEDIUM_EARTH;
}

// --- Animaux : perception ------------------------------------------------------

/// Direction de départ aléatoire : évite que tous préfèrent le même côté.
fn first_reach(p: vec3i, salt: u32) -> i32 {
  return i32(rng(p, salt) % u32(REACH_COUNT));
}

/// L'espèce `kind` mange-t-elle ce que contient `v` ?
fn eats(kind: u32, v: u32) -> bool {
  let k = cell_kind(v);
  // Seul ce qui dépasse du sol se mange : les racines permettent la repousse.
  if (k == PLANT) { return kind != CARNIVORE && cell_medium(v) != MEDIUM_EARTH; }
  if (k == NUTRIENT) { return kind == OMNIVORE; }
  if (k == HERBIVORE) { return kind == CARNIVORE || (kind == OMNIVORE && cell_stage(v) == YOUNG); }
  if (k == OMNIVORE) { return kind == CARNIVORE; }
  return false;
}

/// Énergie tirée d'un repas. Un omnivore digère moins bien les plantes qu'un herbivore.
fn meal(kind: u32, food: u32) -> u32 {
  let k = cell_kind(food);
  if (k == PLANT) {
    if (kind == OMNIVORE) { return max(params.gain_plant / 2u, 1u); }
    return params.gain_plant;
  }
  if (k == NUTRIENT) { return params.gain_nutrient; }
  // Une jeune proie nourrit moins.
  if (cell_stage(food) == YOUNG) { return max(params.gain_prey * 2u / 3u, 1u); }
  return params.gain_prey;
}

struct Sight {
  food: vec3i,
  food_d2: i32,
  mate: vec3i,
  mate_d2: i32,
  threat: vec3i,
  threat_d2: i32,
  crowd: u32,
}

/// Ce qu'un animal perçoit autour de lui, dans son milieu : la nourriture, le partenaire
/// et le prédateur les plus proches, et le nombre de congénères.
fn look_around(p: vec3i, value: u32) -> Sight {
  var seen: Sight;
  seen.food_d2 = FAR;
  seen.mate_d2 = FAR;
  seen.threat_d2 = FAR;
  seen.crowd = 0u;
  let kind = cell_kind(value);
  // Les chasseurs repèrent proies et congénères deux fois plus loin, et l'on voit mieux
  // au-dessus et au-dessous de soi en nageant qu'en marchant.
  var r = i32(params.vision);
  if (kind != HERBIVORE) { r = r * 2; }
  var ry = min(r, 3);
  if (cell_medium(value) == MEDIUM_WATER) { ry = min(r, 8); }
  let low = max(p - vec3i(r, ry, r), vec3i(0, 0, 0));
  let high = min(p + vec3i(r, ry, r), vec3i(i32(params.size_x) - 1, i32(params.size_y) - 1, i32(params.size_z) - 1));
  for (var z = low.z; z <= high.z; z++) {
    for (var y = low.y; y <= high.y; y++) {
      for (var x = low.x; x <= high.x; x++) {
        let q = vec3i(x, y, z);
        let v = load(q);
        let k = cell_kind(v);
        if (k == EMPTY || cell_medium(v) != cell_medium(value)) { continue; }
        let d2 = dot(q - p, q - p);
        if (d2 == 0) { continue; }
        if (d2 < seen.food_d2 && eats(kind, v)) {
          seen.food = q;
          seen.food_d2 = d2;
        }
        if (d2 < seen.threat_d2 && k >= CARNIVORE && eats(k, value)) {
          seen.threat = q;
          seen.threat_d2 = d2;
        }
        if (k == kind) {
          seen.crowd += 1u;
          if (d2 < seen.mate_d2 && cell_stage(v) == ADULT) {
            seen.mate = q;
            seen.mate_d2 = d2;
          }
        }
      }
    }
  }
  return seen;
}

/// Direction de la première nourriture à portée, ou NO_DIR.
fn find_food(p: vec3i, value: u32) -> i32 {
  let first = first_reach(p, 5u);
  for (var i = 0; i < REACH_COUNT; i++) {
    let dir = (first + i) % REACH_COUNT;
    let q = p + REACH[dir];
    if (!in_bounds(q)) { continue; }
    let v = load(q);
    if (cell_medium(v) != cell_medium(value) || !eats(cell_kind(value), v)) { continue; }
    // Un omnivore ne chasse que s'il a vraiment faim ; sinon plantes et carcasses lui suffisent.
    if (cell_kind(value) == OMNIVORE && is_animal(v) && cell_energy(value) >= OMNI_HUNTS_BELOW) { continue; }
    return dir;
  }
  return NO_DIR;
}

/// Direction d'une case libre du même milieu, ou NO_DIR. `pull` = 1 : celle qui rapproche
/// le plus de `goal` ; -1 : celle qui en éloigne le plus ; 0 : au hasard.
fn find_step(p: vec3i, medium: u32, goal: vec3i, pull: i32) -> i32 {
  let first = first_reach(p, 2u);
  var best = NO_DIR;
  var best_score = FAR;
  for (var i = 0; i < REACH_COUNT; i++) {
    let dir = (first + i) % REACH_COUNT;
    let q = p + REACH[dir];
    if (!is_walkable(q) || cell_medium(load(q)) != medium) { continue; }
    let score = dot(q - goal, q - goal) * pull;
    if (score < best_score) {
      best = dir;
      best_score = score;
    }
  }
  return best;
}

// --- Animaux : intentions --------------------------------------------------------

fn intent(act: u32, dir: i32) -> u32 { return act | (u32(max(dir, 0)) << 3u); }
fn act_of(p: vec3i) -> u32 { return intents[index_of(p)] & 7u; }
fn dir_of(p: vec3i) -> u32 { return (intents[index_of(p)] >> 3u) & 15u; }
fn target_of(p: vec3i) -> vec3i { return p + REACH[dir_of(p)]; }

/// L'animal en `q`, d'une des espèces `kinds`, est-il en train de manger la case `p` ?
fn is_eating(q: vec3i, kinds: u32, p: vec3i) -> bool {
  if (!in_bounds(q)) { return false; }
  if (((kinds >> cell_kind(load(q))) & 1u) == 0u) { return false; }
  return act_of(q) == ACT_EAT && all(target_of(q) == p);
}

/// Combien d'animaux des espèces `kinds` mangent la case `p` ?
fn eaters(p: vec3i, kinds: u32) -> u32 {
  var count = 0u;
  for (var i = 0; i < REACH_COUNT; i++) {
    if (is_eating(p + REACH[i], kinds, p)) { count += 1u; }
  }
  return count;
}

/// Celui qui obtient la proie ou le nutriment `p` (il ne nourrit qu'un animal), ou `p`.
fn winner_of(p: vec3i) -> vec3i {
  let first = first_reach(p, 8u);
  for (var i = 0; i < REACH_COUNT; i++) {
    let q = p + REACH[(first + i) % REACH_COUNT];
    if (is_eating(q, HUNTERS, p)) { return q; }
  }
  return p;
}

/// Une attaque peut échouer : proie adulte plus dure à saisir, chasseur jeune ou vieux moins habile.
fn catches(p: vec3i, value: u32, food: u32) -> bool {
  if (!is_animal(food)) { return true; }
  var chance = params.hunt_success;
  if (cell_stage(food) != ADULT) { chance = chance * 3u / 2u; }
  else if (cell_kind(food) == OMNIVORE) { chance = chance / 2u; } // il sait se défendre
  if (cell_stage(value) != ADULT) { chance = chance * 2u / 3u; }
  return rng(p, 13u) % 100u < chance;
}

fn decide(p: vec3i, value: u32) -> u32 {
  let kind = cell_kind(value);
  let medium = cell_medium(value);
  let stage = cell_stage(value);
  let energy = energy_after_cost(value);
  if (energy == 0u || dies_of_age(p, value)) { return intent(ACT_DIE, 0); }
  if (medium == MEDIUM_AIR && is_open(p + DOWN)
      && rng(p, 10u) % 1000u < max(params.gravity_chance, 1u)) {
    return intent(ACT_FALL, 1); // REACH[1] = bas
  }
  let seen = look_around(p, value);
  let mood = rng(p, 12u);

  // 1. Fuir, si le prédateur est repéré à temps.
  if (seen.threat_d2 <= FLEE_D2 && mood % 100u < params.alertness) {
    let away = find_step(p, medium, seen.threat, -1);
    if (away != NO_DIR) { return intent(ACT_MOVE, away); }
  }

  // 2. Manger, seulement avec assez d'appétit pour ne rien gaspiller : un carnivore repu
  //    laisse passer les proies.
  var appetite = params.gain_prey;
  if (kind != CARNIVORE) { appetite = params.gain_plant; }
  let hungry = energy + appetite <= MAX_ENERGY || energy < 8u;
  if (hungry) {
    let dir = find_food(p, value);
    if (dir != NO_DIR) {
      if (catches(p, value, load(p + REACH[dir]))) { return intent(ACT_EAT, dir); }
      return intent(ACT_STAY, 0);
    }
  }

  // 3. Se reproduire : adulte, en forme, partenaire proche et territoire pas trop peuplé.
  var threshold = params.herb_repro;
  var crowd_limit = params.herb_crowd;
  if (kind == CARNIVORE) { threshold = params.carn_repro; }
  if (kind == OMNIVORE) { threshold = params.omni_repro; }
  if (kind != HERBIVORE) { crowd_limit = params.hunter_crowd; }
  let fertile = stage == ADULT && energy >= threshold && seen.crowd <= crowd_limit;
  let mate_range = i32(params.mate_range);
  if (fertile && (mate_range == 0 || seen.mate_d2 <= mate_range * mate_range)) {
    let cradle = find_step(p, medium, p, 0);
    if (cradle != NO_DIR) { return intent(ACT_REPRO, cradle); }
  }

  // 4. Se déplacer vers ce qui manque, ou flâner. Jeunes et vieux sont plus lents.
  let effort = hash(mood) % 100u;
  if (stage != ADULT && effort < 30u) { return intent(ACT_STAY, 0); }
  var goal = p;
  var pull = 0;
  if (hungry && seen.food_d2 < FAR) {
    goal = seen.food;
    pull = 1;
  } else if (fertile && seen.mate_d2 < FAR) {
    goal = seen.mate;
    pull = 1;
  } else if (!hungry && !fertile && effort < 60u) {
    return intent(ACT_STAY, 0); // repu : il se repose
  }
  // Un pas au hasard de temps en temps, pour contourner ce qui barre la route.
  if (effort >= 85u) { pull = 0; }
  else if (pull == 0) {
    // Rien en vue : il garde son cap au lieu de tourner en rond, et explore plus loin.
    goal = p + REACH[cell_heading(value) + 2u] * 8;
    pull = 1;
  }
  let step = find_step(p, medium, goal, pull);
  if (step == NO_DIR) { return intent(ACT_STAY, 0); }
  return intent(ACT_MOVE, step);
}

fn nutrient_falls(p: vec3i) -> bool {
  return is_open(p + DOWN)
      && rng(p, 9u) % 1000u < max(params.gravity_chance, 1u)
      && eaters(p, EATERS) == 0u;
}

/// Qui occupe la case vide `dst` au prochain tick ? Un seul gagnant, calculé de la même
/// façon par la case d'arrivée et par celles de départ : personne ne disparaît ni ne se dédouble.
/// Renvoie `dst` si personne ne vient. Priorité : chute, carnivores, les autres.
fn claimant(dst: vec3i) -> vec3i {
  let above = dst + UP;
  if (in_bounds(above)) {
    let v = load(above);
    if (cell_kind(v) == NUTRIENT && nutrient_falls(above)) { return above; }
    if (is_animal(v) && act_of(above) == ACT_FALL) { return above; }
  }
  if (!is_walkable(dst)) { return dst; }
  let first = first_reach(dst, 6u);
  var other = dst;
  for (var i = 0; i < REACH_COUNT; i++) {
    let q = dst + REACH[(first + i) % REACH_COUNT];
    if (!in_bounds(q)) { continue; }
    let v = load(q);
    if (!is_animal(v)) { continue; }
    if (act_of(q) < ACT_REPRO || any(target_of(q) != dst)) { continue; }
    if (cell_kind(v) == CARNIVORE) { return q; }
    if (all(other == dst)) { other = q; }
  }
  return other;
}

// --- Prochain état de chaque type de case --------------------------------------

fn next_plant(p: vec3i, value: u32, medium: u32) -> u32 {
  var energy = cell_energy(value);
  if (medium == MEDIUM_EARTH) {
    // Racine privée de sa plante : elle s'épuise peu à peu, mais peut encore repousser.
    let period = max(params.energy_cost_period, 1u);
    if (!plant_supported(p, medium) && params.tick % period == 0u && energy > 0u) { energy -= 1u; }
    if (energy == 0u) { return make_cell(EMPTY, 0u, medium); }
    return make_cell(PLANT, energy, medium);
  }
  let loss = eaters(p, EATERS) * max(params.plant_bite_loss, 1u);
  if (loss >= energy) { return make_cell(EMPTY, 0u, medium); }
  // Tige coupée à la base ou trop vieille : elle tombe en nutriments.
  if (!plant_supported(p, medium) || dies_of_age(p, value)) {
    return make_cell(NUTRIENT, MAX_ENERGY, medium);
  }
  energy -= loss;
  // Photosynthèse : la plante refait sa biomasse le jour, sauf en fin de vie.
  if (cell_stage(value) != OLD && is_day() && rng(p, 14u) % 1000u < params.plant_regrow) {
    energy += 1u;
  }
  return make_living(PLANT, energy, medium, cell_age(value) + 1u);
}

/// Matière morte : mangée par un omnivore, sinon elle se décompose. Une fois décomposée,
/// elle laisse parfois germer une plante.
fn next_nutrient(p: vec3i, value: u32, medium: u32) -> u32 {
  if (eaters(p, EATERS) > 0u || nutrient_falls(p)) { return make_cell(EMPTY, 0u, medium); }
  let age = cell_age(value) + 1u;
  let decay = max(params.decay_ticks, 1u);
  if (age >= decay) {
    if (plant_supported(p, medium) && rng(p, 15u) % 100u < params.germination) {
      return make_living(PLANT, max(params.plant_initial, 1u), medium, 0u);
    }
    return make_cell(EMPTY, 0u, medium);
  }
  return make_cell(NUTRIENT, MAX_ENERGY - MAX_ENERGY * age / decay, medium) | (age << 12u);
}

fn next_animal(p: vec3i, value: u32, kind: u32, medium: u32) -> u32 {
  let act = act_of(p);
  let energy = energy_after_cost(value);
  let age = cell_age(value) + 1u;
  let facing = cell_facing(value);
  if (act == ACT_DIE) { return make_cell(NUTRIENT, MAX_ENERGY, medium); }
  if (act == ACT_EATEN) {
    // Une fois sur deux, il reste une carcasse.
    if (rng(p, 16u) % 2u == 0u) { return make_cell(NUTRIENT, MAX_ENERGY, medium); }
    return make_cell(EMPTY, 0u, medium);
  }
  if (act == ACT_EAT) {
    let food = target_of(p);
    var gain = meal(kind, load(food));
    if (cell_kind(load(food)) != PLANT && any(winner_of(food) != p)) { gain = 0u; }
    return make_animal(value, energy + gain, age, dir_of(p), DID_EAT);
  }
  // Chute, naissance ou pas : cela n'a lieu que si la case visée nous revient.
  if ((act == ACT_FALL || act >= ACT_REPRO) && all(claimant(target_of(p)) == p)) {
    if (act == ACT_REPRO) {
      return make_animal(value, energy - energy / 2u, age, facing, DID_REST);
    }
    return make_cell(EMPTY, 0u, medium);
  }
  return make_animal(value, energy, age, facing, DID_REST);
}

fn next_empty(p: vec3i, value: u32, medium: u32) -> u32 {
  if (medium != MEDIUM_EARTH) {
    let src = claimant(p);
    if (any(src != p)) {
      let v = load(src);
      let kind = cell_kind(v);
      // Un nutriment garde sa fraîcheur et son âge en tombant.
      if (kind == NUTRIENT) { return make_cell(NUTRIENT, cell_energy(v), medium) | (cell_age(v) << 12u); }
      let energy = energy_after_cost(v);
      let act = act_of(src);
      if (act == ACT_REPRO) {
        return make_animal(v, energy / 2u, 0u, dir_of(src), DID_BIRTH);
      }
      if (act == ACT_FALL) {
        // La chute peut finir dans l'eau : le milieu est celui de la case d'arrivée.
        return (make_animal(v, energy, cell_age(v) + 1u, 1u, DID_FALL) & ~(3u << 8u)) | (medium << 8u);
      }
      return make_animal(v, energy, cell_age(v) + 1u, dir_of(src), DID_MOVE);
    }
  }
  if (plant_grows(p, medium)) {
    if (medium == MEDIUM_EARTH) { return make_cell(PLANT, max(params.plant_initial, 1u), medium); }
    return make_living(PLANT, max(params.plant_initial, 1u), medium, 0u);
  }
  // Un animal qui meurt enrichit aussi les cases libres autour de lui.
  if (is_walkable(p)) {
    for (var i = 0; i < 6; i++) {
      let q = p + NEIGHBORS[i];
      if (!in_bounds(q)) { continue; }
      if (is_animal(load(q)) && act_of(q) == ACT_DIE
          && hash(rng(p, 7u) + u32(i)) % 1000u < 400u) {
        return make_cell(NUTRIENT, MAX_ENERGY, medium);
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
  if (cell_kind(value) == CARNIVORE) { intents[index_of(p)] = decide(p, value); }
}

@compute @workgroup_size(4, 4, 4)
fn omnivores(@builtin(global_invocation_id) id: vec3u) {
  if (outside(id)) { return; }
  let p = vec3i(id);
  let value = load(p);
  if (cell_kind(value) != OMNIVORE) { return; }
  if (eaters(p, APEX) > 0u) { intents[index_of(p)] = intent(ACT_EATEN, 0); }
  else { intents[index_of(p)] = decide(p, value); }
}

@compute @workgroup_size(4, 4, 4)
fn herbivores(@builtin(global_invocation_id) id: vec3u) {
  if (outside(id)) { return; }
  let p = vec3i(id);
  let value = load(p);
  if (cell_kind(value) != HERBIVORE) { return; }
  if (eaters(p, HUNTERS) > 0u) { intents[index_of(p)] = intent(ACT_EATEN, 0); }
  else { intents[index_of(p)] = decide(p, value); }
}

@compute @workgroup_size(4, 4, 4)
fn resolve(@builtin(global_invocation_id) id: vec3u) {
  if (outside(id)) { return; }
  let p = vec3i(id);
  let value = load(p);
  let kind = cell_kind(value);
  let medium = cell_medium(value);

  var result = value;
  if (kind == EMPTY) { result = next_empty(p, value, medium); }
  else if (kind == PLANT) { result = next_plant(p, value, medium); }
  else if (kind == NUTRIENT) { result = next_nutrient(p, value, medium); }
  else { result = next_animal(p, value, kind, medium); }
  next[index_of(p)] = result;
}
