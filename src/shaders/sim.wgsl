struct Params {
  dt: f32, time: f32, tick: u32, count: u32,
  orders: array<vec4f, 4>,
  possessed: u32, inFlags: u32, inYaw: f32, inPitch: f32,
  move_: vec4f, cam: vec4f, inject: vec4f,
}
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<uniform> ST: array<Stats, 64>;
@group(0) @binding(2) var<storage, read_write> units: array<Unit>;
@group(0) @binding(3) var<storage, read_write> snap: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> grid: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> sorted: array<vec4u>;
@group(0) @binding(6) var<storage, read_write> hits: array<atomic<i32>>;
@group(0) @binding(7) var<storage, read_write> flow: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> proj: array<Proj>;
@group(0) @binding(9) var<storage, read_write> parts: array<Part>;
@group(0) @binding(10) var hmap: texture_2d<f32>;

const G = 256u; const NC = 65536u;
const START = 65536u; const BLK = 131073u; const MASK = 131329u; // regions of grid[]
const HDR = 128u;        // hits[] header: 0 proj head, 1 particle head, 2 sorted overflow, 3 clashes, 4 shots, 5 blasts, 6 deaths, 8.. alive[team*10+type]
const NPROJ = 131072u; const NPART = 65536u;
const DEADBIT = 0x80000000u; const BIGBIT = 0x40000000u;

