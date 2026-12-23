// Both lifelike robots, driven through the same pipeline as the others and checked against the performer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../vendor/three/three.module.min.js";
import { BodyReader, CAMERA_LEAN, sub, unit, dot } from "../src/pose.js";
import { person, MOVES } from "../src/human.js";
import { LifeSolver, makeLife } from "../src/life.js";

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url))), dance = read("../data/dance.json"), photos = read("./photos.json");
for (const kind of ["woman", "man"]) {
const fig = makeLife(kind), DT = 1 / 30, deg = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180 / Math.PI;
const dir = (n, v) => new T.Vector3(...v).transformDirection(fig.links[n].matrixWorld).toArray(), at = n => new T.Vector3().setFromMatrixPosition(fig.links[n].matrixWorld);
const point = (w, mirror) => i => [mirror ? -w[i].x : w[i].x, w[i].z, -w[i].y];
const SEGS = [["upper_", 11, 13], ["fore_", 13, 15], ["thigh_", 23, 25], ["shin_", 25, 27]];
function limbErrors(w, mirror) {
  const p = point(w, mirror), o = [];
  for (const [n, a, b] of SEGS) for (const [s, k] of mirror ? [["r", 1], ["l", 0]] : [["r", 0], ["l", 1]]) o.push([n + s, deg(dir(n + s, [0, 0, -1]), unit(sub(p(b + k), p(a + k))))]);
  return o;
}
function run(move, { mirror = false, limits = false, noise = 0, smoothing = 0, secs = 16, each }) {
  const r = new BodyReader(), s = new LifeSolver(); let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return (seed / 2147483647 - .5) * noise };
  for (let n = 0; n < secs / DT; n++) {
    const t = n * DT, j = MOVES[move].at(t, dance), { world } = person(j), clean = world.map(p => ({ ...p })); if (noise) for (const p of world) { p.x += rnd(); p.y += rnd(); p.z += rnd() * 2 }
    const b = r.read(world, { mirror, smoothing, dt: DT }), q = s.solve(b, limits); fig.follow(q, b, 0, 0); if (t > .5) each(clean, q, b, j, t);
  }
}
for (const limits of [false, true]) for (const mirror of [false, true]) test(`${kind}: limbs match the performer in every move (${limits ? "human range" : "free"}${mirror ? ", mirrored" : ""})`, () => {
  for (const move in MOVES) { let worst = 0, who = "", sum = 0, n = 0;
    run(move, { mirror, limits, each: w => { for (const [k, e] of limbErrors(w, mirror)) { sum += e; n++; if (e > worst) { worst = e; who = k } } } });
    if (process.env.SHOW) console.log(move, limits, mirror, "worst", worst.toFixed(1), who, "mean", (sum / n).toFixed(2));
    assert.ok(sum / n < 2 && worst < 15, `${move}: worst ${worst.toFixed(1)} ${who}, mean ${(sum / n).toFixed(2)}`) }
});
test(kind + ": no joint jumps when tracking is noisy, and nothing goes below the floor", () => {
  for (const move in MOVES) for (const limits of [true, false]) { let last = {}, worst = 0, who = "";
    run(move, { limits, noise: .025, smoothing: .35, each: (w, q) => { let low = 1e9; for (const l of fig.list) for (const t of l.tips) low = Math.min(low, t.clone().applyMatrix4(l.o.matrixWorld).z); assert.ok(Math.abs(low) < .01, "floor " + low);
      for (const n in q) { assert.ok(Number.isFinite(q[n].x + q[n].w), n); const a = last[n] ? last[n].angleTo(q[n]) * 57.3 : 0; if (a > worst) { worst = a; who = n } last[n] = q[n].clone() } } });
    if (process.env.SHOW) console.log("noise", move, limits, worst.toFixed(0), who); assert.ok(worst < 60, `${move}: ${who} jumped ${worst.toFixed(0)}`) }
});
test(kind + ": waist, neck, forearms and feet move the way only they can", () => {
  const hold = (j, mirror = false) => { const { world } = person(j), r = new BodyReader(), s = new LifeSolver(); for (let i = 0; i < 40; i++) { const b = r.read(world, { mirror, smoothing: 0, dt: DT }); fig.follow(s.solve(b, true), b, 0, 0) } };
  const head = v => Math.atan2(dir(v, [1, 0, 0])[1], dir(v, [1, 0, 0])[0]) * 57.3;
  hold({ twist: 35 }); assert.ok(head("chest") - head("pelvis") > 22, `waist ${head("chest") - head("pelvis")}`);
  hold({ turn: 45 }); assert.ok(Math.abs(head("head") - 45) < 3, `neck ${head("head")}`);
  for (const a of [-70, 0, 70]) { hold({ palm_r: a, shoulder_out_r: 5 }); const v = dir("hand_r", [0, -1, 0]), got = Math.atan2(v[0], -v[1]) * 57.3; assert.ok(Math.abs(got - a) < 4, `palm ${a}: ${got}`) }
  hold({ yaw: 30, hip_r: 60, knee_r: 70, toes_r: -20 }); const f = dir("foot_r", [0, -1, 0]); assert.ok(Math.abs(Math.asin(f[2]) * 57.3 + 20) < 3 && Math.abs(Math.atan2(f[0], -f[1]) * 57.3 - 30) < 3, "foot " + f);
  hold({}); assert.ok(at("head").z > (kind === "man" ? 300 : 285) && deg(dir("foot_l", [0, 0, 1]), [0, 0, 1]) < 1);
});
for (const mirror of [false, true]) test(`${kind}: photos of real people (${mirror ? "mirrored" : "face to face"})`, () => {
  for (const name in photos) { const w = photos[name].map(([x, y, z, visibility]) => ({ x, y, z, visibility })), r = new BodyReader(), s = new LifeSolver(); r.clearLevel(CAMERA_LEAN); let b; for (let i = 0; i < 60; i++) { b = r.read(w, { mirror, dt: DT }); fig.follow(s.solve(b, true), b, 0, 0) }
    const c = Math.cos(CAMERA_LEAN), n = Math.sin(CAMERA_LEAN), up = w.map(p => { const y = p.z, z = -p.y; return { x: p.x, z: y * c - z * n, y: -(y * n + z * c) } });
    for (const [k, e] of limbErrors(up, mirror)) assert.ok(e < 22, `${name} ${k} ${e.toFixed(0)}`) }
});
test(kind + ": people out of view relax to standing", () => {
  const r = new BodyReader(), s = new LifeSolver(); let q, b; for (let i = 0; i < 100; i++) { b = r.read(i < 30 ? person({ shoulder_r: 150, hip_l: 80, yaw: 40 }).world : null, { mirror: false, dt: DT }); q = s.solve(b, true); fig.follow(q, b, 0, 0) }
  for (const n of ["upper_r", "thigh_l", "shin_l"]) assert.ok(deg(dir(n, [0, 0, -1]), [0, 0, -1]) < 10, n);
});
}
