// Height + walkability come from one array used by GPU, camera and placement alike.
export const WORLD = 1024, HN = 512, CELL = WORLD / HN, HALF = WORLD / 2, PLAY = 400;
export interface Theme {
  sun: [number, number, number]; sunCol: [number, number, number]; skyTop: [number, number, number]; skyLow: [number, number, number];
  low: [number, number, number]; high: [number, number, number]; rock: [number, number, number]; grass: number; tree: number; fog: number;
  water: [number, number, number]; leaf: [number, number, number];
}
export interface MapDef { id: string; name: string; note: string; water: number; theme: Theme; h: (x: number, z: number) => number }

const hash = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x: number, y: number, o = 5) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= .5; } return s; };
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const MAPS: MapDef[] = [
  { id: 'meadow', name: 'Long Meadow', note: 'Open rolling ground', water: -50,
    h: (x, z) => (fbm(x / 170 + 3, z / 170 + 8, 4) - .5) * 26,
    theme: { sun: [.55, .5, .35], sunCol: [1.0, .86, .64], skyTop: [.23, .45, .68], skyLow: [.93, .84, .69], low: [.33, .4, .19], high: [.47, .46, .25], rock: [.46, .41, .35], grass: 1, tree: 1, fog: .00095, water: [.1, .3, .35], leaf: [.24, .38, .15] } },
  { id: 'fords', name: 'Three Fords', note: 'A river with three crossings', water: 0,
    h: (x, z) => {
      const mid = Math.sin(x / 120) * 34 + Math.sin(x / 47 + 1) * 7, d = Math.abs(z - mid);
      const ford = Math.max(...[-235, 10, 245].map(f => 1 - ss(20, 36, Math.abs(x - f))));
      const land = 4.5 + fbm(x / 130, z / 130 + 4, 4) * 15 * ss(30, 150, d);
      return mix(mix(-6, -.45, ford), land, ss(16, 46, d));
    },
    theme: { sun: [-.5, .42, .5], sunCol: [1.0, .8, .6], skyTop: [.3, .47, .62], skyLow: [.96, .81, .68], low: [.27, .38, .21], high: [.41, .45, .26], rock: [.4, .4, .37], grass: 1, tree: 1.3, fog: .0012, water: [.08, .29, .34], leaf: [.17, .34, .19] } },
  { id: 'crown', name: 'Broken Crown', note: 'Cliff plateau with four ramps', water: -50,
    h: (x, z) => {
      const r = Math.hypot(x, z) + (fbm(x / 60, z / 60, 3) - .5) * 26, a = Math.atan2(z, x);
      const ramp = Math.pow(Math.abs(Math.cos(2 * a)), 10);
      const cliff = 1 - ss(118, 132, r), slope = 1 - ss(85, 205, r);
      return (fbm(x / 140 + 9, z / 140, 4) - .5) * 14 + 27 * mix(cliff, slope, ss(.25, .7, ramp));
    },
    theme: { sun: [.6, .36, -.45], sunCol: [1.0, .74, .53], skyTop: [.33, .4, .6], skyLow: [.98, .74, .58], low: [.4, .36, .19], high: [.6, .45, .26], rock: [.5, .36, .29], grass: .8, tree: .7, fog: .0011, water: [.1, .3, .35], leaf: [.5, .34, .12] } },
  { id: 'saltpan', name: 'Saltpan Narrows', note: 'Desert ridge, two gaps', water: -50,
    h: (x, z) => {
      const line = Math.sin(x / 90) * 18, d = Math.abs(z - line);
      const gap = Math.max(1 - ss(34, 52, Math.abs(x + 130)), 1 - ss(34, 52, Math.abs(x - 150)));
      const ridge = (1 - ss(20, 40, d + (fbm(x / 25, z / 25, 3) - .5) * 14)) * (1 - gap);
      const mesa = ss(.66, .7, fbm(x / 95 + 40, z / 95 + 7, 3)) * ss(90, 130, d);
      return ridge * (30 + fbm(x / 30, z / 30, 3) * 12) + mesa * 16 + Math.sin((x + z * .4) / 22 + fbm(x / 70, z / 70, 2) * 7) * .9 + fbm(x / 150, z / 150, 3) * 7;
    },
    theme: { sun: [-.45, .62, -.4], sunCol: [1.0, .9, .74], skyTop: [.27, .52, .7], skyLow: [.95, .87, .75], low: [.77, .6, .41], high: [.85, .7, .52], rock: [.63, .37, .26], grass: .05, tree: .12, fog: .0011, water: [.1, .3, .35], leaf: [.42, .45, .25] } },
  { id: 'hollow', name: 'Pale Hollow', note: 'Snowbound bowl', water: -50,
    h: (x, z) => ss(60, 400, Math.hypot(x, z)) * 40 + (fbm(x / 110 + 5, z / 110, 5) - .5) * 17,
    theme: { sun: [.6, .3, .5], sunCol: [1.0, .8, .69], skyTop: [.35, .47, .63], skyLow: [.92, .82, .81], low: [.78, .83, .89], high: [.92, .93, .95], rock: [.38, .4, .46], grass: 0, tree: 1, fog: .0016, water: [.1, .3, .35], leaf: [.2, .31, .3] } },
];