fn hb(p: vec2f) -> vec2f {
  let u = clamp((p + HALF) / 2.0, vec2f(0), vec2f(510.99)); let i = vec2u(u); let f = fract(u);
  let a = textureLoad(hmap, i, 0).xy; let b = textureLoad(hmap, i + vec2u(1, 0), 0).xy;
  let c = textureLoad(hmap, i + vec2u(0, 1), 0).xy; let d = textureLoad(hmap, i + vec2u(1, 1), 0).xy;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
struct Snap { p: vec3f, m: u32 }
fn snapAt(i: u32) -> Snap { let s = snap[i]; return Snap(bitcast<vec3f>(s.xyz), s.w); }
fn cellOf(p: vec2f) -> vec2i { return clamp(vec2i(floor((p + HALF) / 4.0)), vec2i(0), vec2i(255)); }
fn navOf(p: vec2f) -> vec2i { return clamp(vec2i(floor((p + HALF) / 8.0)), vec2i(0), vec2i(127)); }
fn cid(c: vec2i) -> u32 { return u32(c.y) * G + u32(c.x); }
fn tt(info: u32) -> u32 { return ((info >> 8u) & 255u) * NT + (info & 255u); }
fn rnd(i: u32, k: u32) -> f32 { return hash1(i * 7919u + P.tick * 104729u + k * 6151u); }
fn stat(i: u32) { atomicAdd(&hits[i], 1); }
fn near(p: vec3f) -> bool { return distance(p, P.cam.xyz) < 90.0; }

fn emitProj(p: vec3f, v: vec3f, info: u32, life: f32) { let k = u32(atomicAdd(&hits[0], 1)) % NPROJ; proj[k] = Proj(p, info, v, life); }
fn emitPart(p: vec3f, v: vec3f, kind: u32, team: u32) { let k = u32(atomicAdd(&hits[1], 1)) % NPART; parts[k] = Part(p, P.time, v, kind | (team << 8u)); }
fn hurt(j: u32, dmg: f32, imp: vec3f, by: u32) {
  let o = HDR + j * 4u;
  atomicAdd(&hits[o], i32(dmg * 16.0));
  let m = clamp(imp, vec3f(-400), vec3f(400));
  atomicAdd(&hits[o + 1u], i32(m.x * 64.0)); atomicAdd(&hits[o + 2u], i32(m.z * 64.0));
  if (by != NONE) { atomicStore(&hits[o + 3u], i32(by) + 1); }
}
fn mitig(d: f32, armor: f32) -> f32 { return max(d - armor, d * 0.2); }

// ---- grid build -------------------------------------------------------------
@compute @workgroup_size(64) fn clearMask(@builtin(global_invocation_id) g: vec3u) { if (g.x < 16384u) { atomicStore(&grid[MASK + g.x], 0u); } }

fn span(p: vec2f, i: u32) -> vec4i { // cells a unit is inserted in; large bodies cover every cell they could touch
  let s = ST[tt(units[i].info)];
  if (s.radius < 1.2) { let c = cellOf(p); return vec4i(c, c); }
  let e = min(s.radius + 3.0, 9.0); return vec4i(cellOf(p - e), cellOf(p + e));
}
@compute @workgroup_size(64) fn snapshot(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= P.count) { return; }
  let u = units[i]; let st = (u.info >> 16u) & 255u;
  var m = u.info & 0xffffu; if (st != 0u) { m |= DEADBIT; }
  let big = ST[tt(u.info)].radius >= 1.2; if (big) { m |= BIGBIT; }
  snap[i] = vec4u(bitcast<vec3u>(u.pos), m);
  if (st != 0u) { return; }
  let r = span(u.pos.xz, i);
  for (var y = r.y; y <= r.w; y++) { for (var x = r.x; x <= r.z; x++) { atomicAdd(&grid[cid(vec2i(x, y))], 1u); } }
  let n = navOf(u.pos.xz);
  atomicOr(&grid[MASK + u32(n.y * 128 + n.x)], 1u << ((u.info >> 8u) & 255u));
}
@compute @workgroup_size(64) fn prefixA(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= 256u) { return; } var s = 0u;
  for (var i = 0u; i < 256u; i++) { s += atomicLoad(&grid[g.x * 256u + i]); }
  atomicStore(&grid[BLK + g.x], s);
}
@compute @workgroup_size(1) fn prefixB() { var r = 0u; for (var i = 0u; i < 256u; i++) { let v = atomicLoad(&grid[BLK + i]); atomicStore(&grid[BLK + i], r); r += v; } atomicStore(&grid[START + NC], r); }
@compute @workgroup_size(64) fn prefixC(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= 256u) { return; } var r = atomicLoad(&grid[BLK + g.x]);
  for (var i = 0u; i < 256u; i++) { let c = g.x * 256u + i; atomicStore(&grid[START + c], r); r += atomicLoad(&grid[c]); }
}
@compute @workgroup_size(64) fn scatter(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= P.count) { return; }
  let s = snapAt(i); let m = s.m; if ((m & DEADBIT) != 0u) { return; }
  let r = span(s.p.xz, i); let cap = arrayLength(&sorted);
  for (var y = r.y; y <= r.w; y++) { for (var x = r.x; x <= r.z; x++) {
    let c = cid(vec2i(x, y)); let k = atomicSub(&grid[c], 1u) - 1u; let d = atomicLoad(&grid[START + c]) + k;
    // y is packed next to the unit's meta bits: xz stay full precision, y is quantised to 1/32 m
    if (d < cap) { sorted[d] = vec4u(bitcast<u32>(s.p.x), bitcast<u32>(s.p.z), i, (m & 0xc0000000u) | (m & 0xfu) | (((m >> 8u) & 3u) << 4u) | (u32(clamp(s.p.y + 200.0, 0.0, 1000.0) * 32.0) << 8u)); }
  } }
}
struct Ent { p: vec3f, id: u32, tt: u32, team: u32, big: bool }
fn ent(k: u32) -> Ent {
  let s = sorted[k]; let m = s.w; var e: Ent;
  e.p = vec3f(bitcast<f32>(s.x), f32((m >> 8u) & 0xffffu) / 32.0 - 200.0, bitcast<f32>(s.y)); e.id = s.z; e.team = (m >> 4u) & 3u;
  e.tt = e.team * NT + (m & 15u); e.big = (m & BIGBIT) != 0u; return e;
}
fn range(c: vec2i, cap: u32) -> vec2u {
  if (any(c < vec2i(0)) || any(c > vec2i(255))) { return vec2u(0); }
  let a = atomicLoad(&grid[START + cid(c)]); let b = min(atomicLoad(&grid[START + cid(c) + 1u]), arrayLength(&sorted)); return vec2u(a, min(b, a + cap));
}

// ---- think: steering, targeting, attacks. Reads only the snapshot of others. ---
fn ballistic(a: vec3f, b: vec3f, hs: f32, g: f32) -> vec3f { let d = b - a; let T = max(length(d.xz) / hs, 0.15); return vec3f(d.x / T, d.y / T + 0.5 * g * T, d.z / T); }

