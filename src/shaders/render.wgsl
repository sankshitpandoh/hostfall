struct Frame {
  vp: mat4x4f, ivp: mat4x4f, svp: mat4x4f,
  cam: vec4f, sun: vec4f, sunCol: vec4f, skyTop: vec4f, skyLow: vec4f, low: vec4f, high: vec4f, rock: vec4f, water: vec4f, leaf: vec4f,
  brush: vec4f, ext: vec4f, brushCol: vec4f, mark: vec4f, view: vec4f, scen: vec4f,
  planes: array<vec4f, 6>, teams: array<vec4f, 4>,
}
// cam.w time, sun.w interpolation, sunCol.w water level, skyTop.w fog, skyLow.w grass, view: w h focal possessed
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var hmap: texture_2d<f32>;
@group(0) @binding(2) var smap: texture_depth_2d;
@group(0) @binding(3) var scmp: sampler_comparison;
@group(0) @binding(4) var<uniform> ST: array<Stats, 64>;
@group(1) @binding(0) var<storage, read> units: array<Unit>;
@group(1) @binding(1) var<storage, read> snap: array<vec4u>;
@group(1) @binding(2) var<storage, read> vis: array<u32>;
@group(1) @binding(3) var<uniform> base: vec4u;
@group(2) @binding(0) var<storage, read> proj: array<Proj>;
@group(2) @binding(1) var<storage, read> parts: array<Part>;

fn hb(p: vec2f) -> vec2f {
  let u = clamp((p + HALF) / 2.0, vec2f(0), vec2f(510.99)); let i = vec2u(u); let f = fract(u);
  return mix(mix(textureLoad(hmap, i, 0).xy, textureLoad(hmap, i + vec2u(1, 0), 0).xy, f.x), mix(textureLoad(hmap, i + vec2u(0, 1), 0).xy, textureLoad(hmap, i + vec2u(1, 1), 0).xy, f.x), f.y);
}
fn nrm(p: vec2f, e: f32) -> vec3f { return normalize(vec3f(hb(p - vec2f(e, 0)).x - hb(p + vec2f(e, 0)).x, 2.0 * e, hb(p - vec2f(0, e)).x - hb(p + vec2f(0, e)).x)); }
fn h2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn vn(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2f(1, 0)), f.x), mix(h2(i + vec2f(0, 1)), h2(i + vec2f(1, 1)), f.x), f.y); }
fn fbm(p0: vec2f) -> f32 { var p = p0; var s = 0.0; var a = 0.5; for (var i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.1 + 13.0; a *= 0.5; } return s; }

fn sky(d: vec3f) -> vec3f {
  let t = pow(clamp(d.y, 0.0, 1.0), 0.5); var c = mix(F.skyLow.rgb, F.skyTop.rgb, t); let s = max(dot(d, F.sun.xyz), 0.0);
  c += F.sunCol.rgb * (pow(s, 6.0) * 0.16 + pow(s, 90.0) * 0.4); return c;
}
fn fog(c: vec3f, p: vec3f) -> vec3f { let v = p - F.cam.xyz; let d = length(v); let f = 1.0 - exp(-pow(d * F.skyTop.w * 0.72, 1.7)); return mix(c, sky(normalize(vec3f(v.x, max(v.y, 0.0) + d * 0.03, v.z))), f); }
fn tone(c: vec3f) -> vec4f { let g = dot(c, vec3f(0.25, 0.6, 0.15)); let x = mix(vec3f(g), c, 1.04) * 0.82; let y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); return vec4f(pow(clamp(y, vec3f(0), vec3f(1)), vec3f(1.0 / 2.2)), 1.0); }
fn shadow(p: vec3f, n: vec3f) -> f32 {
  let q = F.svp * vec4f(p + n * F.scen.w * 0.0022, 1.0); let uv = q.xy * vec2f(0.5, -0.5) + 0.5; let e = max(abs(q.x), abs(q.y)); if (e > 0.98 || q.z > 1.0) { return 1.0; }
  var s = 0.0; let t = 1.0 / 2048.0; for (var y = 0; y < 2; y++) { for (var x = 0; x < 2; x++) { s += textureSampleCompareLevel(smap, scmp, uv + (vec2f(f32(x), f32(y)) - 0.5) * 1.3 * t, q.z - 0.0008); } }
  return mix(s * 0.25, 1.0, smoothstep(0.8, 0.98, e));
}
fn lit(al: vec3f, n: vec3f, sh: f32) -> vec3f { let d = max(dot(n, F.sun.xyz), 0.0) * sh; let amb = mix(F.low.rgb * 0.45 + F.skyLow.rgb * 0.12, mix(F.skyTop.rgb, F.skyLow.rgb, 0.45), n.y * 0.5 + 0.5); return al * (amb * 0.62 + F.sunCol.rgb * d * 1.75); }
fn lin(c: vec3f) -> vec3f { return pow(c, vec3f(2.2)); }
fn glowTint(x: f32) -> vec3f { let t = lin(rgb24(u32(x))); return t * mix(vec3f(1.0), t / max(max(t.r, max(t.g, t.b)), 0.01), 0.85); } // deeper than the swatch so it survives the tone curve

