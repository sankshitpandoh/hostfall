import { NT } from './units';
// Every figure is modelled here from simple carved shapes. Forward is +Z, metres, feet at y=0.
type V3 = [number, number, number];
export const K = { body: 0, leg: 1, arm: 2, chop: 3, wing: 4, aim: 5, thrust: 6, recoil: 7, pulse: 8, sweep: 9, head: 10 };
export const C = { team: 0, dark: 1, cream: 2, wood: 3, iron: 4, leather: 5, bone: 6, stone: 7, glow: 8, fur: 9, black: 10, leaf: 11, trunk: 12, rock: 13 };
export const VERT = 12;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Mesh {
  v: number[] = []; kind = 0; ph = 0; piv: V3 = [0, 0, 0]; c = 0;
  part(kind: number, piv: V3 = [0, 0, 0], ph = 0) { this.kind = kind; this.piv = piv; this.ph = ph; return this; }
  col(c: number) { this.c = c; return this; }
  tri(a: V3, b: V3, c: V3) { const n = norm(cross(sub(b, a), sub(c, a))); for (const p of [a, b, c]) this.v.push(...p, ...n, ...this.piv, this.kind, this.ph, this.c); return this; }
  quad(a: V3, b: V3, c: V3, d: V3) { return this.tri(a, b, c).tri(a, c, d); }
  /** box with separate top scale and optional tilt about X and Z */
  box(x: number, y: number, z: number, w: number, h: number, d: number, top = 1, tx = 0, tz = 0) {
    const P = (sx: number, sy: number, sz: number): V3 => {
      const k = sy > 0 ? top : 1; let a = sx * w / 2 * k, b = sy * h / 2, c = sz * d / 2 * k;
      let q = b * Math.cos(tx) - c * Math.sin(tx); c = b * Math.sin(tx) + c * Math.cos(tx); b = q; q = a * Math.cos(tz) - b * Math.sin(tz); b = a * Math.sin(tz) + b * Math.cos(tz); a = q;
      return [x + a, y + b, z + c];
    };
    const p = [P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)];
    for (const f of [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]]) this.quad(p[f[0]], p[f[1]], p[f[2]], p[f[3]]);
    return this;
  }
  /** tapered prism from a to b */
  rod(a: V3, b: V3, r0: number, r1: number, n = 6, caps = true) {
    const d = norm(sub(b, a)), u = norm(cross(Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0], d)), w = cross(d, u);
    const R = (o: V3, r: number, i: number): V3 => { const t = i / n * Math.PI * 2 + Math.PI / n, c = Math.cos(t) * r, s = Math.sin(t) * r; return [o[0] + u[0] * c + w[0] * s, o[1] + u[1] * c + w[1] * s, o[2] + u[2] * c + w[2] * s]; };
    for (let i = 0; i < n; i++) {
      if (r1 > .001) this.quad(R(a, r0, i), R(a, r0, i + 1), R(b, r1, i + 1), R(b, r1, i)); else this.tri(R(a, r0, i), R(a, r0, i + 1), b);
      if (caps) { if (r0 > .001) this.tri(a, R(a, r0, i + 1), R(a, r0, i)); if (r1 > .001) this.tri(b, R(b, r1, i), R(b, r1, i + 1)); }
    }
    return this;
  }
  /** faceted ellipsoid; a seed makes it a rough boulder */
  orb(x: number, y: number, z: number, rx: number, ry: number, rz: number, n = 7, m = 5, seed = 0) {
    const P = (i: number, j: number): V3 => {
      const a = (i % n) / n * Math.PI * 2 + (j % 2) * .3, b = j / m * Math.PI, w = seed ? 1 + (Math.sin(((i % n) * 12.9 + j * 78.2 + seed) * 43.7) * .5) * .28 : 1, s = Math.sin(b);
      return j === 0 ? [x, y - ry, z] : j === m ? [x, y + ry, z] : [x + Math.cos(a) * s * rx * w, y - Math.cos(b) * ry * w, z + Math.sin(a) * s * rz * w];
    };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); if (j === 0) this.tri(a, d, c); else if (j === m - 1) this.tri(a, d, b); else this.quad(a, d, c, b); }
    return this;
  }
}

