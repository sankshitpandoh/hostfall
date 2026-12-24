// A workshop character is a list of parts hung on joints. This file turns one into triangles.
import { UnitStats, statLine } from '../units';
import { IMPACTS, packLook, plainShot, Shot, SHOTS, SHOT_LIMITS, TRAILS } from './shot';
export type V3 = [number, number, number];
export const LOD_TRIS = [6000, 900, 220, 60];
export const SHAPES = { box: 'Block', ball: 'Ball', dome: 'Dome', cylinder: 'Cylinder', cone: 'Cone', capsule: 'Pill', tube: 'Tube', ring: 'Ring', wedge: 'Wedge', plate: 'Drawn plate', spun: 'Spun outline' } as const;
export const BONES = { body: 'Body', head: 'Head', armR: 'Right arm', armL: 'Left arm', legR: 'Right leg', legL: 'Left leg', wingR: 'Right wing', wingL: 'Left wing', cape: 'Cape', tail: 'Tail', spin: 'Rotor', float: 'Floating' } as const;
export const MOVES = { chop: 'Swing down', thrust: 'Thrust', aim: 'Point', recoil: 'Shoulder a gun', sweep: 'Heavy smash' } as const;
export const STYLES: { kind: number; name: string; note: string; ranged: boolean }[] = [
  { kind: 0, name: 'Melee', note: 'Fights hand to hand', ranged: false }, { kind: 7, name: 'Charge', note: 'Hits harder at a run', ranged: false }, { kind: 1, name: 'Arrows', note: 'Arcing shots', ranged: true }, { kind: 2, name: 'Gun', note: 'Flat, fast shots', ranged: true },
  { kind: 8, name: 'Magic bolt', note: 'Glowing bolt, can leap between enemies', ranged: true }, { kind: 3, name: 'Mortar', note: 'High shells that burst', ranged: true }, { kind: 5, name: 'Ground slam', note: 'Hits everyone close by', ranged: false }, { kind: 4, name: 'Explode', note: 'Runs in and bursts', ranged: false }];
export type Shape = keyof typeof SHAPES; export type Bone = keyof typeof BONES; export type Move = keyof typeof MOVES;
export interface Part { id: number; name: string; shape: Shape; bone: Bone; p: V3; r: V3; s: V3; tx: number; tz: number; bulge: number; bend: number; twist: number; sides: number; smooth: boolean; color: string; mat: 0 | 1 | 2; mirror: boolean; hide: boolean; /** turn at its own top end, or at a given point, instead of the shared joint */ pin: boolean | V3; pts: [number, number][] }
/** Imported mesh: triangle corners in metres, one packed colour per triangle, one bone per corner. */
export interface Imported { name: string; pos: Float32Array; col: Uint32Array; bone: Uint8Array }
export interface Prop { leg: number; torso: number; width: number; head: number; arm: number; limb: number }
export interface Char { v: 1; name: string; parts: Part[]; joints: Record<'neck' | 'shoulder' | 'hip' | 'wing' | 'cape' | 'tail' | 'spin' | 'float', V3>; prop: Prop; move: Move; both: boolean; height: number; body: number; power: Pick<UnitStats, 'kind' | 'fly' | 'hp' | 'damage' | 'period' | 'reach' | 'range' | 'speed' | 'armor' | 'blast' | 'knock' | 'chain'>; fx: string; shot: Shot; mesh: Imported | null }
export const BONE_KEYS = Object.keys(BONES) as Bone[];
let uid = 1; export const newId = () => uid++;
export const part = (name: string, shape: Shape, bone: Bone, p: V3, s: V3, o: Partial<Part> = {}): Part => ({ id: newId(), name, shape, bone, p: [...p], r: [0, 0, 0], s: [...s], tx: 1, tz: 1, bulge: 0, bend: 0, twist: 0, sides: 10, smooth: true, color: '#c9b8a0', mat: 0, mirror: false, hide: false, pin: false, pts: shape === 'plate' ? [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] : shape === 'spun' ? [[0, -.5], [.5, -.4], [.2, 0], [.4, .3], [0, .5]] : [], ...o });
export const blank = (name = 'New character'): Char => ({ v: 1, name, parts: [], joints: { neck: [0, 1.46, 0], shoulder: [.25, 1.38, 0], hip: [.11, .84, 0], wing: [.1, 1.25, -.14], cape: [0, 1.42, -.13], tail: [0, .88, -.12], spin: [0, 1.95, 0], float: [0, 1.4, 0] }, prop: { leg: 1, torso: 1, width: 1, head: 1, arm: 1, limb: 1 }, move: 'chop', both: false, height: 1.85, body: .4, power: { kind: 0, fly: 0, hp: 80, damage: 18, period: 1, reach: 1.2, range: 60, speed: 4.6, armor: 0, blast: 2, knock: 2, chain: 0 }, fx: '#8fd3ff', shot: plainShot(), mesh: null });

