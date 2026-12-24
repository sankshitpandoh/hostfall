// Layers 0-3: each team's travel cost to the nearest hostile area. Layers 4-7: to its ordered position.
struct Orders { head: vec4f, at: array<vec4f, 4> }
@group(0) @binding(0) var<storage, read> grid: array<u32>;
@group(0) @binding(1) var<storage, read> cost: array<f32>;
@group(0) @binding(2) var<storage, read> src: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(4) var<uniform> O: Orders;
const MASK = 131329u;
@compute @workgroup_size(8, 8) fn relax(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let team = g.z; let o = team * 16384u; let i = g.y * 128u + g.x;
  var seed = false; if (team < 4u) { seed = (grid[MASK + i] & ~(1u << team)) != 0u; } else { let t = O.at[team - 4u]; seed = t.x == 2.0 && all(vec2u(clamp((t.yz + 512.0) / 8.0, vec2f(0), vec2f(127))) == g.xy); }
  if (seed) { dst[o + i] = vec4f(0.0, (vec2f(g.xy) + 0.5) * 8.0 - 512.0, 0.0); return; }
  var best = vec4f(1e9, 0.0, 0.0, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let n = c + vec2i(x, y); if ((x == 0 && y == 0) || any(n < vec2i(0)) || any(n > vec2i(127))) { continue; }
    let k = u32(n.y * 128 + n.x); let s = src[o + k]; let d = s.x + select(8.0, 11.314, x != 0 && y != 0) + cost[k];
    if (d < best.x) { best = vec4f(d, s.yz, 0.0); } } }
  if (best.x > 9e3) { best.x = 1e9; }
  dst[o + i] = best;
}
