import { Sim } from './sim'; import { Terrain, MAPS } from './terrain'; import { BUILTIN, defaultStats, NT, UNITS } from './units'; import { build, Squad } from './army';
import { SCENARIOS } from './scenarios'; import { buildLod, blank, part, statsOf } from './forge/model'; import { aiPrompt, readReply } from './forge/prompt'; import { skyMachine, stormCaller } from './forge/kits';
[stormCaller(), skyMachine()].forEach((c, i) => { UNITS[BUILTIN + i].stats = statsOf(c); UNITS[BUILTIN + i].empty = false; });
const w = window as any; w.scen = (i: number, t: number) => w.battle(MAPS.findIndex(m => m.id === SCENARIOS[i].map), SCENARIOS[i].squads, t);
w.boot = async (cap: number) => {
  const ad = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))!;
  const d = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  w.errs = []; d.onuncapturederror = e => w.errs.push(e.error.message);
  const s = new Sim(d, cap); await s.init(); s.setStats(defaultStats()); w.sim = s; return ad.info.vendor + ' ' + ad.info.architecture;
};
w.battle = async (map: number, squads: Partial<Squad>[], maxT: number, orders: Sim['orders'] = []) => {
  const s: Sim = w.sim, t = new Terrain(MAPS[map]); s.setTerrain(t);
  const b = build(squads.map(q => ({ form: 0, width: 0, ...q }) as Squad), t, defaultStats(), s.cap); s.orders.forEach((o, i) => Object.assign(o, { kind: 0, x: 0, z: 0 }, orders[i])); s.reset(b.buf, b.count, b.alive);
  const log: string[] = [], t0 = performance.now(); let ticks = 0;
  const teams = () => { const a = s.counts!.alive; return [0, 1, 2, 3].map(k => a.slice(k * NT, k * NT + NT).reduce((x, y) => x + y, 0)); };
  while (s.time < maxT) {
    for (let i = 0; i < 30; i++) { s.step(null); ticks++; } await s.device.queue.onSubmittedWorkDone(); s.poll(-1); await s.device.queue.onSubmittedWorkDone(); await new Promise(r => setTimeout(r, 1));
    if (Math.round(s.time) % 10 === 0) log.push(`${s.time.toFixed(0)}s ${teams()}`);
    if (teams().filter(x => x > 0).length < 2) break;
  }
  const ms = (performance.now() - t0) / ticks, r = await s.readUnits(), f = new Float32Array(r), u = new Uint32Array(r); let nan = 0, alive = 0, inBlock = 0; const mid = [0, 1].map(k => { let x = 0, z = 0, n = 0; for (let i = 0; i < s.count; i++) { const o = i * 16; if ((u[o + 8] & 0xffff00) === k << 8) { x += f[o]; z += f[o + 2]; n++; } } return [Math.round(x / n), Math.round(z / n)]; });
  for (let i = 0; i < s.count; i++) { const o = i * 16; if (!isFinite(f[o] + f[o + 1] + f[o + 2])) nan++; if (!((u[o + 8] >> 16) & 255)) { alive++; if (t.sample(f[o], f[o + 2], 1) > .9) inBlock++; } }
  return { mid, n: s.count, end: s.time.toFixed(0), teams: teams(), alive, nan, inBlock, msPerTick: ms.toFixed(2), log: log.join(' | '), errs: w.errs.slice(0, 3) };
};
// One custom character per fighting style, on foot and flying, against 1,000 Scythehands.
w.styles = async (list: [number, number][]) => { const out: string[] = []; for (const [kind, fly] of list) { const c = stormCaller(); c.power = { ...c.power, kind, fly, blast: 2.5, period: 1.6, chain: 3 }; UNITS[BUILTIN].stats = statsOf(c); w.sim.setStats(defaultStats()); const r = await w.battle(0, [{ team: 0, type: BUILTIN, count: 600, x: 0, z: -45, yaw: 0 }, { team: 1, type: 0, count: 1000, x: 0, z: 45, yaw: Math.PI }], 150); out.push(`kind ${kind} fly ${fly}: ${r.end}s ${r.teams} nan ${r.nan} ${r.errs}`); } return out.join('\n'); };
Object.assign(w, { aiPrompt, readReply, buildLod, blank, part });
