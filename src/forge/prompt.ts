// "Make with AI": the instructions a person pastes into any chat model, and a forgiving reader for what it sends back.
import { blank, Bone, BONES, buildLod, Char, clean, decode, LIMITS, LOD_TRIS, MOVES, Part, part, Shape, SHAPES, STYLES } from './model';
import { basicPerson, LIBRARY } from './kits';
import { IMPACTS, ROUND, SHOTS, SHOT_LIMITS, SHOT_PRESETS, ShotShape, TRAILS } from './shot';

const r3 = (v: any): any => typeof v === 'number' ? +v.toFixed(3) : Array.isArray(v) ? v.map(r3) : v, FINISH = ['matte', 'metal', 'glow'], styleKey = (n: string) => n.toLowerCase().replace(/ /g, '-');
/** A part without its default values, so examples stay short. */
const brief = (p: Part) => { const d = part('', p.shape, 'body', [0, 0, 0], [1, 1, 1]) as any, o: any = {}; for (const [k, v] of Object.entries(p)) if (k !== 'id' && k !== 'hide' && (['name', 'shape', 'bone', 'p', 's', 'color'].includes(k) || JSON.stringify(v) !== JSON.stringify(d[k]))) o[k] = k === 'mat' ? FINISH[v as number] : r3(v); return JSON.stringify(o); };
const slim = (k: keyof typeof SHOT_LIMITS) => `${SHOT_LIMITS[k][0]} to ${SHOT_LIMITS[k][1]}`, brisk = ({ spin: _, ...s }: (typeof SHOT_PRESETS)[0]['shot']) => s;
const lines = (ps: Part[]) => ps.map(p => '    ' + brief(p)).join(',\n'), kit = (g: string, n: string) => LIBRARY.find(x => x.group === g)!.kits.find(k => k.name === n)!.make(), lim = (k: keyof typeof LIMITS) => `${LIMITS[k][0]} to ${LIMITS[k][1]}`;
export function aiPrompt(wish = ''): string {
  const b = blank(), j = JSON.stringify(b.joints), w = b.power;
  return `You are a 3D character artist. Build one character for a battle game by writing a JSON file. The game draws the character from simple solid shapes, animates it, and puts thousands of copies in a battle. The character to build is named at the very end of this message.

# What to send back
- One JSON object in the format below and nothing else. If you can attach files, attach it as character.json. Otherwise put it in a single \`\`\`json code block.
- Strict JSON: double quotes, plain numbers (no arithmetic), no comments, no trailing commas, no "..." placeholders. Write every part out in full.
- Do not ask questions first. Choose sensible answers yourself.

# Space
- Units are metres. x, y, z: +y is up, the ground is y = 0, and the character faces +z (towards the viewer).
- The character's LEFT side is +x and its RIGHT side is -x.
- Pose: standing upright, feet on the ground, arms hanging straight down. The game moves the limbs itself, so never pose an arm raised or a leg mid-step. A weapon that points forward stays pointing forward when it attacks. Flying characters are modelled standing on the ground too.
- Model a person at about 1.8 m tall whatever their real size. "height" sets the size in battle, measured to the very top, hat or crest included.

# File
{
  "name": "up to 32 letters",
  "height": metres tall in battle, 0.4 to 14 (a person is 1.8),
  "body": radius in metres it takes up in a crowd, 0.2 to 4 (a person is 0.4; ignore wings and weapons),
  "move": how the right arm attacks: ${Object.entries(MOVES).map(([k, n]) => `"${k}" (${n.toLowerCase()})`).join(', ')},
  "both": true if the left arm attacks the same way,
  "power": { ... },
  "fx": "#rrggbb" main colour of its shots,
  "shot": { ... }  (only for characters that shoot, see below),
  "joints": { ... }  (optional, see below),
  "parts": [ ... ]
}

# Parts
Each part is one solid shape:
- "name": short label.
- "shape": one of the shapes below.
- "bone": what it moves with: ${Object.keys(BONES).map(k => `"${k}"`).join(', ')}.
- "p": [x, y, z] centre of the part.
- "s": [width, height, depth] full size, not half size. The part's own length runs along y.
- "r": [x, y, z] turn in degrees, applied z first, then x, then y. [90, 0, 0] points the top end forward (+z). [0, 0, 90] points the top end to -x.
- "color": "#rrggbb", or "team", "dark" or "pale" for the army's colour, a darker version and a paler version of it.
- "mat": "matte", "metal" or "glow".
- "mirror": true adds a copy on the other side (x becomes -x in "p" and "pin", and left and right bones swap). Use it for eyes, ears, arms, legs and wings: write only the +x side, with the left bone.
Leave these out unless you need them:
- "tx", "tz": width and depth of the top end compared with the bottom, 0 to 3. 1 is straight, 0.5 narrows upward, 1.3 widens upward.
- "bulge": -0.95 to 2. Above 0 swells the middle, below 0 pinches it.
- "bend": -330 to 330 degrees. The bottom end stays put and the top curls towards +z (negative: towards -z), before "r" is applied.
- "twist": -720 to 720 degrees along the length.
- "sides": 3 to 32, roundness of round shapes, 10 if left out. 6 to 8 for small parts, 10 to 12 usually, 16 to 18 for a head.
- "smooth": false gives hard, flat faces.
- "pin": true makes the part swing from its own top end instead of the shared joint. Use it for the separate legs of an animal. If a leg has more than one piece (a paw, a claw), give every piece the same point instead, at the top of the leg: "pin": [x, y, z].
- "pts": outline points for "plate" and "spun" only.

Shapes:
- "box", "ball", "cylinder", "capsule" (round ends), "cone" (point at the top), "ring" (a flat hoop lying level; turn it [90, 0, 0] to face forward; the hoop is 16% of the width thick and s[1] tall), "tube" (hollow, open ends, wall 10% of the width).
- "dome": the top half of a ball, flat side down. "p" is the middle of its height, so the flat side is at p[1] - s[1] / 2. "wedge": a ramp that is full depth at the bottom and thins to its back edge at the top.
- "plate": a flat cut-out. "pts" is the outline [[x, y], ...] in order round the edge, each number from -0.5 to 0.5, 3 to 64 points, no crossing lines. "s" scales it and s[2] is the thickness. It faces +z. Use it for capes, blades, emblems, hair shapes, fins and wings.
- "spun": a shape turned on a lathe. "pts" is the outline [[radius, y], ...] from bottom to top, radius 0 to 0.5, y -0.5 to 0.5. Use it for bells, vases, helmets, hats and skirts.

Bones: "body" is the torso. "head" includes neck, hair, face and hats. Arms carry whatever the hand holds: a weapon belongs to "armR". "cape" sways, "tail" wags, "wingL"/"wingR" flap (model wings spread out to the sides), "spin" turns round the vertical axis only, like a helicopter rotor, and "float" bobs in the air. Split nothing at elbows or knees: each limb swings as one piece.

# Joints
Where each limb turns, [x, y, z]. These are the defaults, for a 1.8 m person. Give the full list only if your character's proportions differ (long neck, short legs, big head, animal body). "shoulder", "hip" and "wing" are for the +x side.
${j}

# Power
- "style": ${STYLES.map(s => `"${styleKey(s.name)}" (${s.note.toLowerCase()})`).join(', ')}.
- "fly": true or false.
- "hp" ${lim('hp')}, "damage" ${lim('damage')}, "period" seconds per attack ${lim('period')}, "speed" m/s ${lim('speed')}, "armor" ${lim('armor')}, "knock" (knockback) ${lim('knock')}.
- "reach" ${lim('reach')} for melee, charge and ground-slam, "range" ${lim('range')} for shooting styles, "blast" radius ${lim('blast')}, "chain" ${lim('chain')} extra enemies a magic bolt leaps to.
- Leave out any field that does not apply.
- An ordinary soldier is ${JSON.stringify({ style: 'melee', fly: false, hp: w.hp, damage: w.damage, period: w.period, reach: w.reach, speed: w.speed, armor: w.armor, knock: w.knock })}. Make the character stronger only as far as it suits them: a hero is 3 to 6 times that, a giant monster 20 times or more.

# Shot
Only if "style" is ${STYLES.filter(s => s.ranged).map(s => `"${styleKey(s.name)}"`).join(', ')}. It sets how each arrow, bullet, bolt or shell looks. Make it match the character's own attack.
- "shape": ${Object.keys(SHOTS).filter(k => k !== 'auto').map(k => `"${k}"`).join(', ')}. ("blade" is a spinning four-pointed throwing star.)
- "size": width in metres, ${slim('size')}. "length": how many times longer than wide, ${slim('length')}. Arrows and beams are thin and long, for example size 0.25 and length 6. A crystal or lightning looks right at about size 0.3 to 0.7 and length 3. Size and length only change the look.
- "color2": "#rrggbb" second colour: the outer edge, arrow head and feathers, crystal's shaded side or flame tip. Trails and impacts fade from "fx" to "color2". "fx" above is the main colour.
- "glow": true for energy, fire and anything magical, even magic ice, false for ordinary solid things such as arrows and stones.
- "spin": turns per second, ${slim('spin')}. Only for ${ROUND.map(k => `"${k}"`).join(', ')}.
- "trail": ${Object.keys(TRAILS).map(k => `"${k}"`).join(', ')}. "trailLen": metres, ${slim('trailLen')}.
- "impact", the burst where it lands: ${Object.keys(IMPACTS).map(k => `"${k}"`).join(', ')}. "impactSize": 1 is about a metre across, ${slim('impactSize')}. For shots with a "blast" it multiplies the blast radius instead, up to 1.3.
A fireball: "fx": "${SHOT_PRESETS[0].fx}", "shot": ${JSON.stringify(brisk(SHOT_PRESETS[0].shot))}

# How to make it good
1. First decide the five to eight things that make this character recognisable at a glance: outline, hair or headgear, face, outfit, colours, and what it carries. Every one of them must be in the file.
2. Write 35 to 80 parts, counting a mirrored pair as one. The limit is ${LOD_TRIS[0]} triangles in total. Rough cost: box 12, wedge 10, plate 4 per point, cone 2 per side, cylinder 4 per side, tube or dome 8 per side, capsule or ring 12 per side, ball sides times sides, spun 2 per side for each outline point. "bend", "twist" and "bulge" multiply the cost of boxes, cylinders, cones and tubes by 5 to 8 (they only move the outline points of a plate). "mirror" doubles it.
3. Make neighbouring parts overlap by 1 to 3 cm so no gaps show. Sink spots, eyes, studs and patches about a third of the way into the surface they sit on. On a round part the surface curves away, so work out where it is: on a ball at centre c with size s, a point is on the surface when ((x - c[0]) / (s[0] / 2))^2 + ((y - c[1]) / (s[1] / 2))^2 + ((z - c[2]) / (s[2] / 2))^2 = 1. Never let two faces lie in exactly the same plane: put clothing and details at least 1 cm proud of what is underneath.
4. Shape the body. Taper the torso, thighs, forearms and sleeves with "tx" and "tz". Avoid plain stacked boxes unless the character is blocky.
5. Give the head real features: eyes with pupils, brows, nose, mouth, ears, and hair made of several overlapping pieces, or a proper helmet or mask. Check that they sit on the head's surface: with the head below, the front of the face is at about z = 0.155 and the eyes at y = 1.68.
6. Use exact, characteristic colours. If the character has no fixed colours for some piece (a scarf, a belt, a trim), use "team" there so the two armies can be told apart.
7. Put what it holds in the hand: the right hand is at about [-0.3, 0.81, 0.06]. The left hand is at [0.3, 0.81, 0.06]. Swords, axes, spears and guns point forward (+z) from the hand with "r": [90, 0, 0]. Staffs stand upright. Lanterns and bags hang just below the hand.
8. For a creature, vehicle or machine, ignore the person below. Build its own form, use only the bones it needs, and set "joints" to match. For four legs, write two parts, both with "mirror": true and "pin": one front leg on the +x side with bone "legL", and one back leg on the -x side with bone "legR" (this is the one exception to writing the +x side; its mirror copy becomes "legL"). Then opposite legs step together.

# Example: a plain person
A correct, deliberately simple file. Use it for scale and placement, then replace the shapes with your own.
{
  "name": "Plain person", "height": 1.8, "body": 0.4, "move": "chop", "both": false, "fx": "${b.fx}",
  "power": {"style": "melee", "fly": false, "hp": 80, "damage": 18, "period": 1, "reach": 1.2, "speed": 4.6, "armor": 0, "knock": 2},
  "parts": [
${lines(basicPerson().parts)}
  ]
}

Parts that show other features, placed for the same person:
${lines([...kit('In hand', 'Sword'), ...kit('Clothing', 'Cape'), ...kit('Headwear', 'Horns').slice(0, 1), ...kit('Hair', 'Tousled').slice(0, 3)])}

# Before you answer, check
Every "shape" and "bone" is spelled as listed. Nothing floats apart by accident, above all small details on curved surfaces. The feet touch y = 0. Mirrored parts are written once. The JSON is complete and closes every bracket.

# The character to build
${wish.trim()}`;
}

