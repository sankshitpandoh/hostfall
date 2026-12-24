// One table drives everything: simulation, rendering sizes and the editor UI.
export interface UnitStats {
  hp: number; damage: number; period: number; reach: number;
  range: number; speed: number; armor: number; blast: number;
  radius: number; height: number; mass: number; antiLarge: number;
  shotSpeed: number; kind: number; knock: number; accel: number;
  fly: number; fx: number; chain: number;
  /** Workshop shots only. look 0 draws the plain shot of the fighting style; see packLook in forge/shot.ts. */
  look: number; shotSize: number; shotLen: number; fx2: number; shotSpin: number;
}
export interface UnitDef { id: string; name: string; blurb: string; big: boolean; spacing: number; max: number; empty?: boolean; stats: UnitStats }

// kind: 0 melee, 1 arrow, 2 bullet, 3 mortar, 4 self-destruct, 5 stomp (area melee), 6 diving melee, 7 charge, 8 magic bolt
export const statLine = (o: Partial<UnitStats>): UnitStats => ({
  hp: 60, damage: 14, period: 1, reach: 1, range: 0, speed: 4, armor: 0, blast: 0,
  radius: 0.4, height: 1.8, mass: 1, antiLarge: 1, shotSpeed: 0, kind: 0, knock: 1.5, accel: 6, fly: 0, fx: 0x9fd8ff, chain: 0, look: 0, shotSize: .5, shotLen: 1, fx2: 0xffffff, shotSpin: 0, ...o,
});

export const UNITS: UnitDef[] = [
  { id: 'scythehand', name: 'Scythehand', blurb: 'Quick, cheap, deadly in a crowd', big: false, spacing: 1.15, max: 50000,
    stats: statLine({ hp: 62, damage: 15, period: 0.9, reach: 1.1, speed: 5.4 }) },
  { id: 'bulwark', name: 'Bulwark', blurb: 'Tower shield, slow, hard to shift', big: false, spacing: 1.35, max: 50000,
    stats: statLine({ hp: 165, damage: 17, period: 1.25, speed: 3.4, armor: 6, radius: 0.5, height: 2, mass: 2.4, knock: 3 }) },
  { id: 'pikewarden', name: 'Pikewarden', blurb: 'Long reach, breaks large targets', big: false, spacing: 1.2, max: 50000,
    stats: statLine({ hp: 85, damage: 17, period: 1.4, reach: 3, speed: 4, armor: 1, antiLarge: 3.2 }) },
  { id: 'reedbow', name: 'Reedbow', blurb: 'Volleys of arcing arrows', big: false, spacing: 1.3, max: 50000,
    stats: statLine({ hp: 45, damage: 15, period: 2.8, range: 88, speed: 4.2, shotSpeed: 32, kind: 1, knock: 1 }) },
  { id: 'stagrider', name: 'Stagrider', blurb: 'Shock charge that throws bodies', big: false, spacing: 2.5, max: 20000,
    stats: statLine({ hp: 210, damage: 34, period: 1.1, reach: 1.7, speed: 11, armor: 2, radius: 0.85, height: 2.7, mass: 6, knock: 8, accel: 2.2, kind: 7 }) },
  { id: 'sparklock', name: 'Sparklock', blurb: 'Flat, fast shot that punches armour', big: false, spacing: 1.3, max: 50000,
    stats: statLine({ hp: 52, damage: 37, period: 5.2, range: 54, speed: 3.9, shotSpeed: 120, kind: 2, knock: 1.2 }) },
  { id: 'emberling', name: 'Emberling', blurb: 'Runs in and bursts, chains together', big: false, spacing: 1.5, max: 20000,
    stats: statLine({ hp: 34, damage: 85, period: 0.5, reach: 0.8, speed: 7.4, blast: 4.5, radius: 0.45, height: 1.2, kind: 4, knock: 13 }) },
  { id: 'kilnback', name: 'Kilnback', blurb: 'Walking mortar with enormous range', big: true, spacing: 6, max: 600,
    stats: statLine({ hp: 1100, damage: 130, period: 6, range: 170, speed: 2, armor: 8, blast: 6.5, radius: 1.9, height: 3.6, mass: 40, shotSpeed: 24, kind: 3, knock: 14, accel: 2 }) },
  { id: 'cairn', name: 'Cairn', blurb: 'Stone giant, sweeps whole ranks away', big: true, spacing: 8, max: 600,
    stats: statLine({ hp: 9000, damage: 105, period: 1.9, reach: 2.2, speed: 3.8, armor: 9, blast: 4.6, radius: 2.4, height: 9.5, mass: 200, kind: 5, knock: 17, accel: 2 }) },
  { id: 'gallwing', name: 'Gallwing', blurb: 'Flies over the line and dives', big: false, spacing: 2.6, max: 20000,
    stats: statLine({ hp: 130, damage: 31, period: 1, reach: 1.6, speed: 12, radius: 0.8, height: 1.4, mass: 1.5, kind: 6, fly: 1, knock: 5, accel: 2.5 }) },
];
export const BUILTIN = UNITS.length, SLOTS = 6;
for (let i = 0; i < SLOTS; i++) UNITS.push({ id: 'c' + i, name: 'Empty', blurb: '', big: false, spacing: 1.3, max: 50000, empty: true, stats: statLine({}) });
export const NT = UNITS.length;
export const NTEAMS = 4;
export const TEAMS = [
  { name: 'Madder', color: '#d2452f' }, { name: 'Verdigris', color: '#1c97a0' },
  { name: 'Saffron', color: '#e2a81c' }, { name: 'Mulberry', color: '#8a4fb0' },
];
export const STAT_KEYS = ['hp', 'damage', 'period', 'reach', 'range', 'speed', 'armor', 'blast', 'radius', 'height', 'mass', 'antiLarge', 'shotSpeed', 'kind', 'knock', 'accel', 'fly', 'fx', 'chain', 'look', 'shotSize', 'shotLen', 'fx2', 'shotSpin'] as const;
/** Floats per entry of the Stats table; must match the Stats struct in common.wgsl. */
export const STATS_LEN = STAT_KEYS.length;
export const defaultStats = () => Array.from({ length: NTEAMS }, () => UNITS.map(u => ({ ...u.stats })));