export class Terrain {
  data = new Float32Array(HN * HN * 2); // height, block
  nav = new Float32Array(128 * 128);    // extra travel cost
  constructor(public map: MapDef) {
    const D = this.data;
    for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF, r = Math.hypot(x, z);
      const rim = ss(PLAY + 6, PLAY + 105, r);
      D[(j * HN + i) * 2] = map.h(x, z) + rim * (16 + fbm(x / 80 + 60, z / 80, 4) * 62);
    }
    for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
      const g = (a: number, b: number) => D[(Math.min(HN - 1, Math.max(0, b)) * HN + Math.min(HN - 1, Math.max(0, a))) * 2];
      const slope = Math.hypot(g(i + 1, j) - g(i - 1, j), g(i, j + 1) - g(i, j - 1)) / (2 * CELL);
      const x = i * CELL - HALF, z = j * CELL - HALF, h = g(i, j);
      D[(j * HN + i) * 2 + 1] = slope > .82 || h < map.water - 1.3 || Math.hypot(x, z) > PLAY + 6 ? 1 : 0;
    }
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      let n = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) n += D[((j * 4 + b) * HN + i * 4 + a) * 2 + 1];
      this.nav[j * 128 + i] = n > 5 ? 400 : n * 3;
    }
    // keep routes a little off the walls so columns do not scrape along them
    const base = this.nav.slice(); for (let j = 1; j < 127; j++) for (let i = 1; i < 127; i++) if (base[j * 128 + i] < 400) { let w = 0; for (const o of [-1, 1, -128, 128]) if (base[j * 128 + i + o] >= 400) w++; this.nav[j * 128 + i] += w * 5; }
  }
  sample(x: number, z: number, c = 0) {
    const u = Math.min(HN - 1.001, Math.max(0, (x + HALF) / CELL)), v = Math.min(HN - 1.001, Math.max(0, (z + HALF) / CELL));
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, D = this.data, o = (j * HN + i) * 2 + c;
    return mix(mix(D[o], D[o + 2], fx), mix(D[o + HN * 2], D[o + HN * 2 + 2], fx), fz);
  }
  height(x: number, z: number) { return this.sample(x, z); }
  blocked(x: number, z: number) { return this.sample(x, z, 1) > .45; }
  raycast(o: number[], d: number[]): [number, number, number] | null {
    let t = 0, prev = 0;
    for (let k = 0; k < 600; k++) {
      const y = o[1] + d[1] * t, x = o[0] + d[0] * t, z = o[2] + d[2] * t;
      if (Math.abs(x) > HALF + 900 || Math.abs(z) > HALF + 900) return null;
      const gap = y - this.height(x, z);
      if (gap < 0) {
        let a = prev, b = t;
        for (let q = 0; q < 12; q++) { const m = (a + b) / 2; if (o[1] + d[1] * m < this.height(o[0] + d[0] * m, o[2] + d[2] * m)) b = m; else a = m; }
        return [o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b];
      }
      prev = t; t += Math.max(.4, gap * .45);
      if (t > 2500) return null;
    }
    return null;
  }
}
