// How a workshop character's shots look: arrows, bullets, bolts and shells.
export const SHOTS = { auto: 'Standard', orb: 'Orb', arrow: 'Arrow', beam: 'Beam', star: 'Star', ring: 'Ring', crescent: 'Crescent', crystal: 'Crystal', flame: 'Fireball', lightning: 'Lightning', blade: 'Throwing star', rock: 'Rock' } as const;
export const TRAILS = { none: 'None', streak: 'Streak', smoke: 'Smoke', sparkle: 'Sparkles', wave: 'Twin waves' } as const;
export const IMPACTS = { none: 'None', flash: 'Flash', ring: 'Shock ring', sparks: 'Sparks', smoke: 'Smoke puff' } as const;
export type ShotShape = keyof typeof SHOTS; export type Trail = keyof typeof TRAILS; export type Impact = keyof typeof IMPACTS;
/** size is the width in metres, length counts widths, spin is turns per second, trailLen is metres, impactSize is a multiple of the usual burst. */
export interface Shot { shape: ShotShape; size: number; length: number; color2: string; glow: boolean; spin: number; trail: Trail; trailLen: number; impact: Impact; impactSize: number }
export const SHOT_LIMITS = { size: [.05, 4], length: [.4, 12], spin: [-8, 8], trailLen: [0, 8], impactSize: [.2, 5] } as const;
/** These turn on the spot instead of pointing along their path. */
export const ROUND: ShotShape[] = ['star', 'ring', 'blade', 'rock'];
export const plainShot = (): Shot => ({ shape: 'auto', size: .5, length: 1, color2: '#ffffff', glow: true, spin: 0, trail: 'none', trailLen: 2, impact: 'flash', impactSize: 1 });
const S = (name: string, fx: string, o: Partial<Shot>) => ({ name, fx, shot: { ...plainShot(), ...o } });
export const SHOT_PRESETS = [
  S('Fireball', '#ffb02e', { shape: 'flame', size: .7, length: 1.8, color2: '#ff3b14', trail: 'smoke', trailLen: 2.5, impact: 'flash', impactSize: 2 }),
  S('Ice shard', '#bff1ff', { shape: 'crystal', size: .3, length: 3.2, color2: '#3f8fe0', trail: 'sparkle', trailLen: 2, impact: 'sparks', impactSize: 1.6 }),
  S('Lightning', '#a9c8ff', { shape: 'lightning', size: .7, length: 3, color2: '#4a5cff', impact: 'sparks', impactSize: 1.8 }),
  S('Laser', '#ff4a4a', { shape: 'beam', size: .22, length: 9, color2: '#ff1030', impact: 'sparks', impactSize: 1 }),
  S('Magic orb', '#d58bff', { shape: 'orb', size: .5, color2: '#5a2bff', trail: 'wave', trailLen: 2.5, impact: 'ring', impactSize: 2 }),
  S('Star', '#ffe36b', { shape: 'star', size: .7, color2: '#ff9a2e', spin: 1, trail: 'sparkle', trailLen: 2.5, impact: 'flash', impactSize: 1.5 }),
  S('Wind blade', '#a4ffd0', { shape: 'crescent', size: 1.2, length: .6, color2: '#35c98d', trail: 'streak', trailLen: 1.5, impact: 'ring', impactSize: 1.6 }),
  S('Poison', '#b4ff3d', { shape: 'orb', size: .4, length: 1.4, color2: '#2f8f1f', trail: 'smoke', trailLen: 2.5, impact: 'smoke', impactSize: 2 }),
  S('Heavy arrow', '#7a5230', { shape: 'arrow', size: .26, length: 6, color2: '#c9ccd2', glow: false, impact: 'none' }),
  S('Throwing star', '#aab2bd', { shape: 'blade', size: .5, color2: '#3a3f48', glow: false, spin: 4, trail: 'streak', trailLen: 1, impact: 'sparks', impactSize: .8 }),
  S('Boulder', '#8a8178', { shape: 'rock', size: 1, color2: '#4f4943', glow: false, spin: .6, trail: 'smoke', trailLen: 1.5, impact: 'smoke', impactSize: 2 }),
  S('Cannonball', '#3b3d44', { shape: 'orb', size: .5, color2: '#1e1f24', glow: false, trail: 'smoke', trailLen: 3, impact: 'smoke', impactSize: 1.8 }),
];
const at = (o: object, k: string) => Object.keys(o).indexOf(k);
/** Squeeze the choices into one whole number under 2^24, which a float carries exactly. Layout is in common.wgsl. scale shrinks the trail for the workshop view. */
export const packLook = (s: Shot, scale = 1) => { const q = (v: number, k: number, max: number) => Math.max(0, Math.min(max, Math.round(v * k))); return s.shape === 'auto' ? 0 : at(SHOTS, s.shape) + (+s.glow) * 16 + at(TRAILS, s.trail) * 32 + at(IMPACTS, s.impact) * 256 + q(s.trailLen * scale, 10, 127) * 2048 + q(s.impactSize, 10, 63) * 262144; };