function legs(m: Mesh, q: number, w: number, h: number, t: number, col: number) {
  for (const s of [-1, 1]) { m.part(K.leg, [s * w, h, 0], s > 0 ? 0 : Math.PI).col(col).box(s * w, h / 2 + .03, 0, t, h, t * 1.15, 1.15); if (q === 0) m.col(C.black).box(s * w, .07, .06, t * 1.1, .14, t * 1.9); }
}
function scythehand(m: Mesh, q: number) {
  legs(m, q, .13, .72, .17, C.leather);
  m.part(K.body).col(C.team).box(0, 1.02, 0, .56, .72, .36, .74);
  if (q < 2) m.col(C.cream).box(0, .86, 0, .55, .09, .37); 
  m.part(K.head, [0, 1.4, 0]).col(C.bone).box(0, 1.5, .05, .24, .24, .22).col(C.dark).rod([0, 1.4, -.03], [0, 1.98, -.14], .25, 0, q ? 4 : 7);
  for (const s of [-1, 1]) {
    m.part(K.chop, [s * .32, 1.32, 0], s > 0 ? 0 : .6).col(C.dark).box(s * .34, 1.1, .1, .14, .46, .16, 1, -.5);
    if (q < 2) { m.col(C.wood).rod([s * .34, .9, .16], [s * .34, 1.02, .52], .035, .035, 4, false).col(C.iron); let a: V3 = [s * .34, 1.02, .5]; for (const b of [[s * .34, 1.3, .66], [s * .32, 1.5, .62], [s * .3, 1.62, .46]] as V3[]) { m.rod(a, b, .055, .035, 3); a = b; } }
    else m.col(C.iron).box(s * .34, 1.25, .55, .07, .6, .08);
  }
}
function bulwark(m: Mesh, q: number) {
  legs(m, q, .18, .7, .25, C.iron);
  m.part(K.body).col(C.iron).box(0, 1.08, 0, .8, .82, .5, .86);
  if (q < 2) { m.col(C.team).box(0, .78, .02, .74, .3, .52); for (const s of [-1, 1]) m.col(C.iron).orb(s * .45, 1.42, 0, .2, .17, .22, 6, 4); }
  m.part(K.head, [0, 1.5, 0]).col(C.iron).rod([0, 1.46, 0], [0, 1.9, 0], .23, .2, q ? 5 : 8); if (q < 2) m.col(C.black).box(0, 1.72, .19, .3, .05, .06);
  m.col(C.team).box(0, 1.98, -.02, .07, .22, .46, .8);
  m.part(K.body).col(C.team).box(-.2, .98, .46, .86, 1.5, .1, .82); 
  if (q < 2) m.col(C.cream).box(-.2, 1.0, .52, .12, 1.36, .05).box(-.2, 1.2, .52, .68, .12, .05).col(C.iron).orb(-.2, 1.2, .55, .15, .15, .09, 6, 4);
  m.part(K.chop, [.46, 1.38, 0]).col(C.iron).box(.48, 1.12, .1, .2, .54, .22, 1, -.4);
  if (q < 2) m.col(C.wood).rod([.48, .9, .2], [.48, 1.25, .75], .04, .04, 5, false).col(C.iron).orb(.48, 1.32, .85, .16, .16, .16, 6, 4); else m.box(.48, 1.2, .7, .14, .2, .5);
}
function pikewarden(m: Mesh, q: number) {
  legs(m, q, .14, .74, .19, C.leather);
  m.part(K.body).col(C.team).box(0, 1.05, 0, .6, .74, .38, .8); if (q < 2) m.col(C.leather).box(0, 1.14, .02, .5, .4, .4).col(C.dark).box(0, .72, 0, .64, .24, .42, .9);
  m.part(K.head, [0, 1.42, 0]).col(C.bone).box(0, 1.52, .02, .24, .24, .24).col(C.team).rod([0, 1.62, 0], [0, 1.95, 0], .44, 0, q ? 5 : 9);
  m.part(K.thrust, [.3, 1.3, 0]).col(C.dark).box(.32, 1.16, .14, .14, .44, .17, 1, -.8); if (q < 2) m.box(-.26, 1.14, .24, .14, .17, .48);
  m.col(C.wood).rod([.2, 1.12, -1.2], [.1, 1.34, 2.6], .035, .03, q ? 3 : 5, false).col(C.iron).rod([.1, 1.34, 2.6], [.08, 1.37, 3.1], .09, 0, 4);
  if (q < 2) m.col(C.team).quad([.1, 1.3, 2.4], [.1, .98, 2.3], [.1, 1.05, 1.75], [.1, 1.25, 1.8]).quad([.1, 1.25, 1.8], [.1, 1.05, 1.75], [.1, .98, 2.3], [.1, 1.3, 2.4]);
}
function reedbow(m: Mesh, q: number) {
  legs(m, q, .12, .76, .16, C.leather);
  m.part(K.body).col(C.cream).box(0, 1.05, 0, .48, .68, .32, .85); if (q < 2) m.col(C.team).box(0, 1.2, 0, .52, .42, .36, .8).col(C.wood).box(.14, 1.2, -.26, .16, .56, .15, 1.1, .25).col(C.cream).box(.14, 1.52, -.35, .13, .16, .12);
  m.part(K.head, [0, 1.4, 0]).col(C.bone).box(0, 1.5, .02, .23, .24, .23).col(C.team).box(0, 1.65, -.02, .3, .12, .38, .7); if (q < 2) m.col(C.cream).box(.13, 1.8, -.16, .03, .36, .09, .4, .5);
  m.part(K.aim, [0, 1.32, 0]).col(C.team).box(-.16, 1.3, .32, .13, .14, .56); m.box(.24, 1.3, .1, .13, .14, .34);
  m.col(C.wood); let a: V3 = [-.16, .62, .38]; for (const b of [[-.16, .95, .62], [-.16, 1.3, .68], [-.16, 1.65, .62], [-.16, 1.98, .38]] as V3[]) { m.rod(a, b, .032, .032, 3, false); a = b; }
  if (q === 0) m.col(C.cream).rod([-.16, .62, .38], [-.05, 1.3, .16], .008, .008, 3, false).rod([-.05, 1.3, .16], [-.16, 1.98, .38], .008, .008, 3, false).col(C.wood).rod([-.06, 1.3, .1], [-.16, 1.31, .9], .014, .014, 3, false);
}
function stagrider(m: Mesh, q: number) {
  for (const [x, z, p] of [[-.24, .62, 0], [.24, .62, 2.6], [-.24, -.62, 3.4], [.24, -.62, .6]]) m.part(K.leg, [x, 1.05, z], p).col(C.fur).box(x, .58, z, .15, 1.02, .19, 1.5), q === 0 && m.col(C.black).box(x, .07, z + .02, .17, .14, .22);
  m.part(K.body).col(C.fur).box(0, 1.28, 0, .62, .62, 1.75, .85).col(C.team).box(0, 1.5, -.1, .7, .28, .95, .8); if (q < 2) m.box(0, 1.2, -.1, .72, .4, .8).col(C.cream).box(0, 1.02, -.1, .73, .07, .81).box(0, 1.42, -.92, .2, .26, .14);
  m.part(K.head, [0, 1.5, .8]).col(C.fur).box(0, 1.78, .98, .3, .85, .38, .75, .4).box(0, 2.16, 1.32, .24, .27, .52, .85);
  m.col(C.bone); for (const s of [-1, 1]) { m.rod([s * .08, 2.28, 1.16], [s * .46, 2.72, .98], .05, .035, 4, false); if (q < 2) m.rod([s * .46, 2.72, .98], [s * .5, 3.15, 1.12], .035, 0, 4).rod([s * .3, 2.54, 1.05], [s * .34, 2.84, 1.34], .03, 0, 3).rod([s * .46, 2.72, .98], [s * .78, 2.98, .84], .03, 0, 3); }
  m.part(K.body).col(C.dark).box(0, 1.98, -.12, .46, .66, .34, .82).col(C.iron).rod([0, 2.3, -.1], [0, 2.72, -.12], .19, .08, q ? 4 : 7).col(C.team); if (q < 2) for (const s of [-1, 1]) m.box(s * .36, 1.42, .02, .17, .62, .24);
  m.part(K.thrust, [.34, 2, 0]).col(C.dark).box(.32, 1.96, .06, .15, .4, .2, 1, -.6).col(C.wood).rod([.36, 1.8, -.8], [.3, 1.9, 2.3], .05, .03, q ? 3 : 5, false).col(C.iron).rod([.3, 1.9, 2.3], [.3, 1.91, 2.7], .08, 0, 4);
}
function sparklock(m: Mesh, q: number) {
  legs(m, q, .13, .76, .17, C.black);
  m.part(K.body).col(C.team).box(0, 1.08, 0, .52, .7, .34, .85).box(0, .68, -.06, .6, .34, .4, .85); if (q < 2) m.col(C.cream).box(0, 1.1, .17, .09, .66, .04).col(C.leather).box(.2, .84, .14, .16, .16, .16);
  m.part(K.head, [0, 1.42, 0]).col(C.bone).box(0, 1.52, .02, .23, .24, .23).col(C.black).rod([0, 1.63, 0], [0, 1.67, 0], .33, .33, q ? 4 : 8).rod([0, 1.67, 0], [0, 1.86, 0], .19, .23, q ? 4 : 8); if (q < 2) m.col(C.team).rod([0, 1.68, 0], [0, 1.73, 0], .215, .215, 8, false);
  m.part(K.recoil, [0, 1.35, 0]).col(C.team).box(-.18, 1.26, .34, .13, .14, .5).box(.22, 1.26, .12, .13, .14, .34).col(C.wood).box(.08, 1.32, .14, .08, .15, .66, .8).col(C.iron).rod([.08, 1.38, .1], [.08, 1.4, 1.32], .035, .045, q ? 3 : 6); if (q < 2) m.col(C.glow).box(.13, 1.42, .12, .06, .06, .1);
}
function emberling(m: Mesh, q: number) {
  for (const s of [-1, 1]) m.part(K.leg, [s * .16, .36, 0], s > 0 ? 0 : Math.PI).col(C.black).box(s * .17, .18, .03, .15, .34, .2);
  m.part(K.pulse, [0, .66, 0]).col(C.leather).orb(0, .68, 0, .4, .42, .38, q ? 6 : 9, q ? 4 : 6).col(C.team).rod([0, .88, 0], [0, 1.02, 0], .33, .24, q ? 5 : 9).col(C.glow).box(0, .66, .33, .34, .14, .14);
  if (q < 2) { m.box(-.13, .84, .32, .08, .08, .08).box(.13, .84, .32, .08, .08, .08).box(.33, .6, 0, .12, .3, .1).box(-.33, .6, 0, .12, .3, .1); for (const s of [-1, 1]) m.part(K.arm, [s * .36, .8, 0], s > 0 ? Math.PI : 0).col(C.black).box(s * .44, .62, .08, .1, .36, .12); }
  m.part(K.head, [0, 1, 0]).col(C.wood).rod([0, 1, 0], [.05, 1.24, -.05], .04, .03, 4).col(C.glow).orb(.05, 1.3, -.05, .08, .11, .08, 5, 4);
}
function kilnback(m: Mesh, q: number) {
  for (const [x, z, p] of [[-1.25, 1.15, 0], [1.25, 1.15, 3], [-1.25, -1.15, 3], [1.25, -1.15, 0]]) m.part(K.leg, [x, 1.1, z], p).col(C.fur).rod([x, 1.2, z], [x * 1.08, 0, z * 1.05], .4, .48, q ? 5 : 8);
  m.part(K.body).col(C.fur).orb(0, 1.2, 0, 1.45, .6, 1.85, q ? 7 : 11, q ? 4 : 6).col(C.team).rod([0, 1.25, 0], [0, 1.55, 0], 1.85, 1.75, q ? 7 : 12);
  m.col(C.leather).orb(0, 1.6, -.1, 1.55, 1.25, 1.6, q ? 7 : 11, q ? 5 : 7);
  if (q < 2) { m.col(C.glow); for (const a of [.6, 2.54, -.6, -2.54]) m.box(Math.cos(a) * 1.42, 2.05, Math.sin(a) * 1.42 - .1, .32, .4, .32, .7); m.col(C.cream).rod([0, 1.32, 0], [0, 1.42, 0], 1.88, 1.86, 12, false); }
  m.part(K.head, [0, 1.3, 1.7]).col(C.fur).rod([0, 1.2, 1.5], [0, 1.45, 2.3], .36, .3, q ? 5 : 7).orb(0, 1.55, 2.5, .4, .34, .48, q ? 6 : 8, q ? 4 : 5); if (q < 2) m.col(C.black).orb(-.3, 1.68, 2.66, .08, .08, .08, 5, 4).orb(.3, 1.68, 2.66, .08, .08, .08, 5, 4).col(C.bone).box(0, 1.42, 2.93, .24, .16, .2, .4);
  m.part(K.recoil, [0, 2.6, 0]).col(C.iron).rod([0, 2.3, -.5], [0, 3.75, .6], .55, .48, q ? 6 : 10).col(C.team).rod([0, 3.35, .3], [0, 3.55, .45], .6, .6, q ? 6 : 10).col(C.black).rod([0, 3.74, .59], [0, 3.77, .615], .36, .36, q ? 6 : 10);
}
function cairn(m: Mesh, q: number) {
  const n = q === 0 ? 8 : q === 1 ? 6 : 5, k = q === 0 ? 6 : 4;
  for (const s of [-1, 1]) m.part(K.leg, [s * 1.05, 3.5, 0], s > 0 ? 0 : Math.PI).col(C.stone).orb(s * 1.1, 2.7, 0, .85, 1.1, .9, n, k, 3 + s).orb(s * 1.15, 1, .1, .95, 1.05, 1.1, n, k, 7 + s);
  m.part(K.body).col(C.stone).orb(0, 4.1, 0, 1.75, 1.05, 1.3, n, k, 11).orb(0, 5.9, -.1, 2.35, 1.6, 1.65, n, k, 5).col(C.team).box(0, 3.5, 1.28, 1.5, 2.1, .12, 1.15, -.08);
  if (q < 2) m.col(C.cream).box(0, 3.5, 1.36, .3, 1.9, .06, 1.1, -.08).col(C.wood).box(0, 4.62, 1.25, 2.6, .2, .25).col(C.leaf).orb(-1.3, 7.2, -.2, .85, .28, .8, 7, 4, 2).orb(1.4, 7.05, 0, .6, .24, .6, 6, 4, 4);
  m.part(K.head, [0, 7.2, 0]).col(C.stone).orb(0, 8.15, .25, .95, .95, .9, n, k, 21).col(C.glow).box(0, 8.25, 1.02, .85, .17, .3); if (q < 2) m.col(C.stone).box(0, 8.55, .85, 1.3, .3, .6, .8);
  for (const s of [-1, 1]) { m.part(K.sweep, [s * 2.2, 6.8, 0], s > 0 ? 0 : Math.PI).col(C.stone).orb(s * 2.65, 6, .1, .85, 1.1, .85, n, k, 31 + s).orb(s * 2.95, 4.2, .4, .75, 1.15, .8, n, k, 41 + s).orb(s * 3, 2.6, .75, 1.05, 1.0, 1.05, n, k, 51 + s); if (q < 2) m.col(C.team).rod([s * 2.9, 4.95, .3], [s * 2.93, 4.65, .34], .92, .92, 7); }
}
function gallwing(m: Mesh, q: number) {
  m.part(K.body).col(C.fur).orb(0, .7, -.3, .26, .26, .7, q ? 5 : 8, q ? 4 : 6).col(C.cream).orb(0, .78, .3, .34, .32, .34, q ? 5 : 8, q ? 4 : 5);
  m.part(K.head, [0, .75, .5]).col(C.black).orb(0, .74, .66, .19, .18, .19, 6, 4); if (q < 2) { m.col(C.glow).box(-.13, .78, .8, .09, .09, .07).box(.13, .78, .8, .09, .09, .07).col(C.wood); for (const s of [-1, 1]) m.rod([s * .07, .88, .74], [s * .36, 1.18, 1.12], .03, .06, 3); }
  for (const s of [-1, 1]) {
    m.part(K.wing, [s * .2, .85, 0], s); const w = (a: V3, b: V3, c: V3, d: V3) => m.quad(a, b, c, d).quad(d, c, b, a), X = (x: number, y: number, z: number): V3 => [s * x, y, z];
    m.col(C.team); w(X(.18, .87, .42), X(1.75, 1.0, .85), X(1.95, .98, .1), X(.18, .87, -.06)); m.col(C.dark); w(X(.18, .84, .0), X(1.35, .92, -.12), X(1.15, .88, -1.05), X(.18, .82, -.4));
    if (q < 2) { m.col(C.cream); w(X(1.1, 1.0, .5), X(1.5, 1.03, .55), X(1.52, 1.03, .22), X(1.12, 1.0, .18)); m.col(C.black); w(X(1.72, 1.02, .86), X(1.85, 1.02, .84), X(2.04, 1.0, .08), X(1.92, 1.0, .1)); }
  }
  if (q < 2) for (const s of [-1, 1]) m.part(K.chop, [s * .15, .6, .3]).col(C.black).rod([s * .14, .55, .3], [s * .2, .2, .62], .04, .01, 3);
}
/** Far model: a couple of coloured blocks that keep the silhouette when a figure is a few pixels tall. */
function far(m: Mesh, t: number) {
  if (t === 9) { m.part(K.body).col(C.cream).rod([0, .7, -.8], [0, .78, .7], .1, .28, 3, false); for (const s of [-1, 1]) { m.part(K.wing, [s * .2, .85, 0], s).col(C.team); const a: V3 = [s * .15, .87, .4], b: V3 = [s * 1.85, 1, .6], c: V3 = [s * .15, .85, -.7]; m.tri(a, b, c).tri(c, b, a); } return; }
  if (t === 4) { m.part(K.body).col(C.fur).box(0, 1, 0, .55, .95, 1.75, .85).col(C.team).box(0, 1.9, -.1, .55, .95, .6, .7).col(C.fur).rod([0, 1.4, .8], [0, 2.6, 1.2], .28, .1, 3, false); return; }
  if (t === 6) { m.part(K.body).col(C.team).box(0, .65, 0, .7, 1, .7, .7).col(C.glow).box(0, .68, .33, .34, .2, .12); return; }
  m.part(K.body).col(t === 1 ? C.iron : C.leather).box(0, .4, 0, t === 1 ? .55 : .36, .8, .26, 1.1).col(t === 3 ? C.cream : t === 1 ? C.iron : C.team).box(0, 1.1, 0, t === 1 ? .8 : .58, .8, .38, .75);
  if (t === 1) m.col(C.team).box(-.2, .98, .46, .86, 1.5, .1, .82); else if (t === 5) m.col(C.black).rod([0, 1.45, 0], [0, 1.85, 0], .3, .2, 4, false);
  else m.col(C.team).rod([0, t === 2 ? 1.6 : 1.42, 0], [0, 1.95, 0], t === 2 ? .44 : .25, 0, 4, false);
  if (t === 2) m.part(K.thrust, [.3, 1.3, 0]).col(C.wood).rod([.2, 1.12, -1.2], [.08, 1.37, 3.1], .045, .03, 3, false);
}
const AUTHORS = [scythehand, bulwark, pikewarden, reedbow, stagrider, sparklock, emberling, kilnback, cairn, gallwing];