export const LIMITS: Record<keyof Char['power'], [number, number]> = { kind: [0, 8], fly: [0, 1], hp: [1, 20000], damage: [1, 2000], period: [.2, 12], reach: [.3, 8], range: [5, 180], speed: [.3, 20], armor: [0, 60], blast: [0, 12], knock: [0, 30], chain: [0, 7] };
/** Anything loaded from storage, a file or a pasted code passes through here. */
export function clean(raw: any): Char | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.parts)) return null; const b = blank(), N = (v: any, lo: number, hi: number, d: number) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, V = (v: any, lo: number, hi: number, d: V3): V3 => [0, 1, 2].map(i => N(v?.[i], lo, hi, d[i])) as V3, pick = <T extends string>(v: any, o: object, d: T): T => typeof v === 'string' && Object.prototype.hasOwnProperty.call(o, v) ? v as T : d, col = (v: any, d: string) => typeof v === 'string' && /^(#[0-9a-f]{6}|team|dark|pale)$/i.test(v) ? v : d, text = (v: any, d: string) => (typeof v === 'string' && v.trim() ? v.trim() : d).slice(0, 32);
  const c: Char = { ...b, name: text(raw.name, b.name), move: pick(raw.move, MOVES, b.move), both: !!raw.both, height: N(raw.height, .4, 14, b.height), body: N(raw.body, .2, 4, b.body), fx: col(raw.fx, b.fx).startsWith('#') ? col(raw.fx, b.fx) : b.fx };
  c.parts = raw.parts.slice(0, 400).map((q: any) => { const shape = pick<Shape>(q?.shape, SHAPES, 'box'), d = part('Part', shape, 'body', [0, 1, 0], [.2, .2, .2]); return { ...d, name: text(q?.name, 'Part'), bone: pick<Bone>(q?.bone, BONES, 'body'), p: V(q?.p, -10, 10, d.p), r: V(q?.r, -360, 360, d.r), s: V(q?.s, .002, 10, d.s), tx: N(q?.tx, 0, 3, 1), tz: N(q?.tz, 0, 3, 1), bulge: N(q?.bulge, -.95, 2, 0), bend: N(q?.bend, -330, 330, 0), twist: N(q?.twist, -720, 720, 0), sides: Math.round(N(q?.sides, 3, 32, 10)), smooth: q?.smooth !== false, color: col(q?.color, d.color), mat: N(q?.mat, 0, 2, 0) as 0, mirror: !!q?.mirror, hide: !!q?.hide, pin: Array.isArray(q?.pin) ? V(q.pin, -10, 10, d.p) : !!q?.pin, pts: Array.isArray(q?.pts) && q.pts.length > 2 ? q.pts.slice(0, 64).map((t: any) => [N(t?.[0], -.5, .5, 0), N(t?.[1], -.5, .5, 0)]) : d.pts }; });
  for (const k of Object.keys(b.joints) as (keyof Char['joints'])[]) c.joints[k] = V(raw.joints?.[k], -10, 10, b.joints[k]); for (const k of Object.keys(b.prop) as (keyof Prop)[]) c.prop[k] = N(raw.prop?.[k], .3, 3, 1);
  const P = raw.power ?? {}, lim = LIMITS; for (const k of Object.keys(lim) as (keyof Char['power'])[]) c.power[k] = N(P[k], lim[k][0], lim[k][1], b.power[k]); if (!STYLES.some(s => s.kind === c.power.kind)) c.power.kind = 0;
  const h = raw.shot ?? {}, H = b.shot; c.shot = { shape: pick(h.shape, SHOTS, H.shape), trail: pick(h.trail, TRAILS, H.trail), impact: pick(h.impact, IMPACTS, H.impact), glow: h.glow !== false, color2: col(h.color2, H.color2).startsWith('#') ? col(h.color2, H.color2) : H.color2, size: H.size, length: H.length, spin: H.spin, trailLen: H.trailLen, impactSize: H.impactSize }; for (const k of Object.keys(SHOT_LIMITS) as (keyof typeof SHOT_LIMITS)[]) c.shot[k] = N(h[k], SHOT_LIMITS[k][0], SHOT_LIMITS[k][1], H[k]);
  const m = raw.mesh; if (m?.pos?.length && m.pos.length % 9 === 0) { const n = Math.min(LOD_TRIS[0], m.pos.length / 9); if (m.col?.length >= n && m.bone?.length >= n * 3) c.mesh = { name: text(m.name, 'Model'), pos: Float32Array.from(m.pos.slice(0, n * 9), (x: number) => N(x, -20, 20, 0)), col: Uint32Array.from(m.col.slice(0, n)), bone: Uint8Array.from(m.bone.slice(0, n * 3), (x: number) => x < BONE_KEYS.length ? x : 0) }; }
  return c;
}
export function statsOf(c: Char): UnitStats {
  const p = c.power, st = STYLES.find(s => s.kind === p.kind)!, r = c.body, h = c.height;
  return statLine({ hp: p.hp, damage: p.damage, period: p.period, reach: p.reach, range: st.ranged ? p.range : 0, speed: p.speed, armor: p.armor, blast: [3, 4, 5, 8].includes(p.kind) ? p.blast : 0, radius: r, height: h, mass: Math.max(.3, r * r * h * 3.4), shotSpeed: [0, 32, 120, 24, 0, 0, 0, 0, 34][p.kind], kind: p.kind, knock: p.knock, accel: p.kind === 7 ? 2.4 : r > 1.2 ? 2 : p.fly ? 3 : 6, fly: p.fly, fx: parseInt(c.fx.slice(1), 16), chain: p.kind === 8 ? Math.round(p.chain) : 0, look: st.ranged ? packLook(c.shot) : 0, shotSize: c.shot.size, shotLen: c.shot.length, fx2: parseInt(c.shot.color2.slice(1), 16), shotSpin: c.shot.spin });
}

