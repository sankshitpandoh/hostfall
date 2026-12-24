import { Squad } from './army';
import { UNITS } from './units';
const T = Object.fromEntries(UNITS.map((u, i) => [u.id, i])) as Record<string, number>, S = Math.PI;
const q = (team: number, u: string, count: number, x: number, z: number, yaw: number, width = 0, form = 0): Squad => ({ team, type: T[u], count, form, x, z, yaw, width });
export interface Scenario { name: string; custom?: boolean; map: string; squads: Squad[] }
export const SCENARIOS: Scenario[] = [
  { name: 'Meadow at first light', map: 'meadow', squads: [
    q(0, 'bulwark', 3000, 0, -60, 0, 240), q(0, 'pikewarden', 3000, 0, -84, 0, 240), q(0, 'reedbow', 2500, 0, -112, 0, 220), q(0, 'stagrider', 500, -165, -70, 0, 70, 2), q(0, 'stagrider', 500, 165, -70, 0, 70, 2),
    q(1, 'scythehand', 7000, 0, 60, S, 260), q(1, 'sparklock', 1600, 0, 105, S, 220), q(1, 'emberling', 500, 0, 44, S, 200, 4), q(1, 'cairn', 6, 0, 130, S, 180), q(1, 'gallwing', 450, 0, 165, S, 160, 4)] },
  { name: 'Workshop duel', custom: true, map: 'meadow', squads: [q(1, 'c0', 1000, 0, -52, 0, 110), q(0, 'c1', 1000, 0, 52, S, 130)] },
  { name: 'Hold the fords', map: 'fords', squads: [
    q(1, 'bulwark', 900, -235, 62, S, 60), q(1, 'bulwark', 900, 10, 62, S, 60), q(1, 'bulwark', 900, 245, 62, S, 60), q(1, 'reedbow', 2400, 0, 110, S, 300), q(1, 'kilnback', 12, 0, 160, S, 150),
    q(0, 'scythehand', 9000, 0, -110, 0, 420), q(0, 'pikewarden', 3000, 0, -160, 0, 300), q(0, 'emberling', 600, 10, -90, 0, 80, 4)] },
  { name: 'Four giants, ten thousand blades', map: 'hollow', squads: [q(2, 'cairn', 4, 0, 0, 0, 34), q(1, 'scythehand', 5000, 0, -120, 0, 200), q(1, 'scythehand', 5000, 0, 120, S, 200)] },
  { name: 'Last stand on the crown', map: 'crown', squads: [
    q(2, 'pikewarden', 2400, 0, 0, 0, 0, 3), q(2, 'sparklock', 900, 0, 15, 0, 60, 0), q(2, 'kilnback', 6, 0, 0, 0, 50),
    q(0, 'scythehand', 4000, -230, 0, S / 2, 150), q(0, 'scythehand', 4000, 230, 0, -S / 2, 150), q(0, 'stagrider', 900, 0, -230, 0, 120, 2), q(0, 'gallwing', 700, 0, 240, S, 120, 4)] },
  { name: 'Four banners, no friends', map: 'saltpan', squads: [
    q(0, 'scythehand', 4000, -210, -190, .8, 130), q(0, 'reedbow', 1200, -240, -225, .8, 130), q(1, 'bulwark', 2800, 210, -190, -.8, 130), q(1, 'sparklock', 1000, 240, -225, -.8, 130),
    q(2, 'pikewarden', 3200, -210, 190, S - .8, 130), q(2, 'emberling', 700, -180, 160, S - .8, 100, 4), q(3, 'stagrider', 1300, 210, 190, S + .8, 130, 2), q(3, 'cairn', 6, 235, 220, S + .8, 60)] },
  { name: 'The great meadow', map: 'meadow', squads: [
    q(0, 'bulwark', 12000, 0, -60, 0, 480), q(0, 'scythehand', 26000, 0, -105, 0, 480), q(0, 'reedbow', 12000, 0, -200, 0, 440), q(1, 'pikewarden', 16000, 0, 60, S, 480), q(1, 'scythehand', 22000, 0, 110, S, 480), q(1, 'sparklock', 12000, 0, 195, S, 440)] },
];
