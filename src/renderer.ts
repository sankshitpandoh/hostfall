import common from './shaders/common.wgsl?raw';
import rsrc from './shaders/render.wgsl?raw';
import csrc from './shaders/cull.wgsl?raw';
import { Sim, NPART, NPROJ, shader } from './sim';
import { Terrain, noise, PLAY } from './terrain';
import { buildMeshes, Bank, VERT } from './meshes';
import { BUILTIN, NT, NTEAMS, SLOTS, TEAMS, UNITS, UnitStats, STAT_KEYS, STATS_LEN } from './units';
import { Camera } from './camera';
import { LOD_TRIS } from './forge/model';
import { inv, lookDir, M4, mul, ortho, persp, rgb } from './math';

const FR = 656 / 4, BK = NT * 5, SLOT_VERTS = LOD_TRIS.reduce((a, b) => a + b * 3, 0), DF: GPUTextureFormat = 'depth32float', STRIDE = 256;
export interface Overlay { brush: { x: number; z: number; yaw: number; hw: number; front: number; back: number } | null; color: string; mark: { x: number; z: number; r: number } | null; possessed: number }

export class Renderer {
  ctx: GPUCanvasContext; fmt: GPUTextureFormat; scale = 1; tex: GPUTexture[] = []; bank: Bank = buildMeshes(); lod = 1; shadowRadius = 60;
  private P: Record<string, GPURenderPipeline> = {}; private C: Record<string, GPUComputePipeline> = {};
  private fbuf!: GPUBuffer; private cbuf!: GPUBuffer; private vis!: GPUBuffer; private args!: GPUBuffer; private bases!: GPUBuffer; private vb!: GPUBuffer; private ib!: GPUBuffer; private pinst: GPUBuffer | null = null; private pcount = [0, 0, 0]; private stride = STRIDE;
  private g0!: GPUBindGroup; private g0s!: GPUBindGroup; private g1!: GPUBindGroup; private g2!: GPUBindGroup; private cg!: GPUBindGroup; private smap!: GPUTexture; private L: GPUBindGroupLayout[] = []; private dummy!: GPUTexture; private smp!: GPUSampler;
  private typeOff: number[] = new Array(NT).fill(0); private chunkY: [number, number][] = []; private terrain!: Terrain;
  private bound = UNITS.map(u => u.big ? [6.5, 4.5] : [1.9, 1]);
  constructor(public device: GPUDevice, public canvas: HTMLCanvasElement, public sim: Sim) { this.ctx = canvas.getContext('webgpu')!; this.fmt = navigator.gpu.getPreferredCanvasFormat(); this.ctx.configure({ device, format: this.fmt, alphaMode: 'opaque' }); }