// ---- small maths ----
const D = Math.PI / 180;
export type M3 = number[]; // row major
export const euler = (r: V3): M3 => { const [x, y, z] = r.map(v => v * D), cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z); return [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]; };
export const toEuler = (m: M3): V3 => { const x = Math.asin(Math.max(-1, Math.min(1, -m[5]))); return Math.abs(m[5]) < .9999 ? [x / D, Math.atan2(m[2], m[8]) / D, Math.atan2(m[3], m[4]) / D] : [x / D, Math.atan2(-m[6], m[0]) / D, 0]; };
export const m3 = (a: M3, b: M3): M3 => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
export const mv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

// ---- shapes ----
interface Surf { v: V3[]; f: number[][] }
function lathe(prof: [number, number][], n: number, closed = false): Surf {
  const v: V3[] = [], f: number[][] = [], idx: number[][] = [];
  for (const [r, y] of prof) { if (Math.abs(r) < 1e-4) { idx.push(new Array(n).fill(v.length)); v.push([0, y, 0]); } else { idx.push(Array.from({ length: n }, (_, i) => v.length + i)); for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2; v.push([Math.cos(a) * r, y, Math.sin(a) * r]); } } }
  const rows = closed ? prof.length : prof.length - 1; for (let j = 0; j < rows; j++) { const A = idx[j], B = idx[(j + 1) % prof.length]; for (let i = 0; i < n; i++) { const k = (i + 1) % n, q = [A[i], B[i], B[k], A[k]].filter((x, t, l) => l.indexOf(x) === t); if (q.length > 2) f.push(q); } }
  return { v, f };
}
const area = (p: [number, number][]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export function earclip(pts: [number, number][]): number[][] {
  const ix = pts.map((_, i) => i); if (area(pts) < 0) ix.reverse(); const out: number[][] = [], cr = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let guard = 0;
  while (ix.length > 3 && guard++ < 4000) { let cut = false; for (let i = 0; i < ix.length; i++) { const a = ix[(i + ix.length - 1) % ix.length], b = ix[i], c = ix[(i + 1) % ix.length], A = pts[a], B = pts[b], C2 = pts[c]; if (cr(A, B, C2) <= 1e-9) continue; if (ix.some(k => k !== a && k !== b && k !== c && cr(A, B, pts[k]) >= 0 && cr(B, C2, pts[k]) >= 0 && cr(C2, A, pts[k]) >= 0)) continue; out.push([a, b, c]); ix.splice(i, 1); cut = true; break; } if (!cut) break; }
  if (ix.length === 3) out.push(ix.slice()); return out;
}
function surface(p: Part, q: number): Surf {
  const n = Math.max(3, Math.round(p.sides * [1, .62, .42, .34][q])), warped = !!(p.bend || p.twist || p.bulge), seg = warped ? [8, 4, 2, 1][q] : 1, col = (r: number): [number, number][] => Array.from({ length: seg + 1 }, (_, i) => [r, i / seg - .5]);
  const half = (from: number, to: number, m: number): [number, number][] => Array.from({ length: m + 1 }, (_, i) => { const a = (from + (to - from) * i / m) * Math.PI; return [Math.sin(a) < 1e-6 ? 0 : Math.sin(a) * .5, -Math.cos(a) * .5]; });
  switch (p.shape) {
    case 'ball': return lathe(half(0, 1, Math.max(2, Math.round(n * .55))), n);
    case 'dome': { const h = half(.5, 1, Math.max(1, Math.round(n * .3))).map(([r, y]) => [r, y * 2 - .5] as [number, number]); return lathe([[0, -.5], ...h], n); }
    case 'cylinder': return lathe([[0, -.5], ...col(.5), [0, .5]], n);
    case 'cone': return lathe([[0, -.5], ...col(.5).map(([, y]) => [.5 * (.5 - y), y] as [number, number])], n);
    case 'capsule': { const m = Math.max(1, Math.round(n * .22)), e = Math.min(.5, Math.max(p.s[0], p.s[2]) / 2 / p.s[1]); const lo = half(0, .5, m).map(([r, y]) => [r, -.5 + (y + .5) * 2 * e] as [number, number]), hi = half(.5, 1, m).map(([r, y]) => [r, .5 - (.5 - y) * 2 * e] as [number, number]); const mid = warped && e < .5 ? Array.from({ length: seg - 1 }, (_, i) => [.5, (-.5 + e) + (1 - 2 * e) * (i + 1) / seg] as [number, number]) : []; return lathe([...lo, ...mid, ...hi], n); }
    case 'tube': return lathe([...col(.5), ...col(.4).reverse()], n, true);
    case 'ring': { const m = Math.max(3, Math.round(n * .5)); return lathe(Array.from({ length: m }, (_, i) => { const a = -i / m * Math.PI * 2; return [.42 + Math.cos(a) * .08, -Math.sin(a) * .5] as [number, number]; }), Math.max(n, q ? 6 : 12), true); }
    case 'spun': return lathe(p.pts.map(([r, y]) => [Math.abs(r), y] as [number, number]), n);
    case 'plate': { const v: V3[] = [], k = p.pts.length; for (const z of [.5, -.5]) for (const [x, y] of p.pts) v.push([x, y, z]); const tri = earclip(p.pts), ccw = area(p.pts) > 0, f = [...tri.map(t => [...t]), ...tri.map(t => t.map(i => i + k).reverse())]; for (let i = 0; i < k; i++) { const j = (i + 1) % k; f.push(ccw ? [i + k, j + k, j, i] : [i, j, j + k, i + k]); } return { v, f }; }
    default: { const v: V3[] = [], f: number[][] = [], top = p.shape === 'wedge'; for (let j = 0; j <= seg; j++) { const y = j / seg - .5, k = top ? .5 - y : 1; for (const [x, z] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) v.push([x, y, top ? -.5 + (z + .5) * Math.max(k, .001) : z]); } for (let j = 0; j < seg; j++) for (let i = 0; i < 4; i++) { const a = j * 4 + i, b = j * 4 + (i + 1) % 4; f.push([a, a + 4, b + 4, b]); } f.push([0, 1, 2, 3]); f.push([3, 2, 1, 0].map(i => i + seg * 4)); return { v, f }; }
  }
}
function shapePart(p: Part, q: number): Surf {
  const s = surface(p, q), R = euler(p.r), th = p.bend * D;
  s.v = s.v.map(([x, y, z]) => { const t = y + .5, k = 1 + p.bulge * (1 - 4 * y * y); x *= (1 + (p.tx - 1) * t) * k; z *= (1 + (p.tz - 1) * t) * k; if (p.twist) { const a = p.twist * D * y, c = Math.cos(a), n = Math.sin(a); [x, z] = [x * c + z * n, -x * n + z * c]; } x *= p.s[0]; y *= p.s[1]; z *= p.s[2]; if (Math.abs(th) > .01) { const rad = p.s[1] / th, a = th * t, g = rad - z; z = rad - g * Math.cos(a); y = g * Math.sin(a) - p.s[1] / 2; } const w = mv(R, [x, y, z]); return [w[0] + p.p[0], w[1] + p.p[1], w[2] + p.p[2]]; });
  return s;
}
const swap: Partial<Record<Bone, Bone>> = { armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL', wingL: 'wingR', wingR: 'wingL' };
const left = (b: Bone) => b === 'armL' || b === 'legL' || b === 'wingL' ? 1 : -1; // the figure faces +Z, so its left is +X
export function pivot(c: Char, b: Bone): V3 { const j = c.joints, m = (v: V3): V3 => [v[0] * left(b), v[1], v[2]]; switch (b) { case 'head': return j.neck; case 'armL': case 'armR': return m(j.shoulder); case 'legL': case 'legR': return m(j.hip); case 'wingL': case 'wingR': return m(j.wing); case 'cape': return j.cape; case 'tail': return j.tail; case 'spin': return j.spin; case 'float': return j.float; default: return [0, 0, 0]; } }
/** Proportion sliders reshape everything, whether built from parts or imported. */
export function morph(c: Char, b: Bone, v: V3): V3 {
  const p = c.prop, hip = c.joints.hip[1], up = (y: number) => y > hip ? hip * p.leg + (y - hip) * p.torso : y * p.leg, at = (o: V3): V3 => [o[0] * p.width, up(o[1]), o[2]];
  if (b === 'body' || b === 'cape' || b === 'tail') return [v[0] * p.width, up(v[1]), v[2] * (1 + (p.width - 1) * .5)]; const o = pivot(c, b), O = at(o), d: V3 = [v[0] - o[0], v[1] - o[1], v[2] - o[2]];
  if (b === 'head' || b === 'spin' || b === 'float') return [O[0] + d[0] * (b === 'head' ? p.head : 1), O[1] + d[1] * (b === 'head' ? p.head : 1), O[2] + d[2] * (b === 'head' ? p.head : 1)];
  if (b === 'armL' || b === 'armR') return [O[0] + d[0] * p.limb, O[1] + d[1] * p.arm, O[2] + d[2] * p.limb]; if (b === 'legL' || b === 'legR') return [o[0] * p.width + d[0] * p.limb, v[1] * p.leg, v[2] * p.limb]; return [O[0] + d[0], O[1] + d[1], O[2] + d[2]];
}
const pack = (hex: string, mat: number) => { const t = ['team', 'dark', 'pale'].indexOf(hex); if (t >= 0) return 32 + t * 4 + mat; const n = parseInt(hex.slice(1), 16); return packRGB(n >> 16 & 255, n >> 8 & 255, n & 255, mat); };
export const packRGB = (r: number, g: number, b: number, mat = 0) => 64 + ((r >> 1) << 14 | (g >> 1) << 7 | b >> 1) * 4 + mat;
function rig(c: Char, b: Bone, rest: boolean): [number, number] { // joint kind + phase for the vertex shader
  if (rest) return [0, 0]; const K = { chop: 3, thrust: 6, aim: 5, recoil: 7, sweep: 9 }[c.move]; switch (b) { case 'head': return [10, 0]; case 'legL': return [1, 0]; case 'legR': return [1, Math.PI]; case 'armR': return [K, c.move === 'sweep' ? 0 : 0]; case 'armL': return c.both ? [K, c.move === 'sweep' ? Math.PI : .6] : [2, Math.PI]; case 'wingL': return [4, 1]; case 'wingR': return [4, -1]; case 'cape': return [11, 0]; case 'tail': return [12, 0]; case 'spin': return [13, 0]; case 'float': return [14, 0]; default: return [0, 0]; }
}
export interface Built { verts: Float32Array; tris: number; owner: Int32Array; height: number; low: number; wide: number }
/** Detail level q as shader-ready vertices. owner maps each triangle back to its part (-1 is the imported mesh). */
export function buildLod(c: Char, q: number, rest = false, scale = 1): Built {
  const cap = LOD_TRIS[q], keep = [0, .06, .14, .28][q], jobs: { t: number[]; own: number; size: number }[] = [];
  const add = (p: Part, mir: boolean) => {
    const b = mir ? swap[p.bone] ?? p.bone : p.bone, s = shapePart(p, q), top = mv(euler(p.r), [0, p.s[1] / 2, 0]), at0: V3 = Array.isArray(p.pin) ? p.pin : [p.p[0] + top[0], p.p[1] + top[1], p.p[2] + top[2]], own: V3 = [at0[0] * (mir ? -1 : 1), at0[1], at0[2]], piv = morph(c, b, p.pin ? own : pivot(c, b)), [k, ph] = rig(c, b, rest), color = pack(p.color, p.mat); let v = s.v.map(a => morph(c, b, mir ? [-a[0], a[1], a[2]] : a)); const faces = mir ? s.f.map(f => f.slice().reverse()) : s.f;
    const N = faces.map(f => { const n: V3 = [0, 0, 0]; for (let i = 0; i < f.length; i++) { const a = v[f[i]], d = v[f[(i + 1) % f.length]]; n[0] += (a[1] - d[1]) * (a[2] + d[2]); n[1] += (a[2] - d[2]) * (a[0] + d[0]); n[2] += (a[0] - d[0]) * (a[1] + d[1]); } const l = Math.hypot(...n) || 1; return n.map(x => x / l) as V3; }), at: number[][] = v.map(() => []); faces.forEach((f, i) => f.forEach(x => at[x].push(i)));
    const t: number[] = [], corner = (x: number, i: number) => { let n = N[i]; if (p.smooth) { const m: V3 = [0, 0, 0]; for (const j of at[x]) if (N[j][0] * n[0] + N[j][1] * n[1] + N[j][2] * n[2] > .45) { m[0] += N[j][0]; m[1] += N[j][1]; m[2] += N[j][2]; } const l = Math.hypot(...m) || 1; n = m.map(y => y / l) as V3; } const a = v[x]; t.push(a[0], a[1], a[2], n[0], n[1], n[2], piv[0], piv[1], piv[2], k, ph, color); };
    faces.forEach((f, i) => { for (let j = 1; j < f.length - 1; j++) { corner(f[0], i); corner(f[j], i); corner(f[j + 1], i); } }); const S = p.s.slice().sort((a, d) => d - a); jobs.push({ t, own: p.id, size: S[0] * .5 + S[1] });
  };
  for (const p of c.parts) if (!p.hide) { add(p, false); if (p.mirror) add(p, true); }
  jobs.sort((a, b) => b.size - a.size); let n = 0; const chosen: typeof jobs = [], T = (j: { t: number[] }) => j.t.length / 36, meshShare = c.mesh ? Math.min(c.mesh.col.length, Math.floor(cap * (jobs.length ? .72 : 1))) : 0;
  for (const j of jobs) { if (n + T(j) > cap - meshShare) continue; if (j.size < keep * 1.5 && chosen.length > 2) continue; chosen.push(j); n += T(j); }
  const out: number[] = [], own: number[] = []; for (const j of chosen) { for (const x of j.t) out.push(x); for (let i = 0; i < T(j); i++) own.push(j.own); }
  if (c.mesh && meshShare > 3) { const m = simplify(c.mesh, Math.min(cap - n, c.mesh.col.length)), piv = BONE_KEYS.map(b => morph(c, b, pivot(c, b))), R = BONE_KEYS.map(b => rig(c, b, rest)); for (let i = 0; i < m.col.length; i++) { const P = [0, 1, 2].map(k => morph(c, BONE_KEYS[m.bone[i * 3 + k]], [m.pos[i * 9 + k * 3], m.pos[i * 9 + k * 3 + 1], m.pos[i * 9 + k * 3 + 2]])), u = [0, 1, 2].map(k => P[1][k] - P[0][k]), w = [0, 1, 2].map(k => P[2][k] - P[0][k]), N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...N) || 1; for (let k = 0; k < 3; k++) { const b = m.bone[i * 3 + k]; out.push(...P[k], N[0] / l, N[1] / l, N[2] / l, ...piv[b], ...R[b], m.col[i]); } own.push(-1); } }
  const verts = new Float32Array(out); let hi = 0, lo = 1e9, wd = 0; for (let i = 0; i < verts.length; i += 12) { hi = Math.max(hi, verts[i + 1]); lo = Math.min(lo, verts[i + 1]); wd = Math.max(wd, Math.abs(verts[i]), Math.abs(verts[i + 2])); }
  if (scale !== 1) for (let i = 0; i < verts.length; i += 12) for (const k of [0, 1, 2, 6, 7, 8]) verts[i + k] *= scale; return { verts, tris: own.length, owner: Int32Array.from(own), height: Math.max(.05, hi), low: lo > 1e8 ? 0 : lo, wide: wd * 2 };
}
export function buildAll(c: Char) { const a = buildLod(c, 0), k = c.height / a.height; return { lods: [0, 1, 2, 3].map(q => buildLod(c, q, false, k).verts), width: a.wide * k, tris: a.tris }; }
const cache = new WeakMap<Float32Array, Map<number, { t: number[]; src: Uint32Array; o: Imported }>>();
/** Vertex clustering: snap corners to a grid, coarsening it until the triangle count fits. */
export function simplify(m: Imported, max: number): Imported {
  const n = m.col.length; if (n <= max) return m; let hitMap = cache.get(m.pos); if (!hitMap) cache.set(m.pos, hitMap = new Map()); const got = hitMap.get(max); if (got) { if (got.src !== m.col) { got.src = m.col; got.o = { ...got.o, col: Uint32Array.from(got.t, t => m.col[t]) }; } return got.o; }
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], m.pos[i]); hi[k] = Math.max(hi[k], m.pos[i]); } const big = Math.max(...hi.map((h, k) => h - lo[k])) || 1;
  const run = (cells: number) => { const s = big / cells, ids = new Map<number, number>(), sum: number[] = [], cnt: number[] = [], ix = new Int32Array(n * 3); for (let i = 0; i < n * 3; i++) { const g = [0, 1, 2].map(k => Math.floor((m.pos[i * 3 + k] - lo[k]) / s)), key = ((g[0] * 2053 + g[1]) * 2053 + g[2]) * 16 + m.bone[i]; let d = ids.get(key); if (d === undefined) { d = cnt.length; ids.set(key, d); cnt.push(0); sum.push(0, 0, 0); } ix[i] = d; cnt[d]++; for (let k = 0; k < 3; k++) sum[d * 3 + k] += m.pos[i * 3 + k]; } const seen = new Set<string>(), t: number[] = []; for (let i = 0; i < n; i++) { const a = ix[i * 3], b = ix[i * 3 + 1], c = ix[i * 3 + 2]; if (a === b || b === c || a === c) continue; const key = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(key)) continue; seen.add(key); t.push(i); } return { t, ix, sum, cnt }; };
  let a = 2, b = 512, best = run(2); for (let k = 0; k < 9; k++) { const mid = Math.round((a + b) / 2), r = run(mid); if (r.t.length <= max) { best = r; a = mid; } else b = mid; if (b - a < 2) break; } if (best.t.length > max) best.t.length = max;
  const o: Imported = { name: m.name, pos: new Float32Array(best.t.length * 9), col: new Uint32Array(best.t.length), bone: new Uint8Array(best.t.length * 3) }; best.t.forEach((t, i) => { o.col[i] = m.col[t]; for (let k = 0; k < 3; k++) { const d = best.ix[t * 3 + k]; o.bone[i * 3 + k] = m.bone[t * 3 + k]; for (let j = 0; j < 3; j++) o.pos[i * 9 + k * 3 + j] = best.sum[d * 3 + j] / best.cnt[d]; } }); if (hitMap.size > 6) hitMap.clear(); hitMap.set(max, { t: best.t, src: m.col, o }); return o;
}
// ---- text form for saving and sharing ----
const b64 = (a: ArrayBufferView) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, un64 = (s: string) => Uint8Array.from(atob(s), x => x.charCodeAt(0));
export function encode(c: Char): string { const m = c.mesh; return JSON.stringify({ ...c, mesh: m && { name: m.name, pos: b64(Int16Array.from(m.pos, x => Math.round(Math.max(-16, Math.min(16, x)) * 2000))), col: b64(m.col), bone: b64(m.bone) } }); }
export function decode(s: string): Char | null { try { const r = JSON.parse(s); if (r?.mesh && typeof r.mesh.pos === 'string') r.mesh = { name: r.mesh.name, pos: Array.from(new Int16Array(un64(r.mesh.pos).buffer), x => x / 2000), col: Array.from(new Uint32Array(un64(r.mesh.col).buffer)), bone: Array.from(un64(r.mesh.bone)) }; return clean(r); } catch { return null; } }
