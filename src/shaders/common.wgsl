struct Unit { pos: vec3f, hp: f32, vel: vec3f, yaw: f32, info: u32, tgt: u32, cd: f32, phase: f32, deadT: f32, flash: f32, kills: u32, spin: f32 }
// info: type | team<<8 | state<<16   state 0 alive, 1 falling, 2 resting
struct Proj { pos: vec3f, info: u32, vel: vec3f, life: f32 }
// proj info: kind | team<<4 | type<<8 ; 0 none 1 arrow 2 bullet 3 mortar 4 blast 5 stomp 6 meteor 7 bolt
struct Part { pos: vec3f, t0: f32, vel: vec3f, info: u32 } // info: kind | team<<8
struct Stats { hp: f32, damage: f32, period: f32, reach: f32, range: f32, speed: f32, armor: f32, blast: f32,
  radius: f32, height: f32, mass: f32, antiLarge: f32, shotSpeed: f32, kind: f32, knock: f32, accel: f32,
  fly: f32, fx: f32, chain: f32, look: f32, shotSize: f32, shotLen: f32, fx2: f32, shotSpin: f32 } // fx, fx2: 24-bit effect colours
// look, for workshop shots: shape 0-3 | glows 4 | trail 5-7 | impact 8-10 | trail length 11-17 in 0.1 m | impact size 18-23 in tenths. 0 is the plain shot of the fighting style.
const NT = 16u; // 10 built in, 6 made in the workshop
const HALF = 512.0;
fn rgb24(x: u32) -> vec3f { return vec3f(f32((x >> 16u) & 255u), f32((x >> 8u) & 255u), f32(x & 255u)) / 255.0; }
const NONE = 0xffffffffu;
fn hash1(n: u32) -> f32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return f32((x >> 22u) ^ x) / 4294967295.0; }