// heading along a travel-cost layer: straight when the way is clear, otherwise downhill around obstacles
fn route(me: vec2f, goal: vec2f, layer: u32, fly: bool) -> vec2f {
  let nc = navOf(me); let here = flow[u32(nc.y * 128 + nc.x) + layer * 16384u].x; let dir = goal - me; let dl = max(length(dir), 1e-3);
  if (fly || here > 1e8 || here < dl * 1.14 + 10.0) { return dir / dl; }
  var gsum = vec2f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let n = nc + vec2i(x, y); if ((x == 0 && y == 0) || any(n < vec2i(0)) || any(n > vec2i(127))) { continue; }
    let v = flow[u32(n.y * 128 + n.x) + layer * 16384u].x; if (v < 1e8) { let o = vec2f(f32(x), f32(y)); gsum += normalize(o) * clamp(here - v, -30.0, 30.0) / length(o); } } }
  return select(dir / dl, normalize(gsum), length(gsum) > 0.01);
}
@compute @workgroup_size(64) fn think(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= P.count) { return; }
  var u = units[i]; if (((u.info >> 16u) & 255u) != 0u) { return; }
  let team = (u.info >> 8u) & 255u; let ty = u.info & 255u; let s = ST[team * NT + ty]; let kind = u32(s.kind);
  let me = u.pos; let fly = s.fly > 0.5; let big = s.radius >= 1.2;
  let mine = i == P.possessed;
  let ground = hb(me.xz).x;
  let air = !fly && me.y > ground + 0.35;
  let face = vec2f(sin(u.yaw), cos(u.yaw));

  // neighbours: separation + nearest enemy
  let c0 = cellOf(me.xz); var push = vec2f(0); var best = NONE; var bestD = 1e9; var crowd = 0.0;
  let rr = select(1, 2, big || s.reach > 2.5);
  let deep = (P.tick + i) % 8u == 0u; let R = select(rr, max(rr, 4), deep && u.tgt == NONE);
  for (var y = -R; y <= R; y++) { for (var x = -R; x <= R; x++) {
    let inner = max(abs(x), abs(y)) <= 1; let q = range(c0 + vec2i(x, y), select(12u, 48u, inner));
    for (var k = q.x; k < q.y; k++) {
      let e = ent(k); if (e.id == i) { continue; }
      let o = ST[e.tt]; let d = me.xz - e.p.xz; let l = length(d); let gap = l - s.radius - o.radius; let dy = e.p.y - me.y;
      let same = e.team == team;
      let lev = dy < s.height + 0.5 && -dy < o.height + 0.5;
      if (!same) { let far = gap + max(abs(dy) - 3.0, 0.0) * 0.5; if (far < bestD) { bestD = far; best = e.id; } }
      if (e.big && (x != 0 || y != 0)) { continue; }
      if (inner && lev && gap < 0.0) {
        let n = select(d / max(l, 1e-4), vec2f(cos(f32(i)), sin(f32(i))), l < 1e-3);
        push -= n * gap * clamp(o.mass / (o.mass + s.mass), 0.02, 0.98);
      }
      if (inner && same && gap < 0.45 && dot(-d, face) > 0.35 * l) { crowd += 1.0; }
    }
  } }
  let pl = length(push); let maxPush = 0.16 + s.radius * 0.1; if (pl > maxPush) { push *= maxPush / pl; }

  // keep a living target, prefer whatever is closest
  var tgt = u.tgt;
  if (tgt != NONE) { let t = snapAt(tgt); if ((t.m & DEADBIT) != 0u || distance(t.p.xz, me.xz) > max(s.range * 1.15, 24.0)) { tgt = NONE; } }
  if (best != NONE && (tgt == NONE || bestD < 2.5 || (P.tick + i) % 16u == 0u)) { tgt = best; }

  let nc = navOf(me.xz); let f = flow[u32(nc.y * 128 + nc.x) + team * 16384u];
  let seedD = distance(f.yz, me.xz); let ord = P.orders[team]; let ranged = s.range > 0.0;
  // ranged units pick a random body out of the nearest hostile area
  if (ranged && !mine && f.x < 1e8 && seedD < s.range * 1.05 && bestD > 6.0 && (tgt == NONE || u.cd <= 0.0)) {
    let base = cellOf(f.yz - 2.0); let off = u32(rnd(i, 1u) * 4.0);
    for (var a = 0u; a < 4u; a++) { let w = (a + off) & 3u; let q = range(base + vec2i(i32(w & 1u), i32(w >> 1u)), 64u); let n = q.y - q.x; if (n == 0u) { continue; }
      let st0 = u32(rnd(i, 2u) * f32(n)); var hit = false;
      for (var b = 0u; b < min(n, 10u); b++) { let e = ent(q.x + (st0 + b) % n); if (e.team != team) { tgt = e.id; hit = true; break; } }
      if (hit) { break; } }
  }

  var want = vec2f(0); var aim = vec2f(0); var inReach = false; var tp = vec3f(0); var to = ST[0]; var ttt = 0u; var td = 1e9;
  if (tgt != NONE) { let t = snapAt(tgt); tp = t.p; ttt = tt(t.m & 0xffffu); to = ST[ttt];
    let d = tp.xz - me.xz; let l = max(length(d), 1e-3); td = l - s.radius - to.radius; aim = d / l;
    let vert = tp.y - me.y;
    if (ranged) { inReach = l < s.range; } else { inReach = td < s.reach && vert < s.height + s.reach && -vert < to.height + s.reach; }
  }
  let hash = hash1(i);
  if (mine) {
    want = P.move_.xy; aim = vec2f(sin(P.inYaw), cos(P.inYaw));
  } else {
    let hold = ord.x == 1.0; let moving = ord.x == 2.0 && distance(ord.yz, me.xz) > 18.0 + sqrt(f32(P.count)) * 0.18 * hash;
    if (inReach && !(moving && ranged)) { want = vec2f(0); if ((fly && !ranged) || (kind == 7u && td > 0.4)) { want = aim * 0.35; } }
    else if (tgt != NONE && !ranged && td < select(20.0, 9.0, hold || moving)) { want = aim; }
    else if (moving) { want = route(me.xz, ord.yz, team + 4u, fly); }
    else if (hold || ord.x == 2.0) { want = vec2f(0); }
    else if (f.x < 1e8) {
      // aim at the nearest point of the hostile cell, not its centre, so a line advances as a line
      let jit = (vec2f(hash, hash1(i + 9u)) - 0.5) * 3.0; var goal = clamp(me.xz, f.yz - 4.0, f.yz + 4.0) + jit; if (seedD < 6.0) { goal = f.yz + jit * 2.0; }
      let dir = goal - me.xz; let dl = max(length(dir), 1e-3);
      want = route(me.xz, goal, team, fly);
      // loosen ranks so whole armies do not collapse to one point
      let sw = (hash - 0.5) * clamp(dl / 60.0, 0.0, 1.0) * 0.7; want = normalize(want + vec2f(want.y, -want.x) * sw);
    }
    if (crowd > 0.0 && any(want != vec2f(0)) && !big) { // blocked by own rank: spill sideways
      let side = select(-1.0, 1.0, hash > 0.5); want = want * max(1.0 - crowd * 0.22, 0.25) + vec2f(want.y, -want.x) * side * min(crowd * 0.13, 0.4);
    }
  }
  if (!air) {
    let sp = s.speed * select(0.92 + hash * 0.16, 1.25, mine);
    let a = clamp(s.accel * P.dt, 0.0, 1.0);
    u.vel.x += (want.x * sp - u.vel.x) * a; u.vel.z += (want.y * sp - u.vel.z) * a;
    u.pos.x += push.x; u.pos.z += push.y;
    if (fly) {
      let g2 = max(ground, -0.5); var alt = g2 + select(11.0 + hash * 6.0, 2.1 + hash * 0.5, ranged); // hovering shooters stay within reach of blades
      if (!ranged && tgt != NONE && td < 14.0) { alt = tp.y + min(to.height * 0.6, 5.0); }
      if (mine) { alt = g2 + select(9.0, 5.0, ranged); if ((P.inFlags & 1u) != 0u) { alt = g2 + select(1.6, 5.0, ranged); } }
      u.vel.y += (clamp((alt - me.y) * 2.0, -11.0, 7.0) - u.vel.y) * 0.18;
    }
    if (mine && (P.inFlags & 2u) != 0u && !fly) { u.vel.y = 6.5; u.pos.y += 0.4; }
    var look = aim; if (!mine && (tgt == NONE || !inReach)) { look = select(aim, u.vel.xz, length(u.vel.xz) > 0.3); }
    if (length(look) > 0.01) { let y = atan2(look.x, look.y); var dy = y - u.yaw; dy -= round(dy / 6.2831853) * 6.2831853; u.yaw += clamp(dy, -1.0, 1.0) * select(0.3, 0.12, big); }
  }

  // attacks: wind up, then land the blow when the cooldown crosses the strike mark
  let wind = min(s.period * 0.35, 0.45); let mark = s.period - wind; let before = u.cd; u.cd -= P.dt * select(1.0, 1.7, mine);
  let fire = select(inReach, (P.inFlags & 1u) != 0u, mine);
  if (u.cd <= 0.0) { u.cd = max(u.cd, 0.0); if (fire && !air) { u.cd = s.period * select(1.001 + 0.14 * rnd(i, 5u), 1.001, mine); } }
  if (before > mark && u.cd <= mark && u.cd > 0.0) {
    let boost = select(1.0, 4.0, mine); let tagTeam = (team << 4u) | (ty << 8u) | select(0u, 0x10000u, mine);
    let magic = kind == 8u; let pk = select(kind, 7u | (u32(clamp(s.chain, 0.0, 7.0)) << 17u), magic); let fw = vec3f(sin(u.yaw), 0.0, cos(u.yaw));
    if (kind == 1u || kind == 2u || kind == 3u || magic) {
      let muzzle = me + fw * (s.radius + 0.3) + vec3f(0, s.height * 0.75 + select(0.0, 0.5, kind == 3u), 0); let gr = select(select(9.8, 3.0, kind == 2u), 0.0, magic); var v = vec3f(0);
      if (mine) { let e = P.inPitch; let d = vec3f(sin(P.inYaw) * cos(e), sin(e), cos(P.inYaw) * cos(e));
        // walk the crosshair ray to chest height above the ground, then solve the arc to that point
        var at = P.cam.xyz + d * s.range; let near0 = distance(P.cam.xyz, me) + 2.0;
        for (var k = 0.0; k < s.range; k += 1.0) { let q = P.cam.xyz + d * (near0 + k); if (q.y < hb(q.xz).x + 1.0) { at = q; break; } }
        v = ballistic(muzzle, at, s.shotSpeed * 1.5, gr); }
      else if (tgt != NONE) {
        let l = distance(tp.xz, me.xz); let er = l * select(0.035, 0.012, kind == 2u || magic) + 0.15; let a = rnd(i, 6u) * 6.283; let r = sqrt(rnd(i, 7u)) * er;
        let T = l / s.shotSpeed; let lead = units[tgt].vel.xz * min(T, 2.0) * 0.55;
        v = ballistic(muzzle, tp + vec3f(cos(a) * r + lead.x, to.height * 0.55, sin(a) * r + lead.y), s.shotSpeed, gr);
      }
      if (any(v != vec3f(0))) { emitProj(muzzle, v, pk | tagTeam, select(9.0, 4.0, magic)); if (near(me)) { stat(4u); }
        if (magic) { emitPart(muzzle, vec3f(0, 0.6, 0), 7u, u32(s.fx)); }
        else if (s.look > 0.0 && kind != 1u && (u32(s.look) & 16u) != 0u) { emitPart(muzzle, fw * 1.5, 7u, u32(s.fx)); }
        else if (kind == 2u || kind == 3u) { emitPart(muzzle + fw * 0.7, fw * 2.0 + vec3f(0, 1, 0), 2u, team); emitPart(muzzle + fw, fw * 3.5 + vec3f(0, 0.6, 0), 2u, team); } }
    } else if (kind == 4u) { if (inReach || mine) { u.hp = -1.0; } }
    else if (kind == 5u) { let at = me + fw * (s.radius + 1.8); emitProj(vec3f(at.x, hb(at.xz).x + 0.5, at.z), fw, 5u | tagTeam, boost); if (near(me)) { stat(5u); } }
    else {
      var v = tgt; var ok = inReach; if (mine) { v = best; ok = best != NONE && bestD < s.reach + 1.2; }
      if (ok && v != NONE) {
        let t = snapAt(v); let o = ST[tt(t.m & 0xffffu)]; let large = o.radius > 0.8;
        let charge = 1.0 + select(0.0, 1.3, kind == 7u) * clamp(length(u.vel.xz) / max(s.speed, 1.0), 0.0, 1.0);
        let d = mitig(s.damage * (0.8 + 0.4 * rnd(i, 8u)) * select(1.0, s.antiLarge, large) * charge * boost, o.armor);
        let dir = normalize(vec3f(t.p.x - me.x, 0.001, t.p.z - me.z)); hurt(v, d, dir * s.knock * charge * boost, i);
        if (hash1(i + P.tick) < 0.35) { emitPart(t.p + vec3f(0, o.height * 0.6, 0) - dir * o.radius, -dir * 1.5 + vec3f(rnd(i, 3u) - 0.5, 2.5, rnd(i, 4u) - 0.5) * 1.6, 0u, (t.m >> 8u) & 255u); }
        if (near(me)) { stat(3u); }
      }
    }
  }
  u.tgt = tgt; units[i] = u;
}

