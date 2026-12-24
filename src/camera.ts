import { Terrain } from './terrain';
export class Camera {
  pos = [0, 70, -190]; yaw = 0; pitch = -.36; fov = .95; vel = [0, 0, 0];
  get dir() { const c = Math.cos(this.pitch); return [Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c]; }
  look(dx: number, dy: number, k = .0032) { this.yaw -= dx * k; this.pitch = Math.max(-1.52, Math.min(1.3, this.pitch - dy * k)); }
  /** World ray through a point in 0..1 screen space. */
  ray(u: number, v: number, asp: number) {
    const d = this.dir, t = Math.tan(this.fov / 2), r = [-Math.cos(this.yaw), 0, Math.sin(this.yaw)], up = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
    const x = (u * 2 - 1) * t * asp, y = (1 - v * 2) * t, o = [0, 1, 2].map(i => d[i] + r[i] * x + up[i] * y), l = Math.hypot(...o); return o.map(q => q / l);
  }
  update(dt: number, keys: Set<string>, t: Terrain) {
    const has = (...k: string[]) => +k.some(q => keys.has(q)), f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), s = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'), u = has('KeyE') - has('KeyQ');
    const h = Math.max(3, this.pos[1] - t.height(this.pos[0], this.pos[2])), sp = (14 + h * .9) * (has('ShiftLeft', 'ShiftRight') ? 3 : 1), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const want = [(sy * f - cy * s) * sp, u * sp * .8, (cy * f + sy * s) * sp], a = 1 - Math.exp(-dt * 9);
    for (let i = 0; i < 3; i++) { this.vel[i] += (want[i] - this.vel[i]) * a; this.pos[i] += this.vel[i] * dt; } this.clamp(t);
  }
  dolly(amount: number, dir: number[], t: Terrain) { const h = Math.max(4, this.pos[1] - t.height(this.pos[0], this.pos[2])); for (let i = 0; i < 3; i++) this.pos[i] += dir[i] * amount * h; this.clamp(t); }
  clamp(t: Terrain) {
    const r = Math.hypot(this.pos[0], this.pos[2]); if (r > 500) { this.pos[0] *= 500 / r; this.pos[2] *= 500 / r; }
    this.pos[1] = Math.min(520, Math.max(this.pos[1], Math.max(t.height(this.pos[0], this.pos[2]), t.map.water) + 1.6));
  }
}
