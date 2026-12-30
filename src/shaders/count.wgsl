// Recensement. Un seul tableau de compteurs, en trois parties :
//   0-31    combien de cases par type (bits 0-2) et par stade de vie (bits 3-4) ;
//   32-63   par espèce animale (8 cases chacune) : somme des générations, puis des 4 caractères ;
//   64-1087 par espèce animale (256 cases chacune) : effectif de chaque groupe.
// Les cases vides ne sont pas comptées. Même découpage dans sim/stats.ts.

@group(0) @binding(0) var<storage, read> cells: array<u32>;
@group(0) @binding(1) var<storage, read_write> totals: array<atomic<u32>, 1088>;
@group(0) @binding(2) var<uniform> dims: vec4u;
@group(0) @binding(3) var<storage, read> genes: array<u32>;

const FIRST_ANIMAL: u32 = 3u;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= dims.xyz)) { return; }
  let index = id.x + (id.y + id.z * dims.y) * dims.x;
  let cell = cells[index];
  let kind = cell & 7u;
  if (kind == 0u) { return; }
  // Des millions d'invocations en parallèle : l'addition atomique évite d'en perdre.
  atomicAdd(&totals[kind | (((cell >> 10u) & 3u) << 3u)], 1u);
  if (kind < FIRST_ANIMAL) { return; }

  let species = kind - FIRST_ANIMAL;
  let own = genes[index];
  let sums = 32u + species * 8u;
  atomicAdd(&totals[sums], own >> 24u);
  for (var i = 0u; i < 4u; i++) {
    atomicAdd(&totals[sums + 1u + i], (own >> (i * 4u)) & 15u);
  }
  atomicAdd(&totals[64u + species * 256u + ((own >> 16u) & 255u)], 1u);
}