  async init() {
    const d = this.device, cap = this.sim.cap, U = GPUBufferUsage, S = GPUShaderStage, both = S.VERTEX | S.FRAGMENT;
    this.fbuf = d.createBuffer({ size: FR * 4, usage: U.UNIFORM | U.COPY_DST }); this.cbuf = d.createBuffer({ size: 416, usage: U.UNIFORM | U.COPY_DST });
    this.vis = d.createBuffer({ size: (cap * 5 + NPROJ) * 4, usage: U.STORAGE }); this.args = d.createBuffer({ size: (BK + 1) * 16, usage: U.STORAGE | U.INDIRECT | U.COPY_DST });
    this.bases = d.createBuffer({ size: STRIDE * (BK + 65), usage: U.UNIFORM | U.COPY_DST }); this.vb = d.createBuffer({ size: this.bank.data.byteLength + SLOTS * SLOT_VERTS * VERT * 4, usage: U.VERTEX | U.COPY_DST }); d.queue.writeBuffer(this.vb, 0, this.bank.data as BufferSource);
    const idx = new Uint32Array(64 * 64 * 6); let k = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const a = j * 65 + i; idx.set([a, a + 65, a + 1, a + 1, a + 65, a + 66], k); k += 6; }
    this.ib = d.createBuffer({ size: idx.byteLength, usage: U.INDEX | U.COPY_DST }); d.queue.writeBuffer(this.ib, 0, idx);
    this.smap = d.createTexture({ size: [2048, 2048], format: DF, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.dummy = d.createTexture({ size: [1, 1], format: DF, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.smp = d.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    const ro = { buffer: { type: 'read-only-storage' as const } };
    this.L = [
      d.createBindGroupLayout({ entries: [{ binding: 0, visibility: both, buffer: {} }, { binding: 1, visibility: both, texture: { sampleType: 'unfilterable-float' } }, { binding: 2, visibility: both, texture: { sampleType: 'depth' } }, { binding: 3, visibility: both, sampler: { type: 'comparison' } }, { binding: 4, visibility: both, buffer: {} }] }),
      d.createBindGroupLayout({ entries: [{ binding: 0, visibility: S.VERTEX, ...ro }, { binding: 1, visibility: S.VERTEX, ...ro }, { binding: 2, visibility: S.VERTEX, ...ro }, { binding: 3, visibility: S.VERTEX, buffer: { hasDynamicOffset: true, minBindingSize: 16 } }] }),
      d.createBindGroupLayout({ entries: [{ binding: 0, visibility: S.VERTEX, ...ro }, { binding: 1, visibility: S.VERTEX, ...ro }] }),
    ];
    this.g0 = this.group0(this.fbuf, this.smap); this.g0s = this.group0(this.fbuf, this.dummy); this.g1 = this.group1(this.sim.units, this.sim.snap, this.vis);
    this.g2 = d.createBindGroup({ layout: this.L[2], entries: [{ binding: 0, resource: { buffer: this.sim.proj } }, { binding: 1, resource: { buffer: this.sim.parts } }] });
    const m = await shader(d, common + rsrc, 'render'), pl = d.createPipelineLayout({ bindGroupLayouts: this.L });
    const F = (n: number, o: number, loc: number) => ({ shaderLocation: loc, offset: o, format: `float32x${n}` as GPUVertexFormat }), vbuf: GPUVertexBufferLayout = { arrayStride: VERT * 4, attributes: [F(3, 0, 0), F(3, 12, 1), F(3, 24, 2), F(3, 36, 3)] }, pbuf: GPUVertexBufferLayout = { arrayStride: 32, stepMode: 'instance', attributes: [F(4, 0, 4), F(4, 16, 5)] };
    const main = async (n: string, vs: string, fs: string, o: { bufs?: GPUVertexBufferLayout[]; cull?: GPUCullMode; write?: boolean; cmp?: GPUCompareFunction; blend?: GPUBlendState; strip?: boolean } = {}) => {
      this.P[n] = await d.createRenderPipelineAsync({ label: n, layout: pl, vertex: { module: m, entryPoint: vs, buffers: o.bufs ?? [] }, fragment: { module: m, entryPoint: fs, targets: [{ format: this.fmt, blend: o.blend }] }, primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list', cullMode: o.cull ?? 'none' }, depthStencil: { format: DF, depthWriteEnabled: o.write ?? true, depthCompare: o.cmp ?? 'greater' }, multisample: { count: 4 } });
    };
    const shad = async (n: string, vs: string, bufs: GPUVertexBufferLayout[]) => { this.P[n] = await d.createRenderPipelineAsync({ label: n, layout: pl, vertex: { module: m, entryPoint: vs, buffers: bufs }, primitive: { cullMode: 'none' }, depthStencil: { format: DF, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 } }); };
    const alpha: GPUBlendState = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } }, pre: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    await Promise.all([main('unit', 'vsUnit', 'fsUnit', { bufs: [vbuf], cull: 'back' }), main('prop', 'vsProp', 'fsUnit', { bufs: [vbuf, pbuf], cull: 'back' }), main('terrain', 'vsTerrain', 'fsTerrain'), main('sky', 'vsSky', 'fsSky', { write: false, cmp: 'equal' }), main('water', 'vsWater', 'fsWater', { write: false, blend: alpha, strip: true }), main('grass', 'vsGrass', 'fsGrass'), main('proj', 'vsProj', 'fsPart', { blend: pre }), main('shot', 'vsShot', 'fsShot', { write: false, blend: pre }), main('part', 'vsPart', 'fsPart', { write: false, blend: pre }), shad('unitS', 'vsUnitSh', [vbuf]), shad('propS', 'vsPropSh', [vbuf, pbuf])]);
    const cm = await shader(d, common + csrc, 'cull'), cl = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: S.COMPUTE, buffer: {} }, { binding: 1, visibility: S.COMPUTE, ...ro }, { binding: 2, visibility: S.COMPUTE, ...ro }, { binding: 3, visibility: S.COMPUTE, buffer: { type: 'storage' } }, { binding: 4, visibility: S.COMPUTE, buffer: { type: 'storage' } }] }), cpl = d.createPipelineLayout({ bindGroupLayouts: [cl] });
    for (const e of ['cull', 'cullProj']) this.C[e] = await d.createComputePipelineAsync({ layout: cpl, compute: { module: cm, entryPoint: e } });
    this.cg = d.createBindGroup({ layout: cl, entries: [this.cbuf, this.sim.units, this.sim.proj, this.vis, this.args].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    this.setTypeCounts(new Array(NTEAMS * NT).fill(0));
  }
  private group0(f: GPUBuffer, s: GPUTexture, stats = this.sim.stats) { return this.device.createBindGroup({ layout: this.L[0], entries: [{ binding: 0, resource: { buffer: f } }, { binding: 1, resource: this.sim.hmap.createView() }, { binding: 2, resource: s.createView() }, { binding: 3, resource: this.smp }, { binding: 4, resource: { buffer: stats } }] }); }
  private group1(u: GPUBuffer, s: GPUBuffer, v: GPUBuffer) { return this.device.createBindGroup({ layout: this.L[1], entries: [u, s, v].map((buffer, binding) => ({ binding, resource: { buffer } as GPUBufferBinding })).concat([{ binding: 3, resource: { buffer: this.bases, size: 16 } }]) }); }
  setTypeCounts(alive: number[]) {
    let o = 0; for (let t = 0; t < NT; t++) { this.typeOff[t] = o; for (let k = 0; k < NTEAMS; k++) o += alive[k * NT + t]; }
    const b = new Uint32Array(this.stride / 4 * (BK + 65)), cap = this.sim.cap; for (let t = 0; t < NT; t++) for (let l = 0; l < 5; l++) b[(t * 5 + l) * this.stride / 4] = l * cap + this.typeOff[t]; b[BK * this.stride / 4] = 5 * cap;
    for (let c = 0; c < 64; c++) { b[(BK + 1 + c) * this.stride / 4] = c % 8; b[(BK + 1 + c) * this.stride / 4 + 1] = c >> 3; } this.device.queue.writeBuffer(this.bases, 0, b);
  }
  setTerrain(t: Terrain) {
    this.terrain = t; this.chunkY = []; for (let c = 0; c < 64; c++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= 64; j += 2) for (let i = 0; i <= 64; i += 2) { const h = t.data[(Math.min(511, (c >> 3) * 64 + j) * 512 + Math.min(511, (c % 8) * 64 + i)) * 2]; lo = Math.min(lo, h); hi = Math.max(hi, h); } this.chunkY.push([lo - 1, hi + 1]); }
    const L: number[][] = [[], [], []]; let seed = 7; const R = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 | 0; return (seed >>> 0) / 4294967296; };
    const put = (k: number, x: number, z: number, s: number, sway: number) => L[k].push(x, t.height(x, z), z, s, R() * 6.28, .8 + R() * .5, sway, R());
    for (let i = 0; i < 9000 * t.map.theme.tree; i++) { const a = R() * 6.283, r = PLAY + 8 + Math.pow(R(), .8) * 102, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) > 508 || Math.abs(z) > 508 || noise(x / 34 + 5, z / 34) < .4 || t.height(x, z) < t.map.water + 1.2) continue; put(noise(x / 60, z / 60 + 30) > .45 || t.map.theme.grass === 0 ? 0 : 1, x, z, .8 + R() * .8, 1); }
    for (let i = 0; i < 1500; i++) { const x = (R() - .5) * 1000, z = (R() - .5) * 1000; const inside = Math.hypot(x, z) < PLAY; put(2, x, z, inside ? .12 + R() * R() * .4 : .5 + R() * 2.4, 0); if (inside && t.height(x, z) < t.map.water) L[2].length -= 8; }
    this.pcount = L.map(l => l.length / 8); const a = new Float32Array(L.flat()); this.pinst?.destroy(); this.pinst = this.device.createBuffer({ size: Math.max(32, a.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(this.pinst, 0, a);
  }
  resize() {
    const w = Math.max(2, Math.round(this.canvas.clientWidth * this.scale)), h = Math.max(2, Math.round(this.canvas.clientHeight * this.scale)); if (this.canvas.width === w && this.canvas.height === h && this.tex.length) return;
    this.canvas.width = w; this.canvas.height = h; this.tex.forEach(t => t.destroy()); this.tex = [this.fmt, DF].map(format => this.device.createTexture({ size: [w, h], sampleCount: 4, format, usage: GPUTextureUsage.RENDER_ATTACHMENT }));
  }
  private frameData(vp: M4, svp: M4, cam: number[], time: number, alpha: number, ov: Overlay, w: number, h: number, fov: number, sun: number[], sr: number, planes: number[][]) {
    const T = this.terrain.map.theme, f = new Float32Array(FR); let o = 0; const p = (...v: number[]) => { f.set(v, o); o += 4; };
    f.set(vp, 0); f.set(inv(vp), 16); f.set(svp, 32); o = 48; p(...cam, time); p(...sun, alpha); p(...T.sunCol, this.terrain.map.water); p(...T.skyTop, T.fog / (1 + Math.max(0, cam[1] - 40) / 170)); p(...T.skyLow, T.grass); p(...T.low, 0); p(...T.high, 0); p(...T.rock, 0); p(...T.water, 0); p(...T.leaf, 0);
    const b = ov.brush; p(b?.x ?? 0, b?.z ?? 0, Math.sin(b?.yaw ?? 0), Math.cos(b?.yaw ?? 0)); p(b?.hw ?? 0, b?.front ?? 0, b?.back ?? 0, b ? 1 : 0); p(...rgb(ov.color), 0); p(ov.mark?.x ?? 0, ov.mark?.z ?? 0, ov.mark?.r ?? 0, ov.mark ? 1 : 0); p(w, h, h / 2 / Math.tan(fov / 2), ov.possessed < 0 ? 4e9 : ov.possessed); p(0, 0, 0, sr);
    for (let i = 0; i < 6; i++) p(...(planes[i] ?? [0, 0, 0, 0])); for (const t of TEAMS) p(...rgb(t.color), 0); return f;
  }
  frame(cam: Camera, time: number, alpha: number, ov: Overlay) {
    this.resize(); const d = this.device, w = this.canvas.width, h = this.canvas.height, dir = cam.dir, vp = mul(persp(cam.fov, w / h, .25), lookDir(cam.pos, dir)), sl = Math.hypot(...this.terrain.map.theme.sun), sun = this.terrain.map.theme.sun.map(x => x / sl);
    const row = (r: number) => [vp[r], vp[4 + r], vp[8 + r], vp[12 + r]], R3 = row(3), planes = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([s, r]) => { const q = row(r).map((x, i) => R3[i] + s * x), l = Math.hypot(q[0], q[1], q[2]); return q.map(x => x / l); }); { const l = Math.hypot(R3[0], R3[1], R3[2]); planes.push(R3.map(x => x / l)); planes.push([0, 0, 0, 0]); }
    // shadow box follows what the camera is looking at, snapped to texels
    const hgt = Math.max(2, cam.pos[1] - this.terrain.height(cam.pos[0], cam.pos[2])), reach = Math.min(dir[1] < -.05 ? hgt / -dir[1] : 300, 40 + hgt * 2.2), sr = Math.round(Math.min(330, Math.max(42, reach * 1.05)) / 6) * 6, cx = cam.pos[0] + dir[0] * reach * .85, cz = cam.pos[2] + dir[2] * reach * .85; this.shadowRadius = sr;
    let c = [cx, this.terrain.height(cx, cz), cz]; const sv = lookDir([0, 0, 0], sun.map(x => -x)), tx = sr * 2 / 2048, L = [0, 1].map(r => sv[r] * c[0] + sv[4 + r] * c[1] + sv[8 + r] * c[2]), D = [0, 1].map(i => Math.round(L[i] / tx) * tx - L[i]); c = c.map((v, i) => v + sv[i * 4] * D[0] + sv[i * 4 + 1] * D[1]);
    const svp = mul(ortho(sr, 0, 900), lookDir(c.map((v, i) => v + sun[i] * 450), sun.map(x => -x)));
    d.queue.writeBuffer(this.fbuf, 0, this.frameData(vp, svp, cam.pos, time, alpha, ov, w, h, cam.fov, sun, sr, planes));
    const cb = new ArrayBuffer(416), cf = new Float32Array(cb), cu = new Uint32Array(cb); planes.forEach((q, i) => cf.set(q, i * 4)); cf.set([...cam.pos, this.lod], 24); cf.set([...c, sr], 28); cf.set([...sun, alpha], 32); cu[36] = this.sim.count; cu[37] = this.sim.cap; this.typeOff.forEach((o, i) => { cu[40 + i * 4] = o; cf[41 + i * 4] = this.bound[i][0]; cf[42 + i * 4] = this.bound[i][1]; }); d.queue.writeBuffer(this.cbuf, 0, cb);
    const a = new Uint32Array((BK + 1) * 4); for (let t = 0; t < NT; t++) for (let l = 0; l < 5; l++) { const q = this.bank.units[t][l === 4 ? (sr < 80 ? 1 : sr < 170 ? 2 : 3) : l]; a[(t * 5 + l) * 4] = q.count; a[(t * 5 + l) * 4 + 2] = q.first; } a[BK * 4] = this.sim.looks ? 12 : 6; d.queue.writeBuffer(this.args, 0, a);
    const e = d.createCommandEncoder(), cp = e.beginComputePass(); cp.setBindGroup(0, this.cg); cp.setPipeline(this.C.cull); cp.dispatchWorkgroups(Math.max(1, Math.ceil(this.sim.count / 64))); cp.setPipeline(this.C.cullProj); cp.dispatchWorkgroups(NPROJ / 64); cp.end();
    const units = (p: GPURenderPassEncoder, sh: boolean) => { p.setPipeline(this.P[sh ? 'unitS' : 'unit']); p.setVertexBuffer(0, this.vb); for (let t = 0; t < NT; t++) for (const l of sh ? [4] : [0, 1, 2, 3]) { p.setBindGroup(1, this.g1, [(t * 5 + l) * STRIDE]); p.drawIndirect(this.args, (t * 5 + l) * 16); } };
    const props = (p: GPURenderPassEncoder, n: string) => { p.setPipeline(this.P[n]); p.setVertexBuffer(0, this.vb); p.setVertexBuffer(1, this.pinst!); let first = 0; this.bank.props.forEach((q, i) => { if (this.pcount[i]) p.draw(q.count, this.pcount[i], q.first, first); first += this.pcount[i]; }); };
    const s = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.smap.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }); s.setBindGroup(0, this.g0s); s.setBindGroup(1, this.g1, [0]); s.setBindGroup(2, this.g2); units(s, true); props(s, 'propS'); s.end();
    const m = e.beginRenderPass({ colorAttachments: [{ view: this.tex[0].createView(), resolveTarget: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 1] }], depthStencilAttachment: { view: this.tex[1].createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
    m.setBindGroup(0, this.g0); m.setBindGroup(2, this.g2); units(m, false); props(m, 'prop');
    m.setPipeline(this.P.terrain); m.setIndexBuffer(this.ib, 'uint32'); for (let k = 0; k < 64; k++) { const x0 = (k % 8) * 128 - 512, z0 = (k >> 3) * 128 - 512, [y0, y1] = this.chunkY[k]; if (planes.slice(0, 5).some(q => q[0] * (q[0] > 0 ? x0 + 128 : x0) + q[1] * (q[1] > 0 ? y1 : y0) + q[2] * (q[2] > 0 ? z0 + 128 : z0) + q[3] < 0)) continue; m.setBindGroup(1, this.g1, [(BK + 1 + k) * STRIDE]); m.drawIndexed(64 * 64 * 6); }
    m.setBindGroup(1, this.g1, [BK * STRIDE]); if (this.terrain.map.theme.grass > 0 && hgt < 45) { m.setPipeline(this.P.grass); m.draw(9, 48400); }
    m.setPipeline(this.P.sky); m.draw(3); if (this.terrain.map.water > -40) { m.setPipeline(this.P.water); m.draw(4); }
    m.setPipeline(this.P.proj); m.drawIndirect(this.args, BK * 16); if (this.sim.looks) { m.setPipeline(this.P.shot); m.drawIndirect(this.args, BK * 16); } m.setPipeline(this.P.part); m.draw(6, NPART); m.end(); d.queue.submit([e.finish()]); return vp;
  }
  wide: number[] = [];
  /** Upload a workshop character: four detail levels, already scaled to battlefield size. */
  setCustom(slot: number, lods: Float32Array[], height: number, width: number) {
    let first = this.bank.data.length / VERT + slot * SLOT_VERTS; this.wide[slot] = width; const t = BUILTIN + slot;
    this.bank.units[t] = lods.map((v, i) => { const r = { first, count: v.length / VERT }; if (v.length) this.device.queue.writeBuffer(this.vb, first * VERT * 4, v as BufferSource); first += LOD_TRIS[i] * 3; return r; });
    this.bound[t] = [Math.max(1.9, Math.max(height, width) * .75), Math.max(1, height / 2.1)];
  }
  private st: { g2: GPUBindGroup; pb: GPUBuffer[]; cv: HTMLCanvasElement; ctx: GPUCanvasContext; b: GPUBuffer[]; f: GPUBuffer; stats: GPUBuffer; vb: GPUBuffer; g0: GPUBindGroup; g1: GPUBindGroup; n: number; tex: GPUTexture[]; w: number; h: number } | null = null;
  /** Workshop viewport: one figure in its own small scene. */
  studioMesh(cv: HTMLCanvasElement, verts: Float32Array) {
    const d = this.device, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    if (!this.st) { const ctx = cv.getContext('webgpu')!; ctx.configure({ device: d, format: this.fmt, alphaMode: 'premultiplied' }); const b = [64, 16, 16].map(size => d.createBuffer({ size, usage: S })), f = d.createBuffer({ size: FR * 4, usage: U }), stats = d.createBuffer({ size: NTEAMS * NT * STATS_LEN * 4, usage: U }), vb = d.createBuffer({ size: LOD_TRIS[0] * 3 * VERT * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); const pb = [32, 32].map(size => d.createBuffer({ size, usage: S })); this.st = { pb, g2: d.createBindGroup({ layout: this.L[2], entries: pb.map((buffer, binding) => ({ binding, resource: { buffer } })) }), cv, ctx, b, f, stats, vb, g0: this.group0(f, this.dummy, stats), g1: this.group1(b[0], b[1], b[2]), n: 0, tex: [], w: 0, h: 0 }; }
    this.st.n = verts.length / VERT; if (verts.length) d.queue.writeBuffer(this.st.vb, 0, verts as BufferSource);
  }
  studio(vp: M4, cam: number[], unit: { phase: number; speed: number; cd: number; deadT: number; dead: boolean; y: number }, time: number, team: number, s: UnitStats, shot: { pos: number[]; vel: number; age: number; hit: number[]; hitT: number; k: number } | null = null) {
    const q = this.st; if (!q) return; const d = this.device, k = Math.min(devicePixelRatio || 1, 2), w = Math.max(2, Math.round(q.cv.clientWidth * k)), h = Math.max(2, Math.round(q.cv.clientHeight * k));
    if (w !== q.w || h !== q.h) { q.cv.width = q.w = w; q.cv.height = q.h = h; q.tex.forEach(t => t.destroy()); q.tex = [this.fmt, DF].map(format => d.createTexture({ size: [w, h], sampleCount: 4, format, usage: GPUTextureUsage.RENDER_ATTACHMENT })); }
    const u = new ArrayBuffer(64), f = new Float32Array(u), i = new Uint32Array(u); f[1] = unit.y; f[3] = 1; f[6] = unit.speed; i[8] = team << 8 | +unit.dead << 16; f[10] = unit.cd; f[11] = unit.phase; f[12] = unit.deadT; d.queue.writeBuffer(q.b[0], 0, u); f[0] = 0; d.queue.writeBuffer(q.b[1], 0, u, 0, 16);
    const a = new Float32Array(NTEAMS * NT * STATS_LEN); for (let t = 0; t < NTEAMS; t++) STAT_KEYS.forEach((key, j) => a[t * NT * STATS_LEN + j] = s[key]); d.queue.writeBuffer(q.stats, 0, a); d.queue.writeBuffer(q.f, 0, this.studioLight(vp, cam, time, w, h));
    const e = d.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: q.tex[0].createView(), resolveTarget: q.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: q.tex[1].createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
    if (q.n) { p.setPipeline(this.P.unit); p.setBindGroup(0, q.g0); p.setBindGroup(1, q.g1, [(BK + 1) * STRIDE]); p.setBindGroup(2, this.g2); p.setVertexBuffer(0, q.vb); p.draw(q.n); }
    if (shot) { // the same shaders as the battlefield, fed one shot and one burst
      const kind = s.kind === 8 ? 7 : s.kind, own = s.look > 0, buf = new ArrayBuffer(64), F = new Float32Array(buf), I = new Uint32Array(buf), m = (s.look >>> 18) / 10, R = s.blast > .2 ? s.blast * .8 * Math.min(m, 1.3) : .5 * m * shot.k; F.set(shot.pos, 0); I[3] = shot.age >= 0 ? kind | team << 4 : 6; I[3] |= kind === 7 && shot.age >= 0 ? s.chain << 17 : 0; F.set([0, 0, shot.vel, (kind === 7 ? 4 : 9) - shot.age], 4); F.set([...shot.hit, shot.hitT], 8); I[15] = own ? ((s.look >>> 8) & 7 ? 9 | team * NT << 8 | Math.round(Math.min(R, 25) * 40) << 14 : 0) : kind === 7 ? 8 | s.fx << 8 : kind === 3 ? 4 | Math.round(s.blast * 10) << 8 : 0;
      d.queue.writeBuffer(q.pb[0], 0, buf, 0, 32); d.queue.writeBuffer(q.pb[1], 0, buf, 32, 32); p.setBindGroup(0, q.g0); p.setBindGroup(1, q.g1, [(BK + 1) * STRIDE]); p.setBindGroup(2, q.g2);
      if (shot.age >= 0) { p.setPipeline(own ? this.P.shot : this.P.proj); p.draw(own ? 12 : 6); } if (I[15] && shot.hitT > 0) { p.setPipeline(this.P.part); p.draw(6); }
    } p.end(); d.queue.submit([e.finish()]);
  }
  private studioLight(vp: M4, cam: number[], time: number, w: number, h: number, type = BUILTIN) { const l = Math.hypot(.5, .62, .6), data = this.frameData(vp, new Float32Array(16).fill(9), cam, time, 1, { brush: null, color: '#ffffff', mark: null, possessed: -1 }, w, h, .5, [.5 / l, .62 / l, .6 / l], 1, []); if (type >= BUILTIN) { data.set([.66, .64, .61], 56); data.set([.34, .35, .37, 0], 60); data.set([.5, .49, .48], 64); data.set([.27, .26, .25], 68); } else { data.set([1, .93, .82], 56); data.set([.42, .5, .6, 0], 60); data.set([.9, .82, .74], 64); data.set([.35, .33, .3], 68); } return data; }
  /** Portraits use the same meshes and shader as the battlefield. */
  portrait(cv: HTMLCanvasElement, type: number, team: number) {
    const d = this.device, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, ctx = cv.getContext('webgpu')!; ctx.configure({ device: d, format: this.fmt, alphaMode: 'premultiplied' }); const st = UNITS[type].stats, w = cv.width, h = cv.height;
    const u = new ArrayBuffer(64), f = new Float32Array(u), q = new Uint32Array(u); f[3] = 1; f[7] = 0; f[11] = type === 9 ? .25 : 0; q[8] = type | team << 8; const X = [64, 16, 16].map(size => d.createBuffer({ size, usage: S })); d.queue.writeBuffer(X[0], 0, u); d.queue.writeBuffer(X[1], 0, new Uint32Array(4)); 
    const H = type >= BUILTIN ? Math.max(st.height * 1.16, (this.wide[type - BUILTIN] ?? 0) * 1.05) : type === 4 ? 3.1 : type === 2 ? 2.3 : type === 7 ? 4.2 : type === 8 ? 9.4 : type === 9 ? 2.6 : type === 6 ? 1.5 : 2.15, fov = .5, yaw = .62, dist = H * (type === 7 ? 3 : 2.35), cam = [Math.sin(yaw) * dist, H * .75, Math.cos(yaw) * dist], at = [0, type === 9 ? .8 : H * .47, 0], dir = at.map((v, i) => v - cam[i]), vp = mul(persp(fov, w / h, .1), lookDir(cam, dir));
    const fb = d.createBuffer({ size: FR * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); const data = this.studioLight(vp, cam, 0, w, h, type); d.queue.writeBuffer(fb, 0, data);
    const T = [this.fmt, DF].map(format => d.createTexture({ size: [w, h], sampleCount: 4, format, usage: GPUTextureUsage.RENDER_ATTACHMENT })), e = d.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: T[0].createView(), resolveTarget: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: T[1].createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
    p.setPipeline(this.P.unit); p.setBindGroup(0, this.group0(fb, this.dummy)); p.setBindGroup(1, this.group1(X[0], X[1], X[2]), [(BK + 1) * STRIDE]); p.setBindGroup(2, this.g2); p.setVertexBuffer(0, this.vb); const b = this.bank.units[type][0]; p.draw(b.count, 1, b.first); p.end(); d.queue.submit([e.finish()]); void st; [...X, fb, ...T].forEach(x => x.destroy());
  }
}
