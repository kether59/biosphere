// Liste compacte des animaux, pour que la caméra puisse en suivre un sans rapatrier la grille.
//   count  nombre d'animaux trouvés (peut dépasser la place disponible)
//   list   trois mots par animal : indice de la case, case, gènes
// L'ordre change d'un relevé à l'autre. Même découpage dans sim/actors.ts.

@group(0) @binding(0) var<storage, read> cells: array<u32>;
@group(0) @binding(1) var<storage, read> genes: array<u32>;
@group(0) @binding(2) var<storage, read_write> count: atomic<u32>;
@group(0) @binding(3) var<storage, read_write> list: array<u32>;
@group(0) @binding(4) var<uniform> dims: vec4u;

const FIRST_ANIMAL: u32 = 3u;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= dims.xyz)) { return; }
  let index = id.x + (id.y + id.z * dims.y) * dims.x;
  let cell = cells[index];
  if ((cell & 7u) < FIRST_ANIMAL) { return; }
  // L'addition atomique donne à chaque invocation une place qu'aucune autre n'aura.
  let slot = atomicAdd(&count, 1u) * 3u;
  if (slot + 2u >= arrayLength(&list)) { return; }
  list[slot] = index;
  list[slot + 1u] = cell;
  list[slot + 2u] = genes[index];
}
