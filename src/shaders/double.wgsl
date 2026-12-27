// Un tableau en lecture et écriture, stocké dans la mémoire du GPU.
@group(0) @binding(0) var<storage, read_write> data: array<u32>;

// 64 invocations en parallèle par groupe de travail.
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  // Le dernier groupe peut dépasser la fin du tableau.
  if (id.x >= arrayLength(&data)) {
    return;
  }
  data[id.x] = data[id.x] * 2u;
}