// ---- units -------------------------------------------------------------------------
struct VIn { @location(0) pos: vec3f, @location(1) n: vec3f, @location(2) piv: vec3f, @location(3) k: vec3f }
struct VO { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) col: vec4f, @location(3) @interpolate(flat) fx: vec3f }
fn rx(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
fn ry(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
fn rz(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
// 32-43: army colour (main, dark, pale) with a finish; 64 and up: any colour, 7 bits a channel, with a finish
fn finish(c: u32) -> u32 { if (c >= 64u) { return (c - 64u) & 3u; } if (c >= 32u) { return (c - 32u) & 3u; } return select(select(0u, 2u, c == 8u), 1u, c == 4u); }
fn palette(c0: u32, team: u32) -> vec3f {
  let t = lin(F.teams[team].rgb); var c = c0;
  if (c >= 64u) { let v = (c - 64u) >> 2u; return lin(vec3f(f32((v >> 14u) & 127u), f32((v >> 7u) & 127u), f32(v & 127u)) / 127.0); }
  if (c >= 32u) { c = (c - 32u) >> 2u; if (c == 2u) { return mix(t, vec3f(0.85), 0.62); } }
  switch c {
    case 0u: { return t; } case 1u: { return t * 0.42; } case 2u: { return vec3f(0.8, 0.7, 0.52); } case 3u: { return vec3f(0.3, 0.16, 0.075); }
    case 4u: { return vec3f(0.36, 0.38, 0.41); } case 5u: { return vec3f(0.17, 0.095, 0.055); } case 6u: { return vec3f(0.72, 0.52, 0.36); } case 7u: { return vec3f(0.33, 0.32, 0.3); }
    case 8u: { return vec3f(1.0, 0.42, 0.08); } case 9u: { return vec3f(0.27, 0.165, 0.09); } case 10u: { return vec3f(0.045, 0.04, 0.045); }
    case 11u: { return lin(F.leaf.rgb); } case 12u: { return vec3f(0.16, 0.1, 0.06); } default: { return lin(F.rock.rgb); }
  }
}
struct Posed { p: vec3f, n: vec3f }
fn pose(v: VIn, u: Unit, id: u32, s: Stats, wpos: vec3f) -> Posed {
  var p = v.pos; var n = v.n; let k = u32(v.k.x + 0.5); let ph = v.k.y; let time = F.cam.w; let hash = hash1(id); let dead = ((u.info >> 16u) & 255u) != 0u;
  let mv = clamp(length(u.vel.xz) / max(s.speed, 0.5), 0.0, 1.2) * select(1.0, 0.0, dead);
  // strike curve: draw back, land, recover
  let wind = min(s.period * 0.35, 0.45); let a = s.period - u.cd; var st = 0.0; var kick = 0.0;
  if (u.cd > 0.0 && !dead && a >= 0.0) { if (a < wind) { st = -smoothstep(0.0, wind, a); } else { let b = a - wind; st = mix(-1.0, 1.0, smoothstep(0.0, 0.09, b)) * (1.0 - smoothstep(0.16, 0.5, b)); kick = 1.0 - smoothstep(0.0, 0.4, b); } }
  var ang = 0.0; var q = p - v.piv; let big = s.radius > 1.2; let idle = sin(time * 1.7 + hash * 30.0);
  switch k {
    case 1u: { ang = sin(u.phase + ph) * select(0.75, 0.42, big) * mv; q = rx(q, ang); n = rx(n, ang); }
    case 2u: { ang = sin(u.phase + ph) * 0.8 * mv; q = rx(q, ang); n = rx(n, ang); }
    case 3u: { ang = sin(u.phase + ph * 5.0) * 0.3 * mv + select(st * 1.5, st * 0.8, st > 0.0) + idle * 0.05 - 0.15; q = rx(q, ang); n = rx(n, ang); }
    case 4u: { ang = (sin(u.phase * 2.4 + hash * 6.0) * 0.75 + 0.12) * ph * select(1.0, 0.0, dead); q = rz(q, ang); n = rz(n, ang); }
    case 5u: { ang = -0.12 + st * 0.12 - (1.0 - mv) * 0.18; q = rx(q, ang); n = rx(n, ang); }
    case 6u: { q.z += st * select(0.7, 0.35, st < 0.0); ang = -0.25 * (1.0 - step(0.001, abs(st))) * (1.0 - clamp(mv, 0.0, 1.0)); q = rx(q, ang); n = rx(n, ang); }
    case 7u: { q.z -= kick * select(0.12, 0.35, big); q.y -= kick * select(-0.03, 0.4, big); }
    case 8u: { let g = 1.0 + sin(time * 9.0 + hash * 40.0) * 0.05 + max(-st, 0.0) * 0.5; q *= g; }
    case 9u: { ang = select(sin(u.phase + ph + 3.14) * 0.35 * mv + idle * 0.03, select(st * 1.9, st * 0.7, st > 0.0), abs(st) > 0.001); q = rx(q, ang); n = rx(n, ang); let y = -max(st, 0.0) * 0.5 * sign(v.piv.x); q = ry(q, y); n = ry(n, y); }
    case 10u: { ang = idle * 0.06; q = ry(q, ang); n = ry(n, ang); q.y += abs(sin(u.phase)) * 0.02; }
    case 11u: { ang = 0.06 + 0.55 * mv + sin(time * 3.1 + hash * 20.0 + q.y) * 0.07 * (1.0 + mv); q = rx(q, ang); n = rx(n, ang); }
    case 12u: { ang = sin(time * 3.0 + hash * 20.0) * 0.3; q = ry(q, ang); n = ry(n, ang); }
    case 13u: { ang = time * 14.0 * select(1.0, 0.0, dead); q = ry(q, ang); n = ry(n, ang); }
    case 14u: { if (!dead) { q.y += sin(time * 2.2 + hash * 20.0) * 0.06; q = ry(q, time * 0.8); n = ry(n, time * 0.8); } }
    default: {}
  }
  p = q + v.piv; 
  if (!dead) { p.y += abs(sin(u.phase)) * 0.055 * mv * s.height * 0.5; let lean = 0.1 * mv; if (!big) { p = rx(p, lean); } }
  let size = select(0.95 + hash * 0.1, 0.92 + hash * 0.16, big); p *= size;
  if (s.fly > 0.5 && !dead) { let dive = clamp(-u.vel.y * 0.08, -0.4, 0.7); p = rx(p, dive); n = rx(n, dive); }
  var yaw = u.yaw;
  if (dead) { let t = max(time - u.deadT, 0.0); let f = clamp(t * select(2.4, 0.85, big), 0.0, 1.0); let fall = f * f * 1.5 * select(-1.0, 1.0, hash > 0.45); p = rx(p, fall); n = rx(n, fall); p.y += f * s.radius * select(0.3, 0.42, big); let roll = u.spin * f * 0.5; p = rz(p, roll * 0.3); yaw += u.spin * min(t, 0.7) * 1.7; }
  return Posed(ry(p, yaw) + wpos, ry(n, yaw));
}
fn unitPos(i: u32) -> vec3f { return mix(bitcast<vec3f>(snap[i].xyz), units[i].pos, F.sun.w); }
@vertex fn vsUnit(v: VIn, @builtin(instance_index) ii: u32) -> VO {
  let i = vis[base.x + ii]; let u = units[i]; let team = (u.info >> 8u) & 255u; let s = ST[team * NT + (u.info & 255u)]; let r = pose(v, u, i, s, unitPos(i));
  var o: VO; o.clip = F.vp * vec4f(r.p, 1); o.w = r.p; o.n = r.n; let c = u32(v.k.z + 0.5); let dead = ((u.info >> 16u) & 255u) != 0u;
  var col = palette(c, team); col *= select(0.86 + hash1(i * 5u) * 0.28, 0.94 + hash1(i * 5u) * 0.12, c >= 32u); let fin = finish(c); var gl = select(0.0, 1.0, fin == 2u);
  if (dead) { let f = clamp((F.cam.w - u.deadT) * 0.5, 0.0, 1.0); let g = dot(col, vec3f(0.33)); col = mix(col, mix(vec3f(g), col, 0.45) * 0.42, f); gl *= 1.0 - f; }
  o.col = vec4f(col, gl); o.fx = vec3f(u.flash, select(0.0, 1.0, i == u32(F.view.w)), select(0.04, 0.55, fin == 1u) + select(0.0, 0.16, c < 2u)); return o;
}
@vertex fn vsUnitSh(v: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { let i = vis[base.x + ii]; let u = units[i]; let r = pose(v, u, i, ST[((u.info >> 8u) & 255u) * NT + (u.info & 255u)], unitPos(i)); return F.svp * vec4f(r.p, 1); }
@fragment fn fsUnit(i: VO) -> @location(0) vec4f {
  let n = normalize(i.n); let v = normalize(F.cam.xyz - i.w); let sh = shadow(i.w, n); var c = lit(i.col.rgb, n, sh);
  let h = normalize(v + F.sun.xyz); c += F.sunCol.rgb * pow(max(dot(n, h), 0.0), 34.0) * i.fx.z * sh * 1.3;            // lacquer sheen
  c += F.skyLow.rgb * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.1; c += i.col.rgb * i.col.a * (1.6 + 0.5 * sin(F.cam.w * 7.0 + i.w.x));
  c = mix(c, vec3f(1.0, 0.85, 0.7), i.fx.x * 0.25); c += vec3f(0.25, 0.2, 0.1) * i.fx.y; return tone(fog(c, i.w));
}

// ---- scenery ----------------------------------------------------------------------
@vertex fn vsProp(v: VIn, @location(4) at: vec4f, @location(5) r: vec4f) -> VO {
  var p = ry(v.pos * at.w * vec3f(1, r.y, 1), r.x); p.x += sin(F.cam.w * 1.1 + at.x) * 0.012 * p.y * r.z; var o: VO; o.w = p + at.xyz; o.clip = F.vp * vec4f(o.w, 1); o.n = ry(v.n, r.x); let c = u32(v.k.z + 0.5);
  o.col = vec4f(palette(c, 0u) * (0.8 + r.w * 0.45), 0); if (F.skyLow.w == 0.0 && c != 12u) { o.col = vec4f(mix(o.col.rgb, vec3f(0.8, 0.85, 0.92), smoothstep(0.1, 0.7, o.n.y) * 0.85), 0); } o.fx = vec3f(0); return o;
}
@vertex fn vsPropSh(v: VIn, @location(4) at: vec4f, @location(5) r: vec4f) -> @builtin(position) vec4f { return F.svp * vec4f(ry(v.pos * at.w * vec3f(1, r.y, 1), r.x) + at.xyz, 1); }

struct TO { @builtin(position) clip: vec4f, @location(0) w: vec3f }
@vertex fn vsTerrain(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> TO {
  let c = base.xy; let g = vec2u(vi % 65u, vi / 65u); let q = min(c * 64u + g, vec2u(511)); let xz = vec2f(q) * 2.0 - HALF; var o: TO; o.w = vec3f(xz.x, textureLoad(hmap, q, 0).x, xz.y); o.clip = F.vp * vec4f(o.w, 1); return o;
}
@fragment fn fsTerrain(i: TO) -> @location(0) vec4f {
  let p = i.w.xz; let dist = distance(i.w, F.cam.xyz); var n = nrm(p, 1.6); let big = fbm(p * 0.018); let sm = vn(p * 0.55) * 0.6 + vn(p * 2.3) * 0.4; let fine = mix(0.5, vn(p * 9.0), exp(-dist * 0.02));
  var c = mix(lin(F.low.rgb), lin(F.high.rgb), smoothstep(0.3, 0.68, big + (sm - 0.5) * 0.3)); c *= 0.78 + sm * 0.3 + (fine - 0.5) * 0.35;
  let st = 1.0 - n.y; let strata = 0.8 + 0.35 * vn(vec2f(i.w.y * 1.3 + big * 3.0, 0.5)); c = mix(c, lin(F.rock.rgb) * strata * (0.8 + fine * 0.3), smoothstep(0.17, 0.32, st + (sm - 0.5) * 0.08));
  let wl = F.sunCol.w; let beach = 1.0 - smoothstep(0.2, 1.8, i.w.y - wl + (sm - 0.5)); c = mix(c, vec3f(0.36, 0.28, 0.17) * (0.8 + sm * 0.4), beach * step(-40.0, wl)); if (i.w.y < wl) { c *= 0.6; }
  n = normalize(n + vec3f(vn(p * 3.1) - 0.5, 0, vn(p * 3.1 + 40.0) - 0.5) * 0.22 * exp(-dist * 0.012));
  var col = lit(c, n, shadow(i.w, n));
  // placement footprint and order marker are drawn straight into the ground
  if (F.ext.w > 0.0) { let d = p - F.brush.xy; let f = F.brush.zw; let a = dot(d, vec2f(f.y, -f.x)); let b = dot(d, f); let mid = (F.ext.y - F.ext.z) * 0.5; let e = vec2f(abs(a) - F.ext.x, abs(b - mid) - (F.ext.y + F.ext.z) * 0.5); let sd = max(e.x, e.y); let w = max(dist * 0.0022, 0.12);
    let tc = lin(F.brushCol.rgb); if (sd < 0.0) { col = mix(col, tc, 0.2); } col = mix(col, tc * 1.6 + 0.12, 1.0 - smoothstep(w, w * 2.0, abs(sd)));
    let ar = b - F.ext.y - 1.0; let al = max(F.ext.x * 0.18, 2.5); if (ar > 0.0 && abs(a) < (al - ar) ) { col = mix(col, tc * 1.6 + 0.1, 0.85); } }
  if (F.mark.w > 0.0) { let r = distance(p, F.mark.xy); let w = max(dist * 0.0025, 0.15); let k = 1.0 - smoothstep(w, w * 2.0, abs(r - F.mark.z)); col = mix(col, lin(F.brushCol.rgb) * 1.6 + 0.1, k); }
  let edge = abs(length(p) - 402.0); col = mix(col, F.skyLow.rgb, (1.0 - smoothstep(0.15, 0.6, edge)) * 0.35);
  return tone(fog(col, i.w));
}

struct SO { @builtin(position) clip: vec4f, @location(0) ndc: vec2f }
@vertex fn vsSky(@builtin(vertex_index) i: u32) -> SO { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0; return SO(vec4f(p, 0, 1), p); }
@fragment fn fsSky(i: SO) -> @location(0) vec4f {
  let q = F.ivp * vec4f(i.ndc, 0.5, 1); let d = normalize(q.xyz / q.w - F.cam.xyz); var c = sky(d); let s = dot(d, F.sun.xyz); c += F.sunCol.rgb * smoothstep(0.9993, 0.9996, s) * 3.0;
  if (d.y > 0.01) { let p = d.xz / (d.y + 0.12); let k = fbm(p * 1.3 + F.cam.w * 0.004); let m = smoothstep(0.5, 0.78, k) * smoothstep(0.02, 0.22, d.y); let shade = fbm(p * 1.3 + F.sun.xz * 0.12 + F.cam.w * 0.004); c = mix(c, mix(F.skyLow.rgb * 0.8, F.sunCol.rgb * 1.12, clamp(0.6 + (k - shade) * 4.0, 0.0, 1.0)), m * 0.75); }
  return tone(c);
}
@vertex fn vsWater(@builtin(vertex_index) i: u32) -> TO { let q = vec2f(f32(i & 1u), f32((i >> 1u) & 1u)) * 2.0 - 1.0; var o: TO; o.w = vec3f(q.x * 512.0, F.sunCol.w, q.y * 512.0); o.clip = F.vp * vec4f(o.w, 1); return o; }
@fragment fn fsWater(i: TO) -> @location(0) vec4f {
  let p = i.w.xz; let depth = max(F.sunCol.w - hb(p).x, 0.0); let t = F.cam.w; let e = 0.25; let W = p * 0.7 + vec2f(t * 0.5, t * 0.22); let a = fbm(W); let n = normalize(vec3f((a - fbm(W + vec2f(e, 0))) * 0.7, 1, (a - fbm(W + vec2f(0, e))) * 0.7));
  let v = normalize(F.cam.xyz - i.w); let fr = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0); let r = reflect(-v, n); var c = mix(lin(F.water.rgb) * 1.3, sky(vec3f(r.x, abs(r.y), r.z)), fr); c += F.sunCol.rgb * pow(max(dot(r, F.sun.xyz), 0.0), 220.0) * 2.0;
  let foam = (1.0 - smoothstep(0.0, 0.35, depth)) * smoothstep(0.35, 0.6, vn(p * 1.8 + t * 0.6)); c = mix(c, vec3f(0.9), foam * 0.55); return vec4f(tone(fog(c, i.w)).rgb, clamp(0.3 + depth * 0.4 + fr, 0.0, 0.94));
}
struct GO { @builtin(position) clip: vec4f, @location(0) c: vec3f, @location(1) w: vec3f }
@vertex fn vsGrass(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  let N = 220u; let sp = 0.5; let g = vec2f(f32(ii % N), f32(ii / N)) - f32(N) * 0.5; let cell = floor(F.cam.xz / sp) + g; let r = h2(cell); let r2 = h2(cell + 91.0); let p = (cell + vec2f(r, r2)) * sp; let d = distance(p, F.cam.xz); let q = hb(p); var o: GO;
  let patchy = smoothstep(0.35, 0.6, fbm(p * 0.06)); let keep = step(r2, F.skyLow.w * (0.35 + patchy * 0.65)) * (1.0 - smoothstep(34.0, 54.0, d)) * (1.0 - step(0.4, q.y)) * step(F.sunCol.w + 0.7, q.x); 
  let blade = vi / 3u; let k = vi % 3u; let a = r * 6.28 + f32(blade) * 2.1; let hgt = (0.22 + 0.3 * r2) * keep * (0.7 + 0.6 * h2(cell + f32(blade))); let dir = vec2f(cos(a), sin(a)); let wv = sin(F.cam.w * 1.8 + p.x * 0.35 + p.y * 0.2) * 0.12 + 0.08;
  var w = vec3f(p.x + dir.x * 0.12, q.x - 0.02, p.y + dir.y * 0.12); if (k == 2u) { w += vec3f(dir.x * 0.1 + wv, 1, dir.y * 0.1 + wv * 0.4) * vec3f(1, hgt, 1); } else { let s = (f32(k) - 0.5) * 0.07 * keep; w += vec3f(-dir.y * s, 0, dir.x * s); }
  let col = mix(lin(F.low.rgb), lin(F.high.rgb), clamp(fbm(p * 0.018) * 1.4 - 0.25 + r * 0.25, 0.0, 1.0)); let sh = shadow(w, vec3f(0, 1, 0)); o.c = lit(col * select(0.75, 1.5, k == 2u), vec3f(0, 1, 0), sh); o.w = w; o.clip = F.vp * vec4f(w, 1); return o;
}
@fragment fn fsGrass(i: GO) -> @location(0) vec4f { return tone(fog(i.c, i.w)); }

// ---- projectiles + particles ------------------------------------------------------
struct PO { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) c: vec4f, @location(2) @interpolate(flat) m: vec2f, @location(3) w: vec3f }
const Q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
@vertex fn vsProj(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> PO {
  let p = proj[vis[base.x + ii]]; let k = p.info & 15u; if (vi > 5u || (k != 6u && ST[((p.info >> 4u) & 3u) * NT + ((p.info >> 8u) & 255u)].look > 0.0)) { var no: PO; no.clip = vec4f(0, 0, -2, 1); return no; } let q = Q[vi]; let at = p.pos - p.vel * (1.0 - F.sun.w) / 30.0; let v = normalize(p.vel + vec3f(0, 1e-4, 0)); let to = normalize(F.cam.xyz - at); let side = normalize(cross(v, to)); var o: PO; let px = distance(at, F.cam.xyz) / F.view.z;
  var len = 0.45; var wid = max(0.022, px * 0.7); o.c = vec4f(0.16, 0.1, 0.06, 1); o.m = vec2f(0, 0);
  if (k == 2u) { len = 1.5; wid = max(0.03, px * 0.8); o.c = vec4f(1.6, 1.1, 0.5, 0.9); } if (k == 3u) { len = 0.42; wid = 0.42; o.c = vec4f(2.0, 0.6, 0.15, 1); o.m.x = 1.0; } if (k == 7u) { len = 0.55; wid = max(0.2, px * 1.4); o.c = vec4f(glowTint(ST[((p.info >> 4u) & 3u) * NT + ((p.info >> 8u) & 255u)].fx) * 1.7 + 0.04, 0.9); o.m.x = 1.0; } if (k == 6u) { len = 5.5; wid = 2.6; o.c = vec4f(2.6, 1.0, 0.3, 1); o.m.x = 1.0; }
  o.w = at + v * q.y * len + side * q.x * wid; o.uv = q; o.clip = F.vp * vec4f(o.w, 1); return o;
}
@vertex fn vsPart(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> PO {
  let p = parts[ii]; let t = F.cam.w - p.t0; let k = p.info & 255u; let arg = f32(p.info >> 8u); let q = Q[vi]; let r = hash1(ii * 13u + 5u); var o: PO; o.uv = q; o.m = vec2f(1, 0);
  var life = 0.7; if (k == 1u) { life = 1.6; } if (k == 2u) { life = 1.6; } if (k == 3u) { life = 0.8; } if (k == 4u) { life = 0.32; } if (k == 5u) { life = 1.8; } if (k == 6u) { life = 1.3; }
  if (k == 9u) { life = 0.55; if (((u32(ST[arg9(p.info)].look) >> 8u) & 7u) == 4u) { life = 1.3; } }
  if (p.t0 <= 0.0 || t < 0.0 || t > life) { o.clip = vec4f(0, 0, -2, 1); return o; } let f = t / life; var at = p.pos + p.vel * t; var sz = 0.07; let sun = F.sunCol.rgb;
  if (k == 0u) { at.y -= 5.0 * t * t; at = vec3f(at.x + (r - 0.5) * t, at.y, at.z + (fract(r * 7.0) - 0.5) * t); sz = 0.07 * (1.0 - f * 0.5); o.c = vec4f(lin(F.teams[u32(arg) & 3u].rgb) * 1.3 + 0.04, 1); o.m = vec2f(0, 0); }
  if (k == 1u) { at.y -= 6.0 * t * t; sz = 0.12 + r * 0.02 * arg * 0.3; o.c = vec4f(lin(F.low.rgb) * 0.45, 1.0 - f * f); o.m.x = 0.0; }
  if (k == 2u) { at = p.pos + p.vel * (1.0 - exp(-t * 2.0)) * 0.6 + vec3f(0.3, 0.5, 0) * t; sz = 0.25 + f * 0.95; o.c = vec4f(vec3f(0.75, 0.72, 0.68) * sun, 0.5 * (1.0 - f)); if (t < 0.05) { o.c = vec4f(3.0, 1.8, 0.7, 0.3); } }
  if (k == 3u) { at.y -= 3.0 * t * t; sz = (0.3 + r * 0.35) * (1.0 - f) * arg * 0.045 + 0.06; o.c = vec4f(vec3f(2.0, 0.6 * (1.0 - f) + 0.1, 0.06) * (1.0 - f), 0.2); }
  if (k == 4u) { sz = arg * 0.1 * (0.35 + 0.75 * sqrt(f)); at.y += sz * 0.3; o.c = vec4f(vec3f(1.9, 0.62, 0.12) * (1.0 - f), 0.35 * (1.0 - f)); }
  if (k == 5u) { at = p.pos + p.vel * (1.0 - exp(-t * 2.2)) * 0.5; sz = arg * 0.035 * (0.5 + f * 1.4); at.y += sz * 0.4; o.c = vec4f(mix(lin(F.low.rgb), vec3f(0.5, 0.42, 0.33), 0.6) * (0.5 + sun * 0.6), 0.34 * (1.0 - f)); }
  if (k == 6u) { at += vec3f(0.4, 0.7, 0.1) * t; sz = arg * 0.05 * (0.6 + f * 1.8); o.c = vec4f(vec3f(0.24, 0.22, 0.22), 0.4 * (1.0 - f)); }
  if (k == 7u || k == 8u) { let tint = glowTint(f32(p.info >> 8u)); let L = select(0.35, 0.4, k == 8u); if (t > L) { o.clip = vec4f(0, 0, -2, 1); return o; } let g = 1.0 - t / L; sz = select(0.16 * g + 0.03, 0.3 + (1.0 - g) * 0.8, k == 8u); o.c = vec4f((tint * 1.25 + 0.02) * g, 0.45 * g); }
  if (k == 9u) { // the burst of a workshop shot: m.x is 1 + pattern, m.y how far along it is
    let s = ST[arg9(p.info)]; let L = u32(s.look); let kind = (L >> 8u) & 7u; let R = f32(p.info >> 14u) / 40.0; let glow = (L & 16u) != 0u; o.m = vec2f(1.0 + f32(kind), f);
    sz = R * select(select(1.0, 0.35 + 0.65 * sqrt(f), kind == 1u), 0.55 + 0.6 * sqrt(f), kind == 4u); if (kind == 4u) { at.y += R * 0.4 * f; }
    let c = mix(shotTint(s.fx, glow), shotTint(s.fx2, glow), smoothstep(0.1, 0.7, f)); o.c = vec4f(c, select(0.9, 0.35, glow && kind != 4u)); }
  let z = normalize(F.cam.xyz - at); let x = normalize(cross(vec3f(0, 1, 0), z)); let y = cross(z, x); let a = r * 6.28 + t * (r - 0.5) * 8.0 * (1.0 - min(o.m.x, 1.0)); let c = cos(a); let s = sin(a); o.w = at + (x * (q.x * c - q.y * s) + y * (q.x * s + q.y * c)) * sz; o.clip = F.vp * vec4f(o.w, 1); return o;
}
@fragment fn fsPart(i: PO) -> @location(0) vec4f { if (i.m.x > 1.5) { let b = burst(i.uv, u32(i.m.x + 0.5), i.m.y, i.c.rgb); if (b.a < 0.01) { discard; } return vec4f(tone(fog(b.rgb, i.w)).rgb * b.a, b.a * i.c.a); } var a = 1.0; if (i.m.x > 0.5) { a = 1.0 - smoothstep(0.35, 1.0, length(i.uv)); } if (a < 0.01) { discard; } let c = tone(fog(i.c.rgb, i.w)).rgb; return vec4f(c * a * clamp(i.c.a + step(1.0, max(i.c.r, i.c.g)), 0.0, 1.0), a * i.c.a); }

// ---- workshop shots -----------------------------------------------------------------
// Two quads per shot: the trail (0-5), then the body (6-11), both drawn in the fragment shader. Shape numbers follow SHOTS in forge/shot.ts.
struct ShotO { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c1: vec3f, @location(2) @interpolate(flat) c2: vec3f,
  @location(3) @interpolate(flat) k: vec4f, /* shape, or 16 + trail ; glows ; seed ; half length over half width */
  @location(4) @interpolate(flat) d: vec4f, /* body: light in the quad's own axes ; trail: length, metres flown, half width */ @location(5) w: vec3f }
fn arg9(info: u32) -> u32 { return (info >> 8u) & 63u; }
fn shotTint(x: f32, glow: bool) -> vec3f { if (glow) { return glowTint(x) * 1.7 + 0.02; } return lin(rgb24(u32(x))) * (F.sunCol.rgb * 0.7 + 0.3); }
@vertex fn vsShot(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ShotO {
  let id = vis[base.x + ii]; let p = proj[id]; let kind = p.info & 15u; let s = ST[((p.info >> 4u) & 3u) * NT + ((p.info >> 8u) & 255u)]; let L = u32(s.look); var o: ShotO; o.clip = vec4f(0, 0, -2, 1);
  if (L == 0u || kind == 6u) { return o; }
  let shape = L & 15u; let glow = (L & 16u) != 0u; let trail = (L >> 5u) & 7u; let q = Q[vi % 6u]; let at = p.pos - p.vel * (1.0 - F.sun.w) / 30.0; let speed = length(p.vel); let v = (p.vel + vec3f(0, 1e-4, 0)) / max(speed, 1e-3);
  let far = distance(at, F.cam.xyz); let to = (F.cam.xyz - at) / max(far, 1e-3); let hw = max(s.shotSize * 0.5, far / F.view.z * 1.3); let seed = hash1(id * 7u + 3u);
  let sx = normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(to.y) > 0.99), to)); let sy = cross(to, sx);
  let flat_ = v - to * dot(v, to); let sn = length(flat_); let along = select(sy, flat_ / max(sn, 1e-3), sn > 0.03);
  o.c1 = shotTint(s.fx, glow); o.c2 = shotTint(s.fx2, glow); o.k = vec4f(f32(shape), select(0.0, 1.0, glow), seed, 1.0); o.uv = q;
  if (vi < 6u) {
    let leapt = kind == 7u && ((p.info >> 17u) & 7u) < u32(clamp(s.chain, 0.0, 7.0)); // a leap starts with half a second to live
    let flown = speed * (select(select(9.0, 4.0, kind == 7u), 0.5, leapt) - p.life + F.sun.w / 30.0); let T = min(f32((L >> 11u) & 127u) * 0.1, flown); if (trail == 0u || T < 0.05) { return o; }
    let wide = hw * select(0.85, 1.35, trail > 1u); let y = q.y * 0.5 + 0.5; let side = normalize(cross(along, to)); o.uv = vec2f(q.x, y); o.k.x = 16.0 + f32(trail); o.d = vec4f(T, flown, wide, 0); o.w = at - v * T * y + side * q.x * wide;
  } else {
    let round = shape == 4u || shape == 5u || shape == 10u || shape == 11u; let hl = min(hw * select(s.shotLen, 1.0, round), 4.0); let h = max(hl * sn, min(hl, hw)); var up = along;
    if (round) { let a = F.cam.w * s.shotSpin * 6.2832 + select(0.0, seed * 6.28, s.shotSpin != 0.0 || shape == 11u); up = sy * cos(a) + sx * sin(a); }
    let side = cross(up, to); o.k.w = h / hw; o.uv = vec2f(q.x * 1.5, q.y * (o.k.w + 0.5)); o.d = vec4f(dot(F.sun.xyz, side), dot(F.sun.xyz, up), dot(F.sun.xyz, to), 0); o.w = at + (side * o.uv.x + up * o.uv.y) * hw;
  }
  o.clip = F.vp * vec4f(o.w, 1); return o;
}
// distance to the outline in half widths, how much of the second colour, and a bulge for shading
fn shotShape(shape: u32, q: vec2f, L: f32, seed: f32) -> vec3f {
  let y = q.y / L; let ax = abs(q.x); let r = length(q); let t = F.cam.w;
  switch shape {
    case 1u: { let e = length(vec2f(q.x, max(abs(q.y) - max(L - 1.0, 0.0), 0.0) / min(L, 1.0))); return vec3f(e - 1.0, smoothstep(0.35, 1.0, e), 1.0); }
    case 2u: { let tip = min(1.2, L); let shaft = max(ax - 0.13, abs(q.y + tip * 0.5) - L + tip * 0.5); let head = max((ax - 0.62 * (L - q.y) / tip) * 0.85, L - tip - q.y); let vane = max(max(ax - 0.6, -(q.y + L)), max(q.y + L - tip * 0.8 - (0.6 - ax) * -0.6, 0.05 - ax)); let d = min(head, vane); return vec3f(min(shaft, d), select(0.0, 1.0, d < shaft), 0.4); }
    case 3u: { let e = length(vec2f(q.x, max(abs(q.y) - max(L - 0.5, 0.0), 0.0))); return vec3f(e - 0.5, smoothstep(0.1, 0.5, e), 1.0); }
    case 4u: { let a = abs(fract(atan2(q.x, q.y) / 1.2566 + 0.5) - 0.5) * 1.2566; let e = vec2f(cos(a), sin(a)) * r - vec2f(1, 0); let n = vec2f(0.468, 0.884); return vec3f(dot(e, n), smoothstep(0.2, 0.75, r), 0.2); }
    case 5u: { let e = abs(r - 0.78); return vec3f(e - 0.2, smoothstep(0.02, 0.2, e), 0.3); }
    case 6u: { let e = vec2f(q.x, y); let d = select(max(length(e) - 1.0, 0.95 - length(e + vec2f(0, 0.5))), length(vec2f(ax - 0.94, y + 0.35)), y < -0.35); return vec3f(d * min(L, 1.0), smoothstep(0.75, 0.2, y + 0.45 * ax), 0.3); }
    case 7u: { let k = select(0.45, 1.0, y > 0.25); let d = (ax + max(abs(y - 0.25) - 0.0, 0.0) / select(1.25, 0.75, y > 0.25) - 1.0) * 0.75; return vec3f(d, select(0.15, 0.75, q.x > 0.0) * k + select(0.0, 0.25, ax < 0.16), 0.0); }
    case 8u: { let front = max(L - 1.0, 0.0); let h = clamp((front - q.y) / max(front + L, 0.2), 0.0, 1.0); let wob = (vn(vec2f(q.y * 1.3 + t * 11.0, seed * 40.0)) - 0.5) * 1.3 * h; let w = pow(1.0 - h, 0.75) * (1.0 + (vn(vec2f(q.y * 2.4 + t * 16.0, seed * 90.0 + select(0.0, 7.0, q.x > wob))) - 0.5) * 0.7 * smoothstep(0.0, 0.3, h));
      let d = select(max(abs(q.x - wob) - w, -(q.y + L)), length(vec2f(q.x, (q.y - front) / min(L, 1.0))) - 1.0, q.y > front); return vec3f(d, clamp(h * 1.1 + smoothstep(-0.5, 0.0, d) * 0.6, 0.0, 1.0), 1.0); }
    case 9u: { let g = (q.y + L) * 1.1; let j = floor(g); let step_ = floor(t * 16.0) * 17.0 + seed * 900.0; let x0 = mix(h2(vec2f(j, step_)), h2(vec2f(j + 1.0, step_)), fract(g)) * 1.5 - 0.75; let end = 1.0 - smoothstep(0.55, 1.0, abs(y)); let d = max(abs(q.x - x0 * end) * 0.72 - 0.11 * end, 0.0) + max(abs(q.y) - L * 0.94, 0.0) + min(abs(q.x - x0 * end) * 0.72 - 0.11 * end, 0.0); return vec3f(d, smoothstep(-0.1, 0.02, d), 0.0); }
    case 10u: { let a = atan2(q.x, q.y) + r * 0.7; let c = abs(cos(a * 2.0)); let d = (r - mix(0.34, 1.0, pow(c, 5.0))) * 0.55; return vec3f(max(d, 0.14 - r), select(0.0, 1.0, r < 0.34), 0.2); }
    default: { let a = atan2(q.x, q.y); let n = 0.86 + 0.1 * sin(a * 3.0 + seed * 30.0) + 0.07 * sin(a * 5.0 + seed * 70.0); return vec3f(r - n, smoothstep(0.42, 0.62, vn(q * 2.6 + seed * 60.0)) * 0.8, 1.0); }
  }
}
@fragment fn fsShot(i: ShotO) -> @location(0) vec4f {
  let fw = max(length(fwidth(i.uv)) * 0.6, 0.004); let glow = i.k.y > 0.5; let seed = i.k.z; var c = i.c1; var a = 0.0; var op = 0.9;
  if (i.k.x > 16.5) { // trail: uv.y is 0 at the shot, 1 at the far end ; s stays put in the world
    let kind = u32(i.k.x - 15.5); let x = i.uv.x; let y = i.uv.y; let ax = abs(x); let W = max(i.d.z, 0.02); let s = (i.d.y - y * i.d.x) / W; c = mix(i.c1, i.c2, y); op = select(0.8, 0.4, glow);
    if (kind == 1u) { let w = 1.0 - y * 0.75; a = pow(clamp(1.0 - ax / w, 0.0, 1.0), 1.3) * pow(1.0 - y, 1.2) * 0.9; }
    if (kind == 2u) { let n = vn(vec2f(x * 1.6 + seed * 50.0, s * 1.1)) * 0.65 + vn(vec2f(x * 3.7, s * 2.6 + seed * 20.0)) * 0.35; let w = mix(0.4, 1.0, sqrt(y)); a = smoothstep(1.0, 0.25, ax / w + (n - 0.3) * 0.9) * (1.0 - y) * 0.75; c = mix(mix(i.c1, i.c2, smoothstep(0.0, 0.35, y)), i.c2, 0.3) * (0.7 + n * 0.5); op = 0.85; }
    if (kind == 3u) { let g = vec2f(x * 2.0, s * 1.6 + h2(vec2f(floor(x * 2.0), seed * 77.0)) * 5.0); let j = floor(g); let h = h2(j + seed * 91.0); let e = fract(g) - vec2f(0.3 + 0.4 * h, 0.3 + 0.4 * fract(h * 9.0)); let tw = 0.5 + 0.5 * sin(F.cam.w * 14.0 + h * 60.0); a = smoothstep(0.3, 0.05, length(e)) * step(0.35, h) * tw * (1.0 - y) * smoothstep(1.0, 0.8, ax); c = select(i.c1, i.c2, h > 0.65) * 1.25; }
    if (kind == 4u) { let ph = s * 1.5; let e = vec2f(abs(x - 0.7 * sin(ph)), abs(x + 0.7 * sin(ph))); let l = smoothstep(vec2f(0.3), vec2f(0.05), e); a = max(l.x, l.y) * (1.0 - y); c = select(i.c2, i.c1, l.x > l.y); }
    a *= smoothstep(0.1, 1.1, y * i.d.x / W); // comes in softly behind the shot
  } else {
    let r = shotShape(u32(i.k.x + 0.5), i.uv, i.k.w, seed); a = 1.0 - smoothstep(-fw, fw, r.x); c = mix(i.c1, i.c2, clamp(r.y, 0.0, 1.0));
    if (glow) { c = mix(c, vec3f(max(c.r, max(c.g, c.b))) * 1.15, smoothstep(-0.2, -1.0, r.x) * 0.5); let edge = clamp(min(1.5 - abs(i.uv.x), i.k.w + 0.5 - abs(i.uv.y)) * 3.0, 0.0, 1.0); let halo = pow(clamp(1.0 - r.x / 0.48, 0.0, 1.0), 2.4) * 0.5 * edge; op = mix(0.35, 0.9, a); if (halo > a) { c = mix(i.c1, i.c2, 0.4); } a = max(a, halo); }
    else { let e = i.uv / vec2f(1.0, max(i.k.w, 0.2)); let n = normalize(vec3f(e * r.z, sqrt(max(1.0 - dot(e, e) * r.z, 0.08)))); c *= 0.55 + 0.75 * max(dot(n, i.d.xyz), 0.0); op = 1.0; }
  }
  if (a < 0.012) { discard; } return vec4f(tone(fog(c, i.w)).rgb * a, a * op);
}
// 2 flash, 3 ring, 4 sparks, 5 smoke. f runs from 0 to 1 over the life of the burst.
fn burst(uv: vec2f, kind: u32, f: f32, tint: vec3f) -> vec4f {
  let r = length(uv); let out = 1.0 - f; let ang = atan2(uv.y, uv.x);
  if (kind == 2u) { let ray = pow(abs(cos(ang * 3.0)), 14.0) * 0.6; let a = clamp(pow(clamp(1.0 - r, 0.0, 1.0), 1.6) * (1.0 + ray * 2.0), 0.0, 1.0) * out * out; return vec4f(mix(tint, vec3f(max(tint.r, max(tint.g, tint.b))), smoothstep(0.35, 0.0, r) * 0.6), a); }
  if (kind == 3u) { let R = sqrt(f) * 0.88; let e = abs(r - R); return vec4f(tint, max(smoothstep(0.1, 0.0, e), smoothstep(R, 0.0, r) * 0.22 * out) * out); }
  if (kind == 4u) { let g = ang / 6.2832 * 13.0 + 13.0; let h = h2(vec2f(floor(g), 3.0)); let R = (1.0 - out * out) * (0.35 + 0.6 * h); let e = vec2f((fract(g) - 0.5) * 0.483 * r, (r - R) * 0.35); return vec4f(tint * 1.2, smoothstep(0.05, 0.012, length(e)) * out); }
  let n = vn(uv * 2.3 + 9.0) * 0.6 + vn(uv * 5.0) * 0.4; return vec4f(tint * (0.45 + 0.45 * n), smoothstep(1.0, 0.3, r + (n - 0.4) * 0.7) * out * 0.5);
}