export interface Bank { data: Float32Array; units: { first: number; count: number }[][]; props: { first: number; count: number }[] }
export function buildMeshes(): Bank {
  const all: number[] = [], add = (f: (m: Mesh) => void) => { const m = new Mesh(); f(m); const first = all.length / VERT; for (const x of m.v) all.push(x); return { first, count: m.v.length / VERT }; };
  const units = AUTHORS.map((a, t) => [0, 1, 2, 3].map(q => add(m => q < 3 || t === 7 || t === 8 ? a(m, Math.min(q, 2)) : far(m, t))));
  const props = [
    add(m => { m.col(C.trunk).rod([0, -1, 0], [0, 2.4, 0], .34, .24, 5, false).col(C.leaf); for (let i = 0; i < 4; i++) m.rod([0, 1.6 + i * 1.6, 0], [0, 4.6 + i * 1.7, 0], 2.3 - i * .48, 0, 7); }),
    add(m => { m.col(C.trunk).rod([0, -1, 0], [.2, 3.2, 0], .42, .26, 5, false).col(C.leaf).orb(0, 4.8, 0, 2.2, 1.8, 2.1, 7, 5, 3).orb(1.4, 4, .6, 1.4, 1.1, 1.4, 6, 4, 9).orb(-1.2, 4.3, -.7, 1.5, 1.2, 1.5, 6, 4, 14); }),
    add(m => { m.col(C.rock).orb(0, .3, 0, 1.5, 1.1, 1.3, 7, 5, 6).orb(1.3, .1, .6, .8, .6, .8, 6, 4, 13); }),
  ];
  while (units.length < NT) units.push([0, 1, 2, 3].map(() => ({ first: 0, count: 0 }))); // workshop slots, filled by setCustom
  return { data: new Float32Array(all), units, props };
}
