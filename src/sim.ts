import common from './shaders/common.wgsl?raw';
import simSrc from './shaders/sim.wgsl?raw';
import navSrc from './shaders/nav.wgsl?raw';
import { HN, Terrain } from './terrain';
import { NT, NTEAMS, STAT_KEYS, STATS_LEN, UnitStats } from './units';

export const UNIT_BYTES = 64, HDR = 128, DT = 1 / 30, NPROJ = 131072, NPART = 65536;
export interface Order { kind: 0 | 1 | 2; x: number; z: number }
export interface Input { possessed: number; flags: number; yaw: number; pitch: number; mx: number; mz: number; cam: number[] }
export interface Counts { alive: number[]; clash: number; shots: number; blasts: number; deaths: number; possKills: number; time: number }

export async function shader(device: GPUDevice, code: string, label: string) {
  const m = device.createShaderModule({ code, label });
  const bad = (await m.getCompilationInfo()).messages.filter(x => x.type === 'error');
  if (bad.length) throw new Error(bad.map(e => `${label}:${e.lineNum}: ${e.message}`).join('\n'));
  return m;
}

export class Sim {
  units!: GPUBuffer; snap!: GPUBuffer; proj!: GPUBuffer; parts!: GPUBuffer; stats!: GPUBuffer; hmap!: GPUTexture;
  /** True when any unit has a workshop shot, so battles without them skip that drawing pass. */
  looks = false; count = 0; time = 0; tick = 0; orders: Order[] = Array.from({ length: NTEAMS }, () => ({ kind: 0, x: 0, z: 0 }));
  injectAt: number[] | null = null; counts: Counts | null = null; unitView: { pos: number[]; hp: number; yaw: number; state: number; cd: number } | null = null;
  private grid!: GPUBuffer; private sorted!: GPUBuffer; private hits!: GPUBuffer; private flow!: GPUBuffer; private flowB!: GPUBuffer; private cost!: GPUBuffer; private params!: GPUBuffer;
  private pipes: Record<string, GPUComputePipeline> = {}; private relax!: GPUComputePipeline; private bg!: GPUBindGroup; private navBg!: GPUBindGroup[];
  private staging: { buf: GPUBuffer; busy: boolean }[] = []; private gen = 0;
  constructor(public device: GPUDevice, public cap: number) {}

