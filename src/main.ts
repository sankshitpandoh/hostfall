import { Sim, DT, Input } from './sim';
import { Renderer, Overlay } from './renderer';
import { Camera } from './camera';
import { Audio } from './audio';
import { MAPS, Terrain, PLAY } from './terrain';
import { BUILTIN, NT, NTEAMS, SLOTS, TEAMS, UNITS, UnitStats, defaultStats } from './units';
import { Forge } from './forge/studio';
import { buildAll, Char, statsOf, STYLES } from './forge/model';
import { skyMachine, stormCaller } from './forge/kits';
import { loadSlots, saveSlot } from './forge/store';
import { build, defaultWidth, extent, FORMATIONS, Squad } from './army';
import { SCENARIOS } from './scenarios';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, fmt = (n: number) => n.toLocaleString('en-US');
const fail = (m: string) => { $('fail').hidden = false; $('fail').textContent = m; };
type Mode = 'title' | 'setup' | 'battle' | 'forge';

async function start() {
  if (!navigator.gpu) return fail('Hostfall runs its battles on the graphics card through WebGPU, and this browser does not offer it.\n\nTry a current version of Chrome, Edge or Safari on a computer with a recent graphics chip.');
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) return fail('No usable graphics adapter was found. Check that hardware acceleration is switched on in your browser settings.');
  const dev = await ad.requestDevice(); dev.lost.then(i => { if (i.reason !== 'destroyed') fail('The graphics device stopped responding. Reload the page to carry on; your last setup is saved.'); });
  const errors: string[] = []; dev.onuncapturederror = e => { errors.push(e.error.message); console.error(e.error.message); };
  const coarse = matchMedia('(pointer:coarse)').matches, CAP = coarse ? 60000 : 300000, sim = new Sim(dev, CAP); await sim.init(); const cv = $<HTMLCanvasElement>('view'), ren = new Renderer(dev, cv, sim); await ren.init();
  const cam = new Camera(), audio = new Audio(), keys = new Set<string>();

  let mode: Mode = 'title', terrain!: Terrain, mapId = '', squads: Squad[] = [], stats = defaultStats(), hist: string[] = [], team = 0, type = 0, count = 1000, form = 0, sel = -1, tuning = false;
  let speed = 1, paused = false, acc = 0, poss = -1, possDead = 0, aimTool: '' | 'take' | 'meteor' | number = '', ended = false, first: number[] = [], lastDeaths = 0, quiet = 0, brush: Overlay['brush'] = null, mark: Overlay['mark'] = null, overlayTeam = 0, fps = 60, low = 0;

  const setMap = (id: string) => { if (id === mapId) return; mapId = id; terrain = new Terrain(MAPS.find(m => m.id === id) ?? MAPS[0]); sim.setTerrain(terrain); ren.setTerrain(terrain); };
  // ---- workshop characters live in the last unit slots ----
  const kept = await loadSlots(SLOTS), chars: (Char | null)[] = kept.slots ?? [stormCaller(), skyMachine(), null, null, null, null]; const keep = async (i: number, c: Char | null) => { if (!await saveSlot(i, c)) forge.warn('This browser is not letting the workshop save. Use Share to keep a copy of your character.'); else forge.warn(''); }; if (!kept.slots && !kept.failed) void saveSlot(0, chars[0]).then(ok => ok && saveSlot(1, chars[1]));
  function install(i: number, c: Char | null) {
    const t = BUILTIN + i, u = UNITS[t]; chars[i] = c; u.empty = !c || (!c.parts.length && !c.mesh); if (u.empty || !c) { u.name = 'Empty'; squads = squads.filter(s => s.type !== t); if (type === t) type = 0; return; }
    const b = buildAll(c), s = statsOf(c); ren.setCustom(i, b.lods, c.height, b.width); Object.assign(u, { name: c.name, blurb: STYLES.find(k => k.kind === c.power.kind)!.name + (c.power.fly ? ', flies' : ''), big: s.radius >= 1.2, spacing: Math.max(.9, s.radius * 2.7), max: s.radius >= 1.2 ? 1500 : b.tris > 3000 ? 20000 : 50000, stats: s }); for (const x of stats) x[t] = { ...s };
  }
  const freshStats = () => defaultStats(), usable = (list: Squad[]) => list.filter(s => UNITS[s.type] && !UNITS[s.type].empty), statsFrom = (s: UnitStats[][] | undefined) => { const d = freshStats(); if (s?.length === NTEAMS) s.forEach((x, k) => x.forEach((y, j) => { if (j < BUILTIN && y) d[k][j] = { ...d[k][j], ...y, fly: d[k][j].fly, fx: d[k][j].fx, kind: d[k][j].kind }; })); return d; };
  const load = () => { sim.setStats(stats); const b = build(squads, terrain, stats, CAP); sim.reset(b.buf, b.count, b.alive); ren.setTypeCounts(b.alive); first = b.alive; audio.reset(); };
  const store = () => { try { localStorage.setItem('hostfall-setup', JSON.stringify({ mapId, squads, stats })); } catch { /* storage may be blocked */ } };
  const saved = (): { mapId: string; squads: Squad[]; stats: UnitStats[][] } | null => { try { const s = JSON.parse(localStorage.getItem('hostfall-setup') || 'null'); return s?.squads?.length ? s : null; } catch { return null; } };
  const push = () => { hist.push(JSON.stringify({ mapId, squads, stats })); if (hist.length > 60) hist.shift(); };
  /** Smaller devices have a lower cap: shrink every squad alike so the sides stay even. */
  const fit = (list: Squad[]) => { list = usable(list); const n = list.reduce((a, s) => a + s.count, 0), k = Math.min(1, CAP / n); return list.map(s => ({ ...s, count: Math.max(1, Math.floor(s.count * k)) })); };
  const total = () => squads.reduce((a, s) => a + s.count, 0);
  const seg = (host: string, names: string[], on: number, f: (i: number) => void) => { const h = $(host); h.replaceChildren(...names.map((n, i) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', String(i === on)); b.onclick = () => f(i); return b; })); return h; };

  // ---- screens ----
  function show(m: Mode) {
    mode = m; $('title').hidden = m !== 'title'; $('setup').hidden = m !== 'setup'; $('battle').hidden = m !== 'battle'; if (m !== 'forge') forge.hide(); $('end').hidden = true; document.body.className = m + (tuning && m === 'setup' ? ' tuning' : '');
    aimTool = ''; brush = null; mark = null; release(); ended = false; acc = 0; paused = false; quiet = 0; lastDeaths = 0; sim.orders.forEach(o => o.kind = 0); if (m === 'title') $('resume').hidden = !saved();
  }
  function overview() { let r = 90; for (const s of squads) r = Math.max(r, Math.hypot(s.x, s.z) + 30); cam.yaw = 0; cam.pitch = -.74; cam.pos = [0, 0, -r * 1.3]; cam.pos[1] = terrain.height(0, 0) + r * .98; cam.clamp(terrain); }
  function title() { const s = SCENARIOS[0]; setMap(s.map); squads = fit(s.squads); stats = freshStats(); drawScen(); show('title'); load(); speed = 1; }
  function setup() { show('setup'); load(); refresh(); }
  function fight() { if (new Set(squads.map(s => s.team)).size < 2) { hint('Place at least two different armies first.'); return; } store(); show('battle'); load(); speed = 1; drawBattle(); audio.start(); audio.horn(); }

  // ---- setup panel ----
  let hintT = 0; const hint = (t: string) => { $('hint').textContent = t; clearTimeout(hintT); hintT = window.setTimeout(() => $('hint').textContent = 'Drag on the ground to set a front line. Right-drag looks, WASD moves.', 4000); };
  const toSlider = (n: number) => Math.round(Math.log(n) / Math.log(UNITS[type].max) * 1000), fromSlider = (v: number) => { const n = Math.pow(UNITS[type].max, v / 1000), m = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 1)); return Math.max(1, Math.round(n / m) * m); };
  function portraits() { document.querySelectorAll<HTMLCanvasElement>('#cards canvas').forEach(c => ren.portrait(c, +c.dataset.t!, team)); }
  function cards() {
    $('newchar').onclick = () => { const f = chars.findIndex(c => !c); openForge(f < 0 ? 0 : f); };
    $('cards').replaceChildren(...UNITS.map((u, i) => ({ u, i })).filter(x => !x.u.empty).map(({ u, i }) => { const b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('small'); c.dataset.t = b.dataset.t = String(i); c.width = 224; c.height = 184; s.textContent = u.blurb; b.append(c, u.name, s); b.onclick = () => { type = i; if (sel >= 0) { sel = -1; } count = Math.min(count, u.max); if (u.big && count > 40) count = 8; else if (!u.big && count < 40) count = 1000; refresh(); }; return b; })); portraits();
  }
  function refresh() {
    seg('maps', MAPS.map(m => m.name), MAPS.findIndex(m => m.id === mapId), i => { push(); setMap(MAPS[i].id); load(); refresh(); store(); }); [...$('maps').children].forEach((b, i) => (b as HTMLElement).title = MAPS[i].note);
    seg('teams', TEAMS.map((_, t) => { const n = squads.reduce((a, s) => a + (s.team === t ? s.count : 0), 0); return n > 999 ? (n / 1000).toFixed(n > 9999 ? 0 : 1) + 'k' : String(n); }), team, i => { team = i; if (sel >= 0) { push(); squads[sel].team = i; changed(); } portraits(); refresh(); });
    [...$('teams').children].forEach((b, i) => { (b as HTMLElement).style.setProperty('--c', TEAMS[i].color); b.setAttribute('aria-label', `${TEAMS[i].name} army`); (b as HTMLElement).title = TEAMS[i].name; });
    const list = squads.map((s, i) => ({ s, i })).filter(x => x.s.team === team), box = $('squads');
    if (!list.length) { const p = document.createElement('p'); p.textContent = `No ${TEAMS[team].name} units yet. Pick one below and drag on the ground.`; box.replaceChildren(p); }
    else box.replaceChildren(...list.map(({ s, i }) => { const d = document.createElement('div'), a = document.createElement('button'), x = document.createElement('button'); d.className = 'sq'; d.style.setProperty('--c', TEAMS[s.team].color); a.textContent = `${fmt(s.count)} ${UNITS[s.type].name}`; a.setAttribute('aria-pressed', String(i === sel)); a.onclick = () => pick(sel === i ? -1 : i); x.textContent = '×'; x.setAttribute('aria-label', `Remove ${a.textContent}`); x.onclick = () => remove(i); d.append(a, x); return d; }));
    [...$('cards').children].forEach(b => { const d = (b as HTMLElement).dataset.t; if (d) b.setAttribute('aria-pressed', String(+d === type)); }); $('editc').hidden = type < BUILTIN; seg('forms', [...FORMATIONS], form, i => { form = i; edit(s => { s.form = i; s.width = 0; }); refresh(); });
    $<HTMLInputElement>('cnt').value = String(toSlider(count)); $<HTMLInputElement>('num').value = String(count); $('total').textContent = `${fmt(total())} units`; $<HTMLButtonElement>('undo').disabled = !hist.length; $('tuneb').setAttribute('aria-pressed', String(tuning)); tunePanel(); footprint();
  }
  function footprint() { if (sel < 0 || !squads[sel]) { brush = null; return; } const s = squads[sel]; overlayTeam = s.team; brush = { x: s.x, z: s.z, yaw: s.yaw, ...extent(s) }; }
  function pick(i: number) { sel = i; if (i >= 0) { const s = squads[i]; team = s.team; type = s.type; count = s.count; form = s.form; hint('Drag it to move. R turns it, Delete removes it.'); } portraits(); refresh(); }
  function changed() { load(); store(); }
  function remove(i: number) { push(); squads.splice(i, 1); sel = -1; changed(); refresh(); }
  function edit(f: (s: Squad) => void) { if (sel < 0) return; push(); f(squads[sel]); changed(); }
  function setCount(n: number) { const room = CAP - total() + (sel >= 0 ? squads[sel].count : 0); count = Math.max(1, Math.min(UNITS[type].max, room || 1, Math.round(n) || 1)); }
  function undo() { const h = hist.pop(); if (!h) return; const s = JSON.parse(h); setMap(s.mapId); squads = s.squads; stats = s.stats; sel = -1; changed(); refresh(); }
  const TUNE: [keyof UnitStats, string, number, number, number][] = [['hp', 'Health', 1, 20, 1], ['damage', 'Damage', 1, 8, 1], ['speed', 'Speed', .1, 3, .2], ['period', 'Seconds per attack', .1, 3, .25], ['armor', 'Armour', 1, 0, 0], ['range', 'Range', 1, 2.2, .2], ['blast', 'Blast radius', .1, 2.2, .3], ['knock', 'Knockback', .5, 6, 0]];
  function tunePanel() {
    $('tune').hidden = !tuning; document.body.classList.toggle('tuning', tuning && mode === 'setup'); if (!tuning) return; const u = UNITS[type], st = stats[team][type], host = $('tune'), h = document.createElement('h2'); h.textContent = `${TEAMS[team].name} ${u.name}`;
    const rows = TUNE.filter(([k]) => u.stats[k] > 0 || k === 'armor').map(([k, label, step, hi, lo]) => { const l = document.createElement('label'), o = document.createElement('span'), r = document.createElement('input'); r.type = 'range'; r.id = 'tune-' + k; r.min = String(k === 'armor' ? 0 : Math.max(step, u.stats[k] * lo * (lo === 1 ? .2 : 1))); r.max = String(k === 'armor' ? 60 : u.stats[k] * hi); r.step = String(step); r.value = String(st[k]); o.textContent = String(+st[k].toFixed(1)); l.append(label, o, r); let began = false; r.oninput = () => { if (!began) { push(); began = true; } st[k] = +r.value; o.textContent = String(+st[k].toFixed(1)); }; r.onchange = () => { began = false; changed(); }; return l; });
    const row = document.createElement('div'); row.className = 'row'; const reset = document.createElement('button'); reset.textContent = 'Reset unit'; reset.onclick = () => { push(); stats[team][type] = { ...u.stats }; changed(); refresh(); }; const all = document.createElement('button'); all.textContent = 'Copy to all armies'; all.onclick = () => { push(); stats.forEach(t => t[type] = { ...st }); changed(); hint(`Every army now uses these ${u.name} stats.`); }; row.append(reset, all); host.replaceChildren(h, ...rows, row);
  }
  const forge = new Forge(ren, chars, { change: (i, c) => { install(i, c); void keep(i, c); hist = []; sim.setStats(stats); }, done: i => { if (!UNITS[BUILTIN + i].empty) { type = BUILTIN + i; if (UNITS[type].big) count = 8; else if (count < 40) count = 1000; } sel = -1; setup(); cards(); refresh(); overview(); hint(`Drag on the ground to place your ${UNITS[type].name}.`); } });
  function openForge(i: number) { show('forge'); forge.show(i); }
  $('shop').onclick = () => { squads = []; openForge(Math.max(0, chars.findIndex(Boolean))); }; $('editc').onclick = () => openForge(type - BUILTIN);
  setMap(MAPS[0].id); chars.forEach((c, i) => install(i, c)); sim.setStats(stats); cards();
  $('cnt').oninput = () => { setCount(fromSlider(+$<HTMLInputElement>('cnt').value)); $<HTMLInputElement>('num').value = String(count); }; $('cnt').onchange = () => { edit(s => { s.count = count; s.width = 0; }); refresh(); };
  $('num').onchange = () => { setCount(+$<HTMLInputElement>('num').value); edit(s => { s.count = count; s.width = 0; }); refresh(); };
  $('undo').onclick = undo; $('clear').onclick = () => { if (!squads.length) return; push(); squads = []; sel = -1; changed(); refresh(); hint('Cleared. Undo brings it back.'); }; $('home').onclick = title; $('fight').onclick = fight; $('tuneb').onclick = () => { tuning = !tuning; refresh(); };
  $('build').onclick = () => { squads = []; hist = []; sel = -1; setup(); overview(); hint('Pick a unit, then drag on the ground to place it.'); };
  $('resume').onclick = () => { const s = saved(); if (!s) return; setMap(s.mapId); squads = fit(s.squads); stats = statsFrom(s.stats); sel = -1; setup(); overview(); };
  function drawScen() { $('scen').replaceChildren(...SCENARIOS.filter(s => !s.custom || s.squads.every(q => !UNITS[q.type].empty)).map(s => { const b = document.createElement('button'), i = document.createElement('span'); i.textContent = fmt(fit(s.squads).reduce((a, q) => a + q.count, 0)); b.append(s.custom ? `${UNITS[s.squads[0].type].name} vs ${UNITS[s.squads[1].type].name}` : s.name, i); b.onclick = () => { setMap(s.map); squads = fit(s.squads); stats = freshStats(); hist = []; sel = -1; setup(); overview(); }; return b; })); }

  // ---- battle panel ----
  const SPEEDS = [0, .25, .5, 1, 2, 4];
  const note = (t: string) => { $('note').textContent = t; };
  function drawBattle() {
    seg('speeds', ['Pause', '¼×', '½×', '1×', '2×', '4×'], paused ? 0 : SPEEDS.indexOf(speed), i => { if (i === 0) paused = !paused; else { paused = false; speed = SPEEDS[i]; } drawBattle(); });
    const act = [...new Set(squads.map(s => s.team))].sort(); $('orders').replaceChildren(...act.map(t => { const d = document.createElement('div'); d.className = 'ord'; d.style.setProperty('--c', TEAMS[t].color); d.setAttribute('role', 'group'); d.setAttribute('aria-label', `${TEAMS[t].name} orders`); ['Charge', 'Hold', 'Move to'].forEach((n, k) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', String(sim.orders[t].kind === k)); b.onclick = () => { if (k === 2) { aimTool = t; overlayTeam = t; note(`Click where the ${TEAMS[t].name} army should go.`); } else { sim.orders[t].kind = k as 0 | 1; quiet = 0; } drawBattle(); }; d.append(b); }); return d; }));
    $('take').textContent = poss >= 0 ? 'Release' : 'Take control'; $('take').setAttribute('aria-pressed', String(aimTool === 'take')); $('drop').setAttribute('aria-pressed', String(aimTool === 'meteor'));
  }
  function release() { if (poss >= 0) { poss = -1; $('cross').hidden = true; if (document.pointerLockElement) document.exitPointerLock(); note(''); } mouseFire = false; }
  async function possess(u: number, v: number) {
    const d = cam.ray(u, v, cv.clientWidth / cv.clientHeight), o = cam.pos.slice(), r = await sim.readUnits(), f = new Float32Array(r), q = new Uint32Array(r); let best = -1, bs = 1e9;
    for (let i = 0; i < sim.count; i++) { const k = i * 16; if ((q[k + 8] >> 16) & 255) continue; const x = f[k] - o[0], y = f[k + 1] + 1 - o[1], z = f[k + 2] - o[2], t = x * d[0] + y * d[1] + z * d[2]; if (t < 0) continue; const s = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)) + t * .01; if (s < bs) { bs = s; best = i; } }
    if (best < 0 || mode !== 'battle') { note('No living soldier there.'); return; } poss = best; possDead = 0; sim.unitView = null; cam.yaw = f[best * 16 + 7]; cam.pitch = -.12; const ty = q[best * 16 + 8] & 255, big = UNITS[ty].big; possType = ty; void big; $('cross').hidden = false; aimTool = ''; drawBattle();
    note(`You are a ${UNITS[ty].name}. WASD moves, hold click to attack${UNITS[ty].stats.fly ? '' : ', space jumps'}, P lets go.`); try { await cv.requestPointerLock(); } catch { /* drag to look instead */ }
  }
  let possType = 0, mouseFire = false;
  $('take').onclick = () => { if (poss >= 0) release(); else { aimTool = aimTool === 'take' ? '' : 'take'; note(aimTool ? 'Click a soldier to take control.' : ''); } drawBattle(); };
  $('drop').onclick = () => { aimTool = aimTool === 'meteor' ? '' : 'meteor'; note(aimTool ? 'Click the ground to call one down. Everyone near it suffers.' : ''); drawBattle(); };
  $('again').onclick = () => { show('battle'); load(); drawBattle(); audio.horn(); }; $('edit').onclick = () => setup();
  $('mute').onclick = () => { audio.start(); audio.mute(!audio.muted); $('mute').textContent = audio.muted ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(audio.muted)); }; const bare = () => { const b = document.body.classList.toggle('bare'); $('hide').textContent = b ? 'Show panels' : 'Hide panels'; }; $('hide').onclick = bare;
  function finish(winner: number, stalled = false) {
    ended = true; const a = sim.counts!.alive, e = $('end'), h = document.createElement('h2'), p = document.createElement('p'), sum = (x: number[], t: number) => x.slice(t * NT, t * NT + NT).reduce((m, n) => m + n, 0); release();
    if (winner >= 0) { e.style.setProperty('--c', TEAMS[winner].color); h.textContent = stalled ? `${TEAMS[winner].name} holds the field` : `${TEAMS[winner].name} wins`; const best = a.slice(winner * NT, winner * NT + NT).map((n, i) => [n, i]).sort((x, y) => y[0] - x[0])[0]; p.append(`${fmt(sum(a, winner))} of ${fmt(sum(first, winner))} still standing after ${mmss(sim.time)}.`, document.createElement('br'), `${fmt(sim.counts!.deaths)} fell. Most survivors: ${fmt(best[0])} ${UNITS[best[1]].name}.`); }
    else { e.style.setProperty('--c', '#cbb5bf'); h.textContent = 'Nobody left'; p.textContent = `All ${fmt(sim.counts!.deaths)} fell in ${mmss(sim.time)}.`; }
    const r = document.createElement('div'); r.className = 'row'; for (const [n, f] of [['Fight again', () => $('again').click()], ['Edit armies', setup], ['Look around', () => { e.hidden = true; }]] as [string, () => void][]) { const b = document.createElement('button'); b.textContent = n; b.onclick = f; r.append(b); } e.replaceChildren(h, p, r); e.hidden = false; note(''); audio.horn();
  }
  const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  // ---- pointer + keys ----
  type Drag = { kind: 'look' | 'pan' | 'place' | 'move'; x: number; y: number; moved: number; at: number[] | null; from?: Squad; snap?: string; draft?: Squad }; let drag: Drag | null = null; const touch = new Map<number, [number, number]>(); let pinch = 0;
  const uv = (e: MouseEvent) => [e.clientX / cv.clientWidth, e.clientY / cv.clientHeight], ground = (e: MouseEvent) => terrain.raycast(cam.pos, cam.ray(uv(e)[0], uv(e)[1], cv.clientWidth / cv.clientHeight));
  const hit = (x: number, z: number) => { for (let i = squads.length - 1; i >= 0; i--) { const s = squads[i], e = extent(s), dx = x - s.x, dz = z - s.z, f = [Math.sin(s.yaw), Math.cos(s.yaw)], a = dx * f[1] - dz * f[0], b = dx * f[0] + dz * f[1]; if (Math.abs(a) < e.hw + 1 && b < e.front + 1 && b > -e.back - 1) return i; } return -1; };
  const facing = (x: number, z: number) => { let bx = 0, bz = 0, bd = 1e9; for (const s of squads) if (s.team !== team) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; bx = s.x; bz = s.z; } } return bd < 1e8 ? Math.atan2(bx - x, bz - z) : Math.abs(z) > 5 ? (z < 0 ? 0 : Math.PI) : Math.atan2(-x, -z); };
  cv.oncontextmenu = e => e.preventDefault();
  cv.onpointerdown = e => {
    (document.activeElement as HTMLElement)?.blur?.(); touch.set(e.pointerId, [e.clientX, e.clientY]); if (touch.size === 2) { drag = null; brush = null; const [a, b] = [...touch.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); return; } audio.start();
    if (poss >= 0) { if (e.button === 0) mouseFire = true; if (!document.pointerLockElement) drag = { kind: 'look', x: e.clientX, y: e.clientY, moved: 0, at: null }; return; } try { cv.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const base = { x: e.clientX, y: e.clientY, moved: 0 }; if (e.button === 1) { drag = { kind: 'pan', ...base, at: null }; return; } if (e.button === 2 || mode !== 'setup') { drag = { kind: 'look', ...base, at: null }; return; }
    const g = ground(e); if (!g) return; const h = hit(g[0], g[2]); if (h >= 0) { if (sel !== h) pick(h); drag = { kind: 'move', ...base, at: g, from: { ...squads[h] }, snap: JSON.stringify({ mapId, squads, stats }) }; return; }
    if (Math.hypot(g[0], g[2]) > PLAY) { hint('That is outside the battlefield.'); return; } if (sel >= 0) { sel = -1; } setCount(count); drag = { kind: 'place', ...base, at: g }; preview(g, g);
  };
  function preview(a: number[], b: number[]) { const w = Math.hypot(b[0] - a[0], b[2] - a[2]), drawn = w > 4; let yaw = facing(a[0], a[2]), x = a[0], z = a[2]; if (drawn) { x = (a[0] + b[0]) / 2; z = (a[2] + b[2]) / 2; const n = Math.atan2(-(b[2] - a[2]), b[0] - a[0]), want = facing(x, z); yaw = Math.cos(n - want) > 0 ? n : n + Math.PI; } const s: Squad = { team, type, count, form, x, z, yaw, width: 0 }; s.width = drawn ? Math.max(w, UNITS[type].spacing) : defaultWidth(s); if (drag) drag.draft = s; overlayTeam = team; brush = { x, z, yaw, ...extent(s) }; }
  cv.onpointermove = e => {
    if (touch.has(e.pointerId)) { const p = touch.get(e.pointerId)!; if (touch.size === 2) { const o = [...touch.entries()].find(([k]) => k !== e.pointerId)![1], d = Math.hypot(e.clientX - o[0], e.clientY - o[1]); cam.dolly((d - pinch) * .006, cam.dir, terrain); cam.look((e.clientX - p[0]) * .5, (e.clientY - p[1]) * .5); pinch = d; touch.set(e.pointerId, [e.clientX, e.clientY]); return; } touch.set(e.pointerId, [e.clientX, e.clientY]); }
    if (document.pointerLockElement === cv) { cam.look(e.movementX, e.movementY, .0022); return; } if (typeof aimTool === 'number' || aimTool === 'meteor') { const g = ground(e); mark = g ? { x: g[0], z: g[2], r: aimTool === 'meteor' ? 15 : 8 } : null; } if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.kind === 'look') cam.look(dx, dy); if (drag.kind === 'pan') { const h = Math.max(4, cam.pos[1] - terrain.height(cam.pos[0], cam.pos[2])) * .0022, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); cam.pos[0] += (c * dx + s * dy) * h; cam.pos[2] += (-s * dx + c * dy) * h; cam.clamp(terrain); }
    if (drag.kind === 'place' || drag.kind === 'move') { const g = ground(e); if (!g || !drag.at) return; if (drag.kind === 'place') preview(drag.at, g); else if (drag.moved > 5 && squads[sel]) { let x = drag.from!.x + g[0] - drag.at[0], z = drag.from!.z + g[2] - drag.at[2]; const r = Math.hypot(x, z); if (r > PLAY - 5) { x *= (PLAY - 5) / r; z *= (PLAY - 5) / r; } squads[sel].x = x; squads[sel].z = z; footprint(); } }
  };
  const up = (e: PointerEvent) => {
    touch.delete(e.pointerId); mouseFire = false; const d = drag; drag = null; if (!d) return;
    if (d.kind === 'place' && d.draft && e.type === 'pointerup') { if (total() >= CAP) { hint(`The field is full at ${fmt(CAP)} units.`); brush = null; return; } push(); squads.push(d.draft); brush = null; changed(); refresh(); } if (d.kind === 'move' && d.moved > 5) { hist.push(d.snap!); changed(); refresh(); }
    if (d.kind === 'look' && d.moved < 6 && e.button === 0 && mode === 'battle' && poss < 0) { const g = ground(e), [u, v] = uv(e); if (aimTool === 'take') possess(u, v); else if (aimTool === 'meteor' && g) sim.injectAt = [g[0], g[1], g[2]]; else if (typeof aimTool === 'number' && g) { sim.orders[aimTool] = { kind: 2, x: g[0], z: g[2] }; aimTool = ''; mark = null; quiet = 0; note(''); drawBattle(); } }
  }; cv.onpointerup = up; cv.onpointercancel = up;
  cv.addEventListener('wheel', e => { e.preventDefault(); const [u, v] = uv(e); cam.dolly(-Math.sign(e.deltaY) * Math.min(.25, Math.abs(e.deltaY) * .0016), cam.ray(u, v, cv.clientWidth / cv.clientHeight), terrain); }, { passive: false });
  addEventListener('keydown', e => {
    if (mode === 'forge' || (e.target as HTMLElement).tagName === 'INPUT') return; if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && mode === 'setup') { e.preventDefault(); undo(); return; } if (e.metaKey || e.ctrlKey || e.altKey) return; keys.add(e.code); if (e.code === 'KeyH') bare();
    if (e.code.startsWith('Arrow') || e.code === 'Space') { if ((e.target as HTMLElement).tagName !== 'BUTTON' || mode === 'battle') e.preventDefault(); }
    if (mode === 'setup' && sel >= 0) { if (e.code === 'Delete' || e.code === 'Backspace') remove(sel); if (e.code === 'KeyR') { edit(s => { s.yaw += (e.shiftKey ? -1 : 1) * Math.PI / 12; }); footprint(); } if (e.code === 'Escape') pick(-1); }
    if (mode === 'battle') { if (e.code === 'Space' && poss < 0 && !e.repeat) { paused = !paused; drawBattle(); } if (e.code === 'KeyP') $('take').click(); if (e.code === 'KeyM') $('drop').click(); if (e.code === 'Escape') { release(); aimTool = ''; mark = null; note(''); drawBattle(); } const n = 'Digit'; if (e.code.startsWith(n)) { const k = +e.code.slice(5); if (k >= 1 && k <= 5) { speed = SPEEDS[k]; paused = false; drawBattle(); } } }
  }); addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); mouseFire = false; });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && poss >= 0) { mouseFire = false; } });

  const headObs = new ResizeObserver(() => { const h = document.querySelector<HTMLElement>('#setup header')!.offsetHeight; if (h) document.documentElement.style.setProperty('--top', h + 'px'); }); headObs.observe(document.querySelector('#setup header')!);

  // ---- loop ----
  let last = performance.now(), frameN = 0, barT = 0; const look = [0, 0, 0];
  function input(): Input {
    const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), f = +keys.has('KeyW') - +keys.has('KeyS'), r = +keys.has('KeyD') - +keys.has('KeyA'), l = Math.hypot(f, r) || 1;
    return { possessed: poss, flags: +mouseFire | (keys.has('Space') ? 2 : 0), yaw: cam.yaw, pitch: cam.pitch, mx: (s * f - c * r) / l, mz: (c * f + s * r) / l, cam: cam.pos };
  }
  function battleHud(dt: number) {
    const c = sim.counts; if (!c) return; const n = [0, 1, 2, 3].map(t => c.alive.slice(t * NT, t * NT + NT).reduce((a, b) => a + b, 0)), sum = n.reduce((a, b) => a + b, 0) || 1; barT -= dt;
    if (barT <= 0) { barT = .15; const bar = $('bar'), act = [0, 1, 2, 3].filter(t => first.slice(t * NT, t * NT + NT).some(x => x > 0)); if (bar.children.length !== act.length) bar.replaceChildren(...act.map(() => document.createElement('div'))); act.forEach((t, i) => { const d = bar.children[i] as HTMLElement; d.style.setProperty('--c', TEAMS[t].color); d.style.width = n[t] / sum * 100 + '%'; d.style.padding = n[t] ? '' : '0'; d.textContent = n[t] ? `${TEAMS[t].name} ${fmt(n[t])}` : ''; }); $('clock').textContent = mmss(sim.time) + (paused ? ', paused' : '') + (poss >= 0 ? `, your kills ${c.possKills}` : ''); }
    if (ended) return; const left = n.map((x, t) => [x, t]).filter(x => x[0] > 0); if (c.deaths !== lastDeaths) { lastDeaths = c.deaths; quiet = sim.time; }
    if (left.length === 1 && c.deaths > 0) finish(left[0][1]); else if (left.length === 0 && c.deaths > 0) finish(-1); else if (sim.time - quiet > 75 && c.deaths > 0 && sim.orders.every(o => o.kind === 0)) finish(left.sort((a, b) => b[0] - a[0])[0][1], true);
  }
  function tick(now: number) {
    requestAnimationFrame(tick); const dt = Math.min(.1, (now - last) / 1000); last = now; frameN++; if (mode === 'forge') { forge.frame(dt); return; } fps += (1 / Math.max(dt, .001) - fps) * .04;
    const running = mode !== 'setup' && !paused; if (running) { acc += dt * (mode === 'title' ? 1 : speed); let k = 0; while (acc >= DT && k < 4) { sim.step(input()); acc -= DT; k++; } if (acc >= DT) acc = acc % DT; if (k || frameN % 10 === 0) sim.poll(poss); } else if (mode === 'battle' && sim.injectAt) paused = false;
    const alpha = mode === 'setup' ? 1 : acc / DT;
    if (mode === 'title') { const t = sim.time, a = t * .035 + 2.5, r = 74 - Math.min(24, t * .4), x = Math.cos(a) * r, z = Math.sin(a) * r * .8; cam.pos = [x, terrain.height(x, z) + 11 + 4 * Math.sin(t * .1), z]; const side = innerWidth > 900 ? .28 : 0; cam.yaw = Math.atan2(-x, -z) + side; cam.pitch = -.16; const c = sim.counts; if (t > 95 || (c && c.deaths > 15000)) load(); }
    else if (poss >= 0 && sim.unitView) {
      const v = sim.unitView, s = UNITS[possType].stats, big = UNITS[possType].big, k = 1 - Math.exp(-dt * 16); if (sim.unitView && possDead === 0) for (let i = 0; i < 3; i++) look[i] = Math.abs(look[i] - v.pos[i]) > 20 ? v.pos[i] : look[i] + (v.pos[i] - look[i]) * k;
      const d = cam.dir, back = big ? 13 : 4.2, sx = -Math.cos(cam.yaw) * (big ? 0 : .8), sz = Math.sin(cam.yaw) * (big ? 0 : .8); cam.pos = [look[0] - d[0] * back + sx, look[1] + s.height * .95 + .5 - d[1] * back, look[2] - d[2] * back + sz]; cam.clamp(terrain); if (v.state > 0) { possDead += dt; if (possDead > 1.6) { release(); note('Your soldier fell. Press P to take another.'); drawBattle(); } }
    } else cam.update(dt, keys, terrain);
    // trade sharpness for smoothness when the device cannot keep up
    if (frameN % 45 === 0 && document.visibilityState === 'visible') { const max = Math.min(devicePixelRatio || 1, 1.5); if (frameN < 50) ren.scale = max; if (fps < 38) { low++; if (low > 1 && ren.scale > .7) { ren.scale = Math.max(.7, ren.scale * .85); low = 0; } } else if (fps > 57) { low = 0; ren.scale = Math.min(max, ren.scale * 1.06); } ren.lod = sim.count > 120000 ? 1.5 : 1; }
    ren.frame(cam, sim.time - (1 - alpha) * DT, alpha, { brush, color: TEAMS[overlayTeam].color, mark, possessed: poss }); const c = sim.counts; if (mode === 'battle') battleHud(dt);
    audio.update(c ? [c.clash, c.shots, c.blasts] : null, c ? c.alive.reduce((a, b) => a + b, 0) : 0, cam.pos[1] - terrain.height(cam.pos[0], cam.pos[2]), mode === 'battle' && running && !ended);
  }
  const hot = (window as any).claude?.hot; title(); $('mute').textContent = 'Sound on'; hot?.snapshot?.(() => ({ mode, mapId, squads, stats })); hot?.ready?.((d: any) => { if (d?.mode && d.mode !== 'title' && d.squads?.length) { setMap(d.mapId); squads = fit(d.squads); stats = statsFrom(d.stats); setup(); overview(); } });
  requestAnimationFrame(tick); (window as any).hostfall = { sim, cam, ren, errors, get fps() { return fps; }, get mode() { return mode; }, get terrain() { return terrain; }, get squads() { return squads; }, possess, forge, chars, get poss() { return poss; } };
}
start().catch(e => { console.error(e); fail('Hostfall could not start.\n\n' + (e?.message ?? e)); });