// ---- projectiles ----------------------------------------------------------------
fn boom(p: vec3f, r: f32, dmg: f32, knock: f32, team: u32, ff: bool, by: u32) {
  let n = i32(ceil(r / 4.0)); let c = cellOf(p.xz);
  for (var y = -n; y <= n; y++) { for (var x = -n; x <= n; x++) { let q = range(c + vec2i(x, y), 96u);
    for (var k = q.x; k < q.y; k++) { let e = ent(k); if ((e.team == team && !ff) || (e.big && (x != 0 || y != 0))) { continue; }
      let o = ST[e.tt]; let d = vec3f(e.p.x, e.p.y + min(o.height * 0.5, 1.0), e.p.z) - p; let l = max(length(d) - o.radius, 0.0);
      if (l < r) { let f = 1.0 - 0.6 * l / r; hurt(e.id, mitig(dmg * f, o.armor), normalize(d + vec3f(0.001, 0, 0)) * knock * f, by); } } } }
}
fn blastFx(p: vec3f, r: f32, seed: u32) {
  if (near(p)) { stat(5u); }
  emitPart(p, vec3f(0, 0, 0), 4u, u32(r * 10.0));
  for (var a = 0u; a < 9u; a++) { let t = f32(a) * 0.698 + rnd(seed, a) * 0.7; let up = 3.0 + rnd(seed, a + 20u) * r * 1.5; let o = 1.0 + rnd(seed, a + 40u) * r;
    emitPart(p, vec3f(cos(t) * o, up, sin(t) * o), select(1u, 3u, a % 3u == 0u), u32(r * 10.0)); }
}
// workshop shots: one quad that draws the whole burst, sized by the blast when there is one
fn impactFx(p: vec3f, s: Stats, tt: u32, kind: u32, seed: u32) {
  let L = u32(s.look); let big = s.blast > 0.2 && (kind == 3u || kind == 7u); let m = f32((L >> 18u) & 63u) * 0.1; let r = select(0.5 * m, s.blast * min(m, 1.3) * 0.8, big);
  if (((L >> 8u) & 7u) != 0u && r > 0.0) { emitPart(p, vec3f(0), 9u, tt | (u32(min(r, 25.0) * 40.0) << 6u)); }
  if (big) { if (near(p)) { stat(5u); } for (var a = 0u; a < 4u; a++) { let t = f32(a) * 1.57 + rnd(seed, a) * 1.5; let o = 1.0 + rnd(seed, a + 40u) * s.blast; emitPart(p, vec3f(cos(t) * o, 3.0 + rnd(seed, a + 20u) * s.blast * 1.5, sin(t) * o), 1u, u32(s.blast * 10.0)); } }
}
// a bolt with leaps left jumps to the closest other enemy
fn leap(p: Proj, from_: Ent, s: Stats, team: u32) {
  let left = (p.info >> 17u) & 7u; if (left == 0u) { return; } let c = cellOf(p.pos.xz); var best = vec3f(0); var bd = 7.5;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = range(c + vec2i(x, y), 24u);
    for (var k = q.x; k < q.y; k++) { let e = ent(k); if (e.team == team || e.id == from_.id) { continue; } let d = distance(e.p, from_.p) + rnd(e.id, 11u) * 2.5; if (d < bd && d > 0.3) { bd = d; best = e.p + vec3f(0, ST[e.tt].height * 0.5, 0); } } } }
  if (bd < 7.5) { let d = normalize(best - p.pos); emitProj(p.pos + d * (ST[from_.tt].radius + 0.5), d * 30.0, (p.info & 0x1ffffu) | ((left - 1u) << 17u), 0.5); }
}
@compute @workgroup_size(64) fn projectiles(@builtin(global_invocation_id) g: vec3u) {
  var p = proj[g.x]; let kind = p.info & 15u; if (kind == 0u) { return; }
  let team = (p.info >> 4u) & 15u; let tt = min(team, 3u) * NT + ((p.info >> 8u) & 255u); let s = ST[tt]; let own = s.look > 0.0 && kind != 6u;
  let by = select(NONE, P.possessed, (p.info & 0x10000u) != 0u); // credit shots of the controlled soldier
  if (kind == 4u) { boom(p.pos, s.blast, s.damage, s.knock, team, false, by); blastFx(p.pos, s.blast, g.x); proj[g.x].info = 0u; return; }
  if (kind == 5u) { boom(p.pos, s.blast, s.damage * p.life, s.knock, team, false, by);
    for (var a = 0u; a < 5u; a++) { let t = rnd(g.x, a) * 6.283; emitPart(p.pos, vec3f(cos(t) * 3.5, 1.5, sin(t) * 3.5), 5u, 20u); } proj[g.x].info = 0u; return; }
  let grav = select(select(9.8, 3.0, kind == 2u), 0.0, kind >= 6u); let steps = select(select(2u, 5u, kind == 2u), 4u, kind == 6u); let h = P.dt / f32(steps); var done = false;
  for (var a = 0u; a < steps && !done; a++) {
    p.pos += p.vel * h; p.vel.y -= grav * h; let gy = hb(p.pos.xz).x;
    if (kind == 1u || kind == 2u || kind == 3u || kind == 7u) {
      let q = range(cellOf(p.pos.xz), 48u);
      for (var k = q.x; k < q.y; k++) { let e = ent(k); if (e.team == team) { continue; } let o = ST[e.tt];
        if (distance(e.p.xz, p.pos.xz) < o.radius + 0.22 && p.pos.y > e.p.y - 0.2 && p.pos.y < e.p.y + o.height + 0.15) {
          done = true; if (kind != 3u) { let ar = select(o.armor * 1.4, o.armor * 0.4, kind == 2u); hurt(e.id, mitig(s.damage * select(1.0, 5.0, by != NONE), ar), normalize(vec3f(p.vel.x, 0.001, p.vel.z)) * s.knock, by); emitPart(p.pos, vec3f(0, 1.8, 0), 0u, e.team); }
          if (kind == 7u) { leap(p, e, s, team); }
          break; } }
    }
    if (p.pos.y <= gy) { p.pos.y = gy; done = true; if (kind < 3u && g.x % 4u == 0u) { emitPart(p.pos, vec3f(0, 0.8, 0), 5u, 4u); } }
  }
  p.life -= P.dt; if (kind == 3u && P.tick % 2u == 0u && !own) { emitPart(p.pos, vec3f(0), 6u, 5u); }
  if (kind == 6u) { emitPart(p.pos, vec3f(rnd(g.x, 1u) - 0.5, 1, rnd(g.x, 2u) - 0.5) * 2.0, 3u, 40u); emitPart(p.pos, vec3f(0, 0.5, 0), 6u, 30u); }
  if (done && kind == 3u) { boom(p.pos, s.blast, s.damage, s.knock, team, false, by); if (!own) { blastFx(p.pos, s.blast, g.x); } }
  if (done && own) { impactFx(p.pos, s, tt, kind, g.x); }
  if (kind == 7u) { if (P.tick % 2u == 0u && !own) { emitPart(p.pos, vec3f(0, 0.2, 0), 7u, u32(s.fx)); } if (done) { if (!own) { emitPart(p.pos, vec3f(0, 0.5, 0), 8u, u32(s.fx)); } if (s.blast > 0.2) { boom(p.pos, s.blast, s.damage * 0.6, s.knock, team, false, by); } } }
  if (done && kind == 6u) { boom(p.pos, 15.0, 700.0, 30.0, 9u, true, NONE); blastFx(p.pos, 15.0, g.x); blastFx(p.pos + vec3f(0, 2, 0), 10.0, g.x + 77u); }
  if (done || p.life <= 0.0) { p.info = 0u; }
  proj[g.x] = p;
}
@compute @workgroup_size(1) fn inject() { let q = P.inject; if (q.w > 0.0) { let v = vec3f(18, -62, 10); emitProj(q.xyz - v * 2.0, v, 6u, 6.0); } }