/** Pull the first complete JSON object with parts out of a chat reply. */
function dig(text: string): { raw: any } | { error: string } {
  const strip = (s: string) => { let o = '', q = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { o += c; if (c === '\\') o += s[++i] ?? ''; else if (c === '"') q = false; continue; } if (c === '"') { q = true; o += c; continue; } if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; } if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2); if (i < 0) break; i++; continue; } if (c === ',' && /^\s*(\/\/[^\n]*\s*)*[}\]]/.test(s.slice(i + 1, i + 300))) continue; o += c; } return o; };
  const find = (v: any, d = 0): any => !v || typeof v !== 'object' || d > 3 ? null : Array.isArray(v.parts) ? v : Object.values(v).map(x => find(x, d + 1)).find(Boolean) ?? null;
  let open = false, broken = false; const tries = [text, text.replace(/[\u201c\u201d]/g, '"')];
  for (const t of tries) for (let i = t.indexOf('{'), n = 0; i >= 0 && n < 200; n++) {
    let depth = 0, q = false, e = -1; for (let k = i; k < t.length; k++) { const c = t[k]; if (q) { if (c === '\\') k++; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{' || c === '[') depth++; else if ((c === '}' || c === ']') && --depth === 0) { e = k; break; } }
    if (e < 0) { if (/"parts"\s*:/.test(t.slice(i))) open = true; i = t.indexOf('{', i + 1); continue; }
    const s = t.slice(i, e + 1); for (const x of [s, strip(s)]) try { const raw = find(JSON.parse(x)); if (raw) return { raw }; } catch { if (/"parts"\s*:/.test(s)) broken = true; } i = t.indexOf('{', e + 1);
  }
  return { error: open ? 'The reply stops before the end. Ask the AI to send the whole file again, with fewer parts if it is too long.' : broken ? 'The character is there, but its JSON has a mistake in it. Ask the AI to check the JSON and send the whole file again.' : 'No character was found in that. Paste the whole reply, or load the file the AI made.' };
}
const SHOT_WORDS: Record<string, ShotShape> = { ball: 'orb', sphere: 'orb', cannonball: 'orb', bullet: 'beam', laser: 'beam', bolt: 'lightning', fire: 'flame', shard: 'crystal', ice: 'crystal', spear: 'arrow', dart: 'arrow', shuriken: 'blade', slash: 'crescent', boulder: 'rock', stone: 'rock' };
export type AiResult = { char: Char; notes: string[] } | { error: string };
export function readReply(text: string): AiResult {
  const got = dig(text); if ('error' in got) return got; const raw = got.raw, notes: string[] = [], cx = document.createElement('canvas').getContext('2d')!, key = (s: any) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const match = <T extends string>(o: Record<string, string>, v: any): T | undefined => { const k = key(v); return Object.keys(o).find(x => key(x) === k || key(o[x]) === k) as T | undefined; }, num = (v: any): any => typeof v === 'string' && v.trim() && isFinite(+v) ? +v : Array.isArray(v) ? v.map(num) : v;
  const colour = (v: any) => { const s = String(v ?? '').trim().toLowerCase(); if (['team', 'dark', 'pale'].includes(s)) return s; cx.fillStyle = '#010203'; cx.fillStyle = s; const a = String(cx.fillStyle); return a.startsWith('#') && a !== '#010203' ? a : undefined; }, more: Record<string, Shape> = { cube: 'box', sphere: 'ball', ellipsoid: 'ball', hemisphere: 'dome', pill: 'capsule', torus: 'ring', pipe: 'tube', lathe: 'spun', extrude: 'plate', prism: 'wedge' }, odd = new Set<string>(), lost = new Set<string>();
  raw.parts = raw.parts.filter((p: any) => p && typeof p === 'object').map((p: any) => { const shape = match<Shape>(SHAPES, p.shape) ?? more[key(p.shape)], bone = match<Bone>(BONES, p.bone), c = colour(p.color ?? p.colour), m = typeof p.mat === 'number' ? p.mat : Math.max(0, FINISH.indexOf(key(p.mat))); if (!shape) odd.add(String(p.shape ?? 'none given').slice(0, 20)); if (!bone) lost.add(String(p.name ?? 'Part').slice(0, 32)); const o: any = { ...p, shape: shape ?? 'box', bone: bone ?? 'body', color: c, mat: m, mirror: p.mirror === true || p.mirror === 'true', smooth: p.smooth !== false && p.smooth !== 'false', hide: false }; for (const k of ['p', 'r', 's', 'tx', 'tz', 'bulge', 'bend', 'twist', 'sides', 'pts', 'pin']) if (k in o) o[k] = num(o[k]); if (typeof o.s === 'number') o.s = [o.s, o.s, o.s]; return o; });
  if (odd.size) notes.push(`Drawn as blocks because the shape is unknown: ${[...odd].slice(0, 4).join(', ')}.`); if (lost.size) notes.push(`Attached to the body because the joint is unknown: ${[...lost].slice(0, 4).join(', ')}.`); if (raw.parts.length > 400) notes.push('Only the first 400 parts were kept.');
  const w = raw.power = { ...(raw.power ?? {}) }; for (const k of Object.keys(LIMITS)) if (k in w) w[k] = num(w[k]); const st = STYLES.find(s => key(s.name) === key(w.style ?? w.kind)); if (st) w.kind = st.kind; else if (typeof w.style === 'number') w.kind = w.style; if (w.fly !== undefined) w.fly = w.fly === true || w.fly === 1 || w.fly === 'true' ? 1 : 0;
  raw.move = match(MOVES, raw.move); raw.fx = colour(raw.fx); raw.height = num(raw.height); raw.body = num(raw.body); raw.both = raw.both === true; delete raw.mesh; for (const k of ['joints', 'prop']) if (raw[k] && typeof raw[k] === 'object') raw[k] = Object.fromEntries(Object.entries(raw[k]).map(([a, v]) => [a, num(v)]));
  if (raw.shot && typeof raw.shot === 'object') {
    const h = raw.shot = { ...raw.shot }, sh = match<ShotShape>(SHOTS, h.shape) ?? SHOT_WORDS[key(h.shape)], st = STYLES.find(s => s.kind === w.kind); if (!sh && h.shape !== undefined && st?.ranged) notes.push(`The shot is drawn as an orb because its shape is unknown: ${String(h.shape).slice(0, 20)}.`);
    h.shape = sh ?? 'orb'; h.trail = match(TRAILS, h.trail); h.impact = match(IMPACTS, h.impact); h.color2 = colour(h.color2 ?? h.colour2); h.glow = h.glow !== false && h.glow !== 'false'; if (!raw.fx) raw.fx = colour(h.color ?? h.colour); for (const k of Object.keys(SHOT_LIMITS)) h[k] = num(h[k]);
  } else delete raw.shot;
  const c = clean(raw); if (!c || !c.parts.length) return { error: 'The file has no parts in it. Ask the AI to send the whole character again.' };
  let b = buildLod(c, 0, true); if (!c.power.fly && Math.abs(b.low) > .03) { const d = -b.low; for (const p of c.parts) { p.p[1] += d; if (Array.isArray(p.pin)) p.pin[1] += d; } for (const v of Object.values(c.joints)) v[1] += d; b = buildLod(c, 0, true); notes.push('Moved to stand on the ground.'); }
  const shown = new Set(b.owner), gone = c.parts.filter(p => !shown.has(p.id)); if (gone.length) notes.push(`Over the ${LOD_TRIS[0].toLocaleString('en-US')} triangle limit, so ${gone.length} small ${gone.length === 1 ? 'part is' : 'parts are'} not drawn: ${gone.slice(0, 4).map(p => p.name).join(', ')}.`);
  return { char: c, notes };
}
/** Share codes keep imported models, which AI replies never have, so try them first. */
export const readAny = (text: string): AiResult => { const t = text.trim(); if (/^\{"v":1,/.test(t)) { const c = decode(t); if (c) return { char: c, notes: [] }; } return readReply(text); };
