// The curvy plywood robot: her CAD, and her joints checked against the performer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../vendor/three/three.module.min.js";
import { BodyReader, CAMERA_LEAN, sub, unit, dot } from "../src/pose.js";
import { person, MOVES, GREETINGS } from "../src/human.js";
import { loadFigure } from "../src/figure.js";
import { CurvySolver } from "../src/curvy.js";

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url))), data = read("../data/curvy.json"), dance = read("../data/dance.json"), photos = read("./photos.json"), J = data.joints;
const fig = loadFigure(data), DT = 1 / 30, deg = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180 / Math.PI;
const world = (n, v) => new T.Vector3(...v).transformDirection(fig.link(n).matrix).applyQuaternion(fig.root.quaternion).toArray();
const SEGS = [["arm_twist", 11, 13], ["elbow", 13, 15], ["leg_twist", 23, 25], ["knee", 25, 27]];
function errors(w, mirror) {
  const p = i => [mirror ? -w[i].x : w[i].x, w[i].z, -w[i].y], o = [];
  for (const [n, a, b] of SEGS) for (const [s, k] of mirror ? [["_r", 1], ["_l", 0]] : [["_r", 0], ["_l", 1]]) o.push([n + s, deg(world(n + s, [0, 0, -1]), unit(sub(p(b + k), p(a + k))))]);
  return o;
}
function run(at, { mirror = false, limits = true, noise = 0, smoothing = 0, secs = 16, each }) {
  const r = new BodyReader(), s = new CurvySolver(J); r.clearLevel(0); let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return (seed / 2147483647 - .5) * noise };
  for (let n = 0; n < secs / DT; n++) {
    const t = n * DT, { world } = person(at(t)), clean = world.map(p => ({ ...p })); if (noise) for (const p of world) { p.x += rnd(); p.y += rnd(); p.z += rnd() * 2 }
    const b = r.read(world, { mirror, smoothing, dt: DT }), q = s.solve(b, limits); fig.follow(q, b, 0, 0); if (t > .5) each(clean, q);
  }
}
test("every joint and part of hers is there", () => {
  assert.equal(data.bodies.length, 312); assert.equal(Object.values(J).filter(j => j.limit).length, 32);
  for (const b of data.bodies) for (const j of b.j) assert.ok(J[j], j);
  fig.pose({}); let lo = 1e9, hi = -1e9; for (const l of fig.links) for (const t of l.tips) { const z = t.clone().applyMatrix4(l.o.matrix).z; lo = Math.min(lo, z); hi = Math.max(hi, z) }
  assert.ok(Math.abs(lo) < 1 && hi > 500 && hi < 520, `${lo} to ${hi}`);
});
for (const limits of [false, true]) for (const mirror of [false, true]) test(`curvy: limbs match the performer (${limits ? "her limits" : "free"}${mirror ? ", mirrored" : ""})`, () => {
  for (const move in MOVES) { let worst = 0, who = "", sum = 0, n = 0; const all = [];
    run(t => MOVES[move].at(t, dance), { mirror, limits, each: (w, q) => { for (const [k, e] of errors(w, mirror)) { sum += e; n++; all.push(e); if (e > worst) { worst = e; who = k } }
      if (limits) for (const k in q) { const l = J[k].limit; if (l) assert.ok(q[k] >= l[0] - 1e-6 && q[k] <= l[1] + 1e-6, `${k} ${q[k]}`) } } });
    all.sort((a, b) => a - b); if (process.env.SHOW) console.log(move, limits, mirror, "worst", worst.toFixed(1), who, "mean", (sum / n).toFixed(2), "1% above", all[Math.floor(n * .99)].toFixed(1));
    assert.ok(sum / n < 1.5 && all[Math.floor(n * .99)] < (move === "dance" ? 40 : 20), `${move}: worst ${worst.toFixed(1)} ${who}, mean ${(sum / n).toFixed(2)}`) }
});
test("curvy: limbs do not jump, even with noise, and her feet stay on the floor", () => {
  const all = { ...Object.fromEntries(Object.entries(MOVES).map(([k, m]) => [k, [t => m.at(t, dance), 16, .02]])), ...Object.fromEntries(Object.entries(GREETINGS).map(([k, g]) => ["greet " + k, [g.at, g.secs, 0]])) };
  for (const [name, [at, secs, noise]] of Object.entries(all)) { let last = null, worst = 0, who = "";
    run(at, { noise, secs, smoothing: .35, each: () => { let low = 1e9; for (const l of fig.links) for (const t of l.tips) low = Math.min(low, t.clone().applyMatrix4(l.o.matrix).applyQuaternion(fig.root.quaternion).z + fig.root.position.z);
      assert.ok(Math.abs(low) < .01, "floor " + low);
      const now = Object.fromEntries(SEGS.flatMap(([n]) => ["_r", "_l"].map(s => [n + s, world(n + s, [0, 0, -1])]))); if (last) for (const k in now) { const a = deg(last[k], now[k]); if (a > worst) { worst = a; who = k } } last = now } });
    if (process.env.SHOW) console.log("jump", name, worst.toFixed(0), who); assert.ok(worst < 60, `${name}: ${who} jumped ${worst.toFixed(0)}`) }
});
test("curvy: waist, neck, forearms and feet follow", () => {
  const hold = j => { const { world: w } = person(j), r = new BodyReader(), s = new CurvySolver(J); r.clearLevel(0); for (let i = 0; i < 40; i++) { const b = r.read(w, { mirror: false, smoothing: 0, dt: DT }); fig.follow(s.solve(b, true), b, 0, 0) } }, head = n => { const v = world(n, [1, 0, 0]); return Math.atan2(v[1], v[0]) * 57.3 };
  hold({ twist: 35 }); assert.ok(head("waist_lean") - head("pelvis_lean") > 22, "waist"); hold({ turn: 45 }); assert.ok(Math.abs(head("neck_tilt") - 45) < 3, "neck");
  for (const s of ["_r", "_l"]) { hold({}); const v = world("wrist_sway" + s, [1, 0, 0]); assert.ok(v[1] < -.9, `thumb${s} should point forward: ${v}`) }
  for (const a of [-70, 0, 70]) { hold({ palm_r: a, shoulder_out_r: 5 }); const v = world("wrist_sway_r", [1, 0, 0]), got = Math.atan2(v[0], -v[1]) * 57.3; assert.ok(Math.abs(got - a) < 5, `palm ${a}: ${got}`) }
  hold({ hip_r: 60, knee_r: 70, toes_r: -20 }); const f = world("ankle_roll_r", [0, -1, 0]); assert.ok(Math.abs(Math.asin(f[2]) * 57.3 + 20) < 4, "foot " + f);
});
for (const mirror of [false, true]) test(`curvy: photos of real people (${mirror ? "mirrored" : "face to face"})`, () => {
  for (const name in photos) { const w = photos[name].map(([x, y, z, visibility]) => ({ x, y, z, visibility })), r = new BodyReader(), s = new CurvySolver(J); r.clearLevel(CAMERA_LEAN); for (let i = 0; i < 60; i++) { const b = r.read(w, { mirror, dt: DT }); fig.follow(s.solve(b, true), b, 0, 0) }
    const c = Math.cos(CAMERA_LEAN), n = Math.sin(CAMERA_LEAN), up = w.map(p => { const y = p.z, z = -p.y; return { x: p.x, z: y * c - z * n, y: -(y * n + z * c) } });
    for (const [k, e] of errors(up, mirror)) assert.ok(e < 25, `${name} ${k} ${e.toFixed(0)}`) }
});
