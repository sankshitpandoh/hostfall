struct TypeInfo { off: u32, pad0: u32, pad1: u32, pad2: u32 }
struct CullP { planes: array<vec4f, 6>, cam: vec4f, scen: vec4f, sun: vec4f, n: vec4u, off: array<vec4u, 16> } // n: count, cap ; cam.w lod scale ; scen xyz + radius ; sun.w alpha
@group(0) @binding(0) var<uniform> P: CullP;
@group(0) @binding(1) var<storage, read> units: array<Unit>;
@group(0) @binding(2) var<storage, read> proj: array<Proj>;
@group(0) @binding(3) var<storage, read_write> vis: array<u32>;
@group(0) @binding(4) var<storage, read_write> args: array<atomic<u32>>; // drawIndirect: vertexCount, instanceCount, first, firstInstance
fn add(bucket: u32, base: u32, i: u32) { vis[base + atomicAdd(&args[bucket * 4u + 1u], 1u)] = i; }
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= P.n.x) { return; } let u = units[i]; let ty = u.info & 255u; let r = bitcast<f32>(P.off[ty].y); let p = u.pos + vec3f(0, r * 0.6, 0); let off = P.off[ty].x;
  let dead = ((u.info >> 16u) & 255u) == 2u; var ok = true; for (var k = 0; k < 5; k++) { if (dot(P.planes[k].xyz, p) + P.planes[k].w < -r) { ok = false; } }
  let d = distance(p, P.cam.xyz) * P.cam.w / bitcast<f32>(P.off[ty].z);
  if (ok) { var l = 2u; if (d < 130.0) { l = 1u; } if (d < 34.0) { l = 0u; } if (d > 230.0) { l = 3u; } if (dead && l < 3u) { l += 1u; } add(ty * 5u + l, l * P.n.y + off, i); }
  let q = p - P.scen.xyz; let along = dot(q, P.sun.xyz); if (length(q - P.sun.xyz * along) < P.scen.w + r) { add(ty * 5u + 4u, 4u * P.n.y + off, i); }
}
@compute @workgroup_size(64) fn cullProj(@builtin(global_invocation_id) g: vec3u) { let k = proj[g.x].info & 15u; if (k == 0u || k == 4u || k == 5u) { return; } let p = proj[g.x].pos; for (var j = 0; j < 5; j++) { if (dot(P.planes[j].xyz, p) + P.planes[j].w < -11.0) { return; } } add(80u, 5u * P.n.y, g.x); }
