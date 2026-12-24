import { Terrain } from './terrain';
import { NT, NTEAMS, UNITS, UnitStats } from './units';
import { UNIT_BYTES } from './sim';
export const FORMATIONS = ['Block', 'Line', 'Wedge', 'Ring', 'Loose'] as const;
export interface Squad { team: number; type: number; count: number; form: number; x: number; z: number; yaw: number; width: number } // width of the front in metres; 0 picks one
export const defaultWidth = (q: Pick<Squad, 'type' | 'count' | 'form'>) => {
  const sp = UNITS[q.type].spacing, n = q.count;
  return q.form === 1 ? Math.min(300, sp * Math.max(1, n / Math.max(2, Math.min(6, n / 10)))) : q.form === 3 ? 2 * Math.sqrt(n * sp * sp * 1.25 / Math.PI) : q.form === 4 ? Math.sqrt(n * 2.2) * sp * 1.5 : Math.sqrt(n * 2.2) * sp;
};
/** Offsets in squad space: x along the front, y toward the rear. */
export function layout(q: Squad, spacing: number): Float32Array {
  const n = q.count, out = new Float32Array(n * 2), w = Math.max(spacing, q.width || defaultWidth(q));
  if (q.form === 3) { // ring: hollow disc
    const R = w / 2, inner = Math.sqrt(Math.max(0, R * R - n * spacing * spacing / Math.PI)); let i = 0;
    for (let r = R; i < n && r > 0; r -= spacing) { const m = Math.max(1, Math.floor(2 * Math.PI * r / spacing)); for (let k = 0; k < m && i < n; k++, i++) { const a = k / m * Math.PI * 2; out[i * 2] = Math.cos(a) * r; out[i * 2 + 1] = Math.sin(a) * r + 0 * inner; } }
    for (; i < n; i++) { const a = i * 2.4, r = R + spacing * (1 + i % 5); out[i * 2] = Math.cos(a) * r; out[i * 2 + 1] = Math.sin(a) * r; }
    return out;
  }
  if (q.form === 2) { let i = 0; for (let row = 0; i < n; row++) { const m = Math.min(Math.max(1, Math.floor(w / spacing)), row * 2 + 1); for (let k = 0; k < m && i < n; k++, i++) { out[i * 2] = (k - (m - 1) / 2) * spacing; out[i * 2 + 1] = row * spacing; } } return out; }
  const sp = q.form === 4 ? spacing * 1.5 : spacing, cols = Math.max(1, Math.floor(w / sp)), jit = q.form === 4 ? sp * .8 : spacing * .16;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), m = Math.min(cols, n - row * cols);
    out[i * 2] = (i % cols - (m - 1) / 2) * sp + (Math.random() - .5) * jit; out[i * 2 + 1] = row * sp + (Math.random() - .5) * jit;
  }
  return out;
}
export function extent(q: Squad, spacing = UNITS[q.type].spacing) {
  const w = Math.max(spacing, q.width || defaultWidth(q)); if (q.form === 3) return { hw: w / 2 + 1, back: w / 2 + 1, front: w / 2 + 1 };
  let d: number; if (q.form === 2) { const m = Math.max(1, Math.floor(w / spacing)), full = (m + 1) / 2; d = q.count < full * full ? Math.sqrt(q.count) : full + (q.count - full * full) / m; } else { const sp = q.form === 4 ? spacing * 1.5 : spacing; d = Math.ceil(q.count / Math.max(1, Math.floor(w / sp))) * sp / spacing; }
  return { hw: w / 2 + 1, back: d * spacing + .5, front: 1 };
}
export function build(squads: Squad[], terrain: Terrain, stats: UnitStats[][], cap: number) {
  const total = Math.min(cap, squads.reduce((a, q) => a + q.count, 0)), buf = new ArrayBuffer(Math.max(1, total) * UNIT_BYTES), f = new Float32Array(buf), u = new Uint32Array(buf);
  const alive = new Array(NTEAMS * NT).fill(0); let n = 0;
  for (const q of squads) {
    const st = stats[q.team][q.type], off = layout(q, Math.max(UNITS[q.type].spacing, st.radius * 2.1)), fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
    for (let i = 0; i < q.count && n < cap; i++, n++) {
      const a = off[i * 2], b = off[i * 2 + 1]; let x = q.x + fz * a - fx * b, z = q.z - fx * a - fz * b;
      const r = Math.hypot(x, z); if (r > 398) { x *= 398 / r; z *= 398 / r; }
      for (let k = 1; k < 40 && !st.fly && terrain.blocked(x, z); k++) { const t = k * 2.4; x += Math.cos(t) * k * .7; z += Math.sin(t) * k * .7; }
      const o = n * 16, h = terrain.height(x, z);
      f[o] = x; f[o + 1] = st.fly ? Math.max(h, terrain.map.water) + (st.range > 0 ? 2.3 : 11) : h; f[o + 2] = z; f[o + 3] = st.hp; f[o + 7] = q.yaw;
      u[o + 8] = q.type | q.team << 8; u[o + 9] = 0xffffffff; f[o + 10] = Math.random() * st.period * .5; f[o + 11] = Math.random() * 6.28;
      alive[q.team * NT + q.type]++;
    }
  }
  return { buf, count: n, alive };
}
