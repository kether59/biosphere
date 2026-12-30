// Recensement : combien de cases par type et par stade de vie.
// Case du tableau : type (bits 0-2) + stade (bits 3-4). Les cases vides ne sont pas comptées.

@group(0) @binding(0) var<storage, read> cells: array<u32>;
@group(0) @binding(1) var<storage, read_write> totals: array<atomic<u32>, 32>;
@group(0) @binding(2) var<uniform> dims: vec4u;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= dims.xyz)) { return; }
  let cell = cells[id.x + (id.y + id.z * dims.y) * dims.x];
  let kind = cell & 7u;
  if (kind == 0u) { return; }
  // Des millions d'invocations en parallèle : l'addition atomique évite d'en perdre.
  atomicAdd(&totals[kind | (((cell >> 10u) & 3u) << 3u)], 1u);
}
