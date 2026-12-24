export type M4 = Float32Array;
export const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
/** Infinite reversed-Z projection: far is 0, near is 1. */
export const persp = (fov: number, asp: number, near: number): M4 => { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, 0, -1, 0, 0, near, 0]); };
export const ortho = (r: number, n: number, f: number): M4 => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -1 / (f - n), 0, 0, 0, -n / (f - n), 1]);
const nz = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const cr = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lookDir = (e: number[], d: number[]): M4 => {
  const z = nz(d.map(x => -x)), x = nz(cr(Math.abs(z[1]) > .999 ? [0, 0, 1] : [0, 1, 0], z)), y = cr(z, x), t = (v: number[]) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, t(x), t(y), t(z), 1]);
};
export function inv(m: M4): M4 {
  const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]);
  for (let i = 0; i < 4; i++) { let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; [a[i], a[p]] = [a[p], a[i]]; const d = a[i][i]; for (let c = 0; c < 8; c++) a[i][c] /= d; for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r][i]; for (let c = 0; c < 8; c++) a[r][c] -= f * a[i][c]; } }
  const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][c + 4]; return o;
}
export const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
