# Hostfall

A mass-battle sandbox that runs in the browser. Place armies on a map, start the fight, and watch, give orders, or take control of one soldier. The simulation and the drawing both run on the graphics card through WebGPU.

**Play it:** https://sankshitpandoh.github.io/hostfall/

## Run

```
npm install
npm run dev      # development server
npm run build    # one self-contained file: dist/index.html
```

Every push to `main` rebuilds the live site.

It needs a browser with WebGPU (current Chrome, Edge or Safari).

## Controls

| Where | Input | Action |
| --- | --- | --- |
| Everywhere | WASD, Q/E, Shift | Fly, down/up, faster |
| Everywhere | Right-drag, middle-drag, wheel | Look, pan, zoom to the pointer |
| Setup | Drag on the ground | Set a squad's front line; a click places it at default width |
| Setup | Drag a squad, R, Delete, Ctrl/Cmd+Z | Move, turn, remove, undo |
| Battle | Space, 1 to 5 | Pause, speed from ¼× to 4× |
| Battle | P, M | Take control of a soldier, drop a meteor |
| Anywhere | H | Hide the panels |

## Character workshop

Open it from the title page, or with **Create a character** while setting up. There are six slots, saved in this browser. Two original starters fill the first two; every part of them can be edited or deleted.

- **Add**: basic shapes, plates and spun outlines you draw yourself, and a library of ready-made parts.
- **Part**: place, turn, size, taper, bulge, bend, twist, roundness, colour, finish (matte, metal, glow), mirroring, the joint it moves with, and whether it turns at its own top end.
- **Body**: proportions, battlefield height, attack motion and joint positions.
- **Powers**: fighting style, flight, health, damage, range, and leaps between enemies.
- **Shot**: how arrows, bullets, bolts and shells look. Eleven shapes, two colours, glow, size, length or spin, four trails and four impacts, twelve ready-made shots, and a live preview. Looks only: hits work the same whatever the size.
- **Import**: a `.glb`, `.gltf` (self-contained) or `.obj` model. It is simplified to 6,000 triangles and given joints from its skeleton, or from where the limbs sit. Compressed (Draco, Meshopt) files are not supported, and the model's own animations are not used. Use models you made or have permission to use.
- **Make with AI**: copy a set of instructions into any AI chat, add the character you want at the end, then load the file or paste the reply. It opens in a free slot as ordinary parts.
- **Share**: copy a character as text, or paste one in.

| Input | Action |
| --- | --- |
| G, R, S, B | Move, turn, size, paint |
| Drag, wheel, Alt-drag | Look around, zoom, pan |
| Shift-click | Select several parts |
| Shift while dragging a handle | Snap |
| Arrow keys, Ctrl/Cmd+D, Delete, F | Nudge, duplicate, delete, reframe |
| Ctrl/Cmd+Z, with Shift | Undo, redo |

## Code

- `src/units.ts`: every unit's stats. Start here to rebalance or add one.
- `src/terrain.ts`: map height functions, colours and walkability.
- `src/scenarios.ts`: the ready-made battles.
- `src/meshes.ts`: figures modelled in code, with four detail levels.
- `src/forge/model.ts`: the character format, its shapes, joints and detail levels, and the checks on loaded data.
- `src/forge/kits.ts`: the part library and starter characters. `import.ts` reads 3D files, `prompt.ts` holds the AI instructions and reads replies, `store.ts` saves, `studio.ts` is the editor screen.
- `src/sim.ts`, `src/shaders/sim.wgsl`, `src/shaders/nav.wgsl`: 30 Hz simulation (grid build, routing, targeting, projectiles, damage).
- `src/renderer.ts`, `src/shaders/render.wgsl`, `src/shaders/cull.wgsl`: GPU culling, detail levels, shadows, terrain, effects.
- `src/main.ts`: screens, input and the main loop.
- `simtest.html`, `src/simtest.ts`: a bare page that runs battles without drawing, for balance and stability checks.