// ---- integrate: apply damage, deaths, motion ----------------------------------
@compute @workgroup_size(64) fn integrate(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= P.count) { return; }
  var u = units[i]; var st = (u.info >> 16u) & 255u; if (st == 2u) { return; }
  let team = (u.info >> 8u) & 255u; let ty = u.info & 255u; let s = ST[team * NT + ty]; let fly = s.fly > 0.5;
  let o = HDR + i * 4u; var dmg = f32(atomicExchange(&hits[o], 0)) / 16.0;
  let imp = vec2f(f32(atomicExchange(&hits[o + 1u], 0)), f32(atomicExchange(&hits[o + 2u], 0))) / 64.0 / s.mass; let by = atomicExchange(&hits[o + 3u], 0);
  let il = min(length(imp), 22.0); let id = imp / max(length(imp), 1e-4);
  if (st == 0u) {
    if (i == P.possessed) { dmg *= 0.15; }
    if (dmg > 0.0) { u.hp -= dmg; u.flash = 1.0; }
    u.flash = max(u.flash - P.dt * 5.0, 0.0);
    if (il > 0.4) { u.vel.x += id.x * il; u.vel.z += id.y * il; if (il > 5.0) { u.vel.y = max(u.vel.y, il * 0.42); u.pos.y += 0.4; } }
    if (u.hp <= 0.0) {
      st = 1u; u.deadT = P.time; atomicSub(&hits[8u + team * NT + ty], 1); stat(6u); u.spin = (hash1(i * 3u) - 0.5) * 2.0;
      u.vel.x = u.vel.x * 0.5 + id.x * min(il, 9.0) * 0.5; u.vel.z = u.vel.z * 0.5 + id.y * min(il, 9.0) * 0.5; u.vel.y = max(u.vel.y, min(1.2 + il * 0.5, 9.0)) * select(1.0, 0.1, s.radius > 1.2);
      if (by > 0) { if (u32(by) - 1u == P.possessed) { stat(7u); } }
      emitPart(u.pos + vec3f(0, s.height * 0.5, 0), vec3f(id.x, 2.0, id.y) * 1.4, 0u, team);
      if (u32(s.kind) == 4u) { emitProj(u.pos + vec3f(0, 0.6, 0), vec3f(0), 4u | (team << 4u) | (ty << 8u) | select(0u, 0x10000u, i == P.possessed), 1.0); }
      if (s.radius > 1.2) { for (var a = 0u; a < 10u; a++) { let t = f32(a) * 0.628; emitPart(u.pos + vec3f(cos(t), 0.2, sin(t)) * s.radius, vec3f(cos(t) * 3.0, 1.5, sin(t) * 3.0), 5u, 35u); } }
    }
  }
  let hs = length(u.vel.xz); let g0 = hb(u.pos.xz);
  var step = u.vel.xz * P.dt;
  if (!fly && st == 0u && u.pos.y <= g0.x + 0.35) { let n = hb(u.pos.xz + u.vel.xz * 0.25).x - g0.x; step *= clamp(1.0 - n / max(hs * 0.25, 0.2) * 0.55, 0.45, 1.2); }
  var np = u.pos.xz + step;
  let lim = length(np); if (lim > 404.0) { np *= 404.0 / lim; }
  if (!fly) { // slide along cliffs and deep water
    let b = hb(np).y;
    if (b > 0.45) {
      let gr = vec2f(hb(np + vec2f(2, 0)).y - hb(np - vec2f(2, 0)).y, hb(np + vec2f(0, 2)).y - hb(np - vec2f(0, 2)).y);
      if (length(gr) > 1e-3) { let n = -normalize(gr); let v = u.vel.xz; let into = min(dot(v, n), 0.0); let w = v - n * into; u.vel.x = w.x; u.vel.z = w.y;
        np = select(np + n * min(0.12, b), u.pos.xz + w * P.dt + n * 0.12, hb(u.pos.xz).y < 0.9); }
      else if (hb(u.pos.xz).y < 0.45) { np = u.pos.xz; }
      else { let f = flow[u32(navOf(u.pos.xz).y * 128 + navOf(u.pos.xz).x) + team * 16384u]; np += normalize(f.yz - u.pos.xz + 0.01) * 0.1; }
    }
  }
  u.pos.x = np.x; u.pos.z = np.y; let gy = hb(np).x;
  if (fly && st == 0u) { u.pos.y = max(u.pos.y + u.vel.y * P.dt, gy + 0.6); u.phase += P.dt * 9.0; }
  else {
    if (u.pos.y > gy + 0.02 && (u.vel.y != 0.0 || u.pos.y > gy + 0.6)) { u.vel.y -= 14.0 * P.dt; u.pos.y += u.vel.y * P.dt; if (u.pos.y <= gy) { u.pos.y = gy; u.vel.y = 0.0; } }
    else { u.pos.y = gy; u.vel.y = 0.0; }
    if (st == 0u) { u.phase += length(step) * 2.6 / max(s.height * 0.55, 0.6); }
  }
  if (st == 1u) { if (u.pos.y <= gy + 0.02) { u.vel.x *= 0.85; u.vel.z *= 0.85; } if (P.time - u.deadT > 2.5 && u.pos.y <= gy + 0.05) { st = 2u; u.vel = vec3f(0); } }
  u.info = (u.info & 0xffffu) | (st << 16u); units[i] = u;
}