  async init() {
    const d = this.device, B = (size: number, extra = 0, label = '') => d.createBuffer({ size, label, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra });
    this.units = B(this.cap * UNIT_BYTES, 0, 'units'); this.snap = B(this.cap * 16, 0, 'snap');
    this.grid = B((131329 + 16384) * 4); this.sorted = B((this.cap + 100000) * 16); this.hits = B((HDR + this.cap * 4) * 4);
    this.flow = B(16384 * NTEAMS * 32); this.flowB = B(16384 * NTEAMS * 32); this.cost = B(16384 * 4);
    this.proj = B(NPROJ * 32); this.parts = B(NPART * 32);
    const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.params = d.createBuffer({ size: 144, usage: U }); this.stats = d.createBuffer({ size: NTEAMS * NT * STATS_LEN * 4, usage: U });
    this.hmap = d.createTexture({ size: [HN, HN], format: 'rg32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const vis = GPUShaderStage.COMPUTE, st = { buffer: { type: 'storage' as const } };
    const layout = d.createBindGroupLayout({ entries: [
      { binding: 0, visibility: vis, buffer: {} }, { binding: 1, visibility: vis, buffer: {} },
      ...[2, 3, 4, 5, 6, 7, 8, 9].map(binding => ({ binding, visibility: vis, ...st })),
      { binding: 10, visibility: vis, texture: { sampleType: 'unfilterable-float' as const } }] });
    const mod = await shader(d, common + simSrc, 'sim'), pl = d.createPipelineLayout({ bindGroupLayouts: [layout] });
    await Promise.all(['clearMask', 'snapshot', 'prefixA', 'prefixB', 'prefixC', 'scatter', 'think', 'projectiles', 'inject', 'integrate'].map(async e => {
      this.pipes[e] = await d.createComputePipelineAsync({ layout: pl, compute: { module: mod, entryPoint: e }, label: e });
    }));
    const bufs = [this.params, this.stats, this.units, this.snap, this.grid, this.sorted, this.hits, this.flow, this.proj, this.parts];
    this.bg = d.createBindGroup({ layout, entries: [...bufs.map((buffer, binding) => ({ binding, resource: { buffer } })), { binding: 10, resource: this.hmap.createView() }] });
    this.relax = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: await shader(d, navSrc, 'nav') } });
    this.navBg = [[this.flow, this.flowB], [this.flowB, this.flow]].map(([a, b]) => d.createBindGroup({ layout: this.relax.getBindGroupLayout(0), entries: [this.grid, this.cost, a, b, this.params].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    for (let i = 0; i < 4; i++) this.staging.push({ buf: d.createBuffer({ size: HDR * 4 + UNIT_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), busy: false });
  }
  setTerrain(t: Terrain) {
    this.device.queue.writeTexture({ texture: this.hmap }, t.data as BufferSource, { bytesPerRow: HN * 8 }, [HN, HN]);
    this.device.queue.writeBuffer(this.cost, 0, t.nav as BufferSource);
  }
  setStats(all: UnitStats[][]) {
    const a = new Float32Array(NTEAMS * NT * STATS_LEN); this.looks = all.some(team => team.some(s => s.look > 0));
    all.forEach((team, t) => team.forEach((s, u) => STAT_KEYS.forEach((k, i) => a[(t * NT + u) * STATS_LEN + i] = s[k] ?? 0)));
    this.device.queue.writeBuffer(this.stats, 0, a);
  }
  /** Load a fresh battle. `alive` is per team*NT+type. */
  reset(data: ArrayBuffer, count: number, alive: number[]) {
    this.count = Math.min(count, this.cap); this.time = 0; this.tick = 0; this.gen++; this.counts = null; this.unitView = null; this.injectAt = null;
    const e = this.device.createCommandEncoder();
    for (const b of [this.grid, this.hits, this.proj, this.parts, this.snap]) e.clearBuffer(b);
    this.device.queue.submit([e.finish()]);
    if (this.count) this.device.queue.writeBuffer(this.units, 0, data, 0, this.count * UNIT_BYTES);
    const h = new Int32Array(HDR); alive.forEach((n, i) => h[8 + i] = n); this.device.queue.writeBuffer(this.hits, 0, h);
    const f = new Float32Array(16384 * NTEAMS * 8); for (let i = 0; i < f.length; i += 4) f[i] = 1e9;
    this.device.queue.writeBuffer(this.flow, 0, f); this.writeParams(null);
    const c = this.device.createCommandEncoder(), p = c.beginComputePass(); p.setBindGroup(0, this.bg); this.run(p, 'snapshot', Math.ceil(this.count / 64)); p.end();
    c.clearBuffer(this.grid); this.device.queue.submit([c.finish()]);
  }
  private run(p: GPUComputePassEncoder, n: string, x: number) { p.setPipeline(this.pipes[n]); p.dispatchWorkgroups(Math.max(1, x)); }
  private writeParams(inp: Input | null) {
    const b = new ArrayBuffer(144), f = new Float32Array(b), u = new Uint32Array(b);
    f[0] = DT; f[1] = this.time; u[2] = this.tick; u[3] = this.count;
    this.orders.forEach((o, i) => { f[4 + i * 4] = o.kind; f[5 + i * 4] = o.x; f[6 + i * 4] = o.z; });
    u[20] = inp && inp.possessed >= 0 ? inp.possessed : 0xffffffff;
    if (inp) { u[21] = inp.flags; f[22] = inp.yaw; f[23] = inp.pitch; f[24] = inp.mx; f[25] = inp.mz; f.set(inp.cam, 28); }
    if (this.injectAt) { f.set(this.injectAt, 32); f[35] = 1; this.injectAt = null; }
    this.device.queue.writeBuffer(this.params, 0, b);
  }
  step(inp: Input | null) {
    this.time += DT; this.tick++; this.writeParams(inp);
    const n = Math.ceil(this.count / 64), e = this.device.createCommandEncoder(), p = e.beginComputePass();
    p.setBindGroup(0, this.bg);
    this.run(p, 'clearMask', 256); this.run(p, 'snapshot', n); this.run(p, 'prefixA', 4); this.run(p, 'prefixB', 1); this.run(p, 'prefixC', 4); this.run(p, 'scatter', n);
    p.setPipeline(this.relax); const warm = this.tick < 4 ? 64 : 8;
    for (let k = 0; k < warm; k++) { p.setBindGroup(0, this.navBg[k & 1]); p.dispatchWorkgroups(16, 16, NTEAMS * 2); }
    p.setBindGroup(0, this.bg);
    this.run(p, 'think', n); this.run(p, 'inject', 1); this.run(p, 'projectiles', NPROJ / 64); this.run(p, 'integrate', n);
    p.end(); this.device.queue.submit([e.finish()]);
  }
  /** Non-blocking readback of the counters plus one watched unit. */
  poll(watch: number) {
    const s = this.staging.find(x => !x.busy); if (!s) return; s.busy = true; const gen = this.gen, time = this.time;
    const e = this.device.createCommandEncoder(); e.copyBufferToBuffer(this.hits, 0, s.buf, 0, HDR * 4);
    if (watch >= 0 && watch < this.count) e.copyBufferToBuffer(this.units, watch * UNIT_BYTES, s.buf, HDR * 4, UNIT_BYTES);
    this.device.queue.submit([e.finish()]);
    s.buf.mapAsync(GPUMapMode.READ).then(() => {
      const c = s.buf.getMappedRange().slice(0); s.buf.unmap(); s.busy = false; if (gen !== this.gen) return;
      const i = new Int32Array(c), f = new Float32Array(c, HDR * 4), u = new Uint32Array(c, HDR * 4);
      if (this.counts && this.counts.time > time) return;
      this.counts = { alive: Array.from(i.slice(8, 8 + NTEAMS * NT)), clash: i[3], shots: i[4], blasts: i[5], deaths: i[6], possKills: i[7], time };
      this.unitView = watch >= 0 ? { pos: [f[0], f[1], f[2]], hp: f[3], yaw: f[7], state: (u[8] >> 16) & 255, cd: f[10] } : null;
    }).catch(() => { s.busy = false; });
  }
  async readUnits() {
    const size = this.count * UNIT_BYTES, b = this.device.createBuffer({ size: Math.max(64, size), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = this.device.createCommandEncoder(); e.copyBufferToBuffer(this.units, 0, b, 0, size); this.device.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ); const r = b.getMappedRange().slice(0); b.destroy(); return r;
  }
}
