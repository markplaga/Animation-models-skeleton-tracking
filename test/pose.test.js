// Runs the demo performer through the real pipeline and the real CAD joints, then checks that the
// robots' limbs point the way the performer's do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../vendor/three/three.module.min.js";
import { BodyReader, CAMERA_LEAN, WoodSolver, BoltSolver, sub, unit, dot } from "../src/pose.js";
import { person, MOVES } from "../src/human.js";
import { loadFigure } from "../src/figure.js";

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url))), data = read("../data/robots.json"), dance = read("../data/dance.json");
const wood = loadFigure(data.wood), bolt = loadFigure(data.bolt), DT = 1 / 30;
const deg = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180 / Math.PI;
const v3 = v => [v.x, v.y, v.z];

/** Which way each robot limb segment points in the world, read off the posed meshes. */
function robotDirs(fig, two) {
  fig.root.updateMatrixWorld(true); const out = {}, down = new T.Vector3(0, 0, -1);
  for (const s of ["r", "l"]) for (const [k, u, f] of two ? [["arm_", "shoulder_out_", "elbow_sway_"], ["leg_", "hip_out_", "knee_sway_"]] : [["arm_", "shoulder_", "elbow_"], ["leg_", "hip_", "knee_"]])
    out[k + s] = [u, f].map(n => v3(down.clone().transformDirection(fig.link(n + s).matrixWorld)));
  return out;
}
/** The same for the person, straight from the landmarks and written out independently of pose.js. */
function personDirs(w, mirror) {
  const p = i => [mirror ? -w[i].x : w[i].x, w[i].z, -w[i].y], d = (a, b) => unit(sub(p(b), p(a))), o = mirror ? 1 : 0; // odd = person's left
  const limb = (a, k) => [d(a + k, a + 2 + k), d(a + 2 + k, a + 4 + k)];
  return { arm_r: limb(11, o), arm_l: limb(11, 1 - o), leg_r: limb(23, o), leg_l: limb(23, 1 - o) };
}
function run(move, { mirror = false, limits = false, smoothing = 0, noise = 0, secs = 24, each, landmarks } = {}) {
  const reader = new BodyReader(), solvers = [[wood, new WoodSolver(data.wood.joints)], [bolt, new BoltSolver(data.bolt.joints)]];
  let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 - .5 };
  for (let n = 0; n < secs / DT; n++) {
    const t = n * DT, j = MOVES[move].at(t, dance), { world } = person(j), clean = world.map(p => ({ ...p }));
    if (noise) for (const p of world) { p.x += rnd() * noise; p.y += rnd() * noise; p.z += rnd() * noise * 2 }
    landmarks?.(world, t);
    const body = reader.read(world, { mirror, smoothing, dt: DT });
    const qs = solvers.map(([f, s]) => { const q = s.solve(body, limits); f.follow(q, body, 0, 0); return q });
    each(t, qs, body, clean, j);
  }
}

for (const move in MOVES) for (const mirror of [false, true]) test(`wood, free: limbs match the performer (${move}${mirror ? ", mirrored" : ""})`, () => {
  let worst = 0, sum = 0, n = 0;
  run(move, { mirror, each(t, qs, b, w) {
    if (t < .5) return; const a = robotDirs(wood, true), p = personDirs(w, mirror);
    for (const k in a) for (const i of [0, 1]) { const e = deg(a[k][i], p[k][i]); worst = Math.max(worst, e); sum += e; n++ }
  } });
  assert.ok(worst < 12 && sum / n < 1, `worst ${worst.toFixed(1)}, mean ${(sum / n).toFixed(2)} degrees`);
});

test("wood, real limits: its own dance comes back with the same joint angles", () => {
  let worst = 0, sum = 0, n = 0;
  run("dance", { limits: true, each(t, [q], b, w, j) {
    if (t < .5) return; const a = robotDirs(wood, true), p = personDirs(w, false);
    for (const k in a) for (const i of [0, 1]) { const e = deg(a[k][i], p[k][i]); worst = Math.max(worst, e); sum += e; n++ }
    for (const k of ["neck_nod", "neck_tilt"]) assert.ok(Math.abs(q[k] - (j[k] ?? 0)) < 1, `${k} ${q[k]} vs ${j[k]}`);
  } });
  assert.ok(worst < 12 && sum / n < 1, `worst ${worst.toFixed(1)}, mean ${(sum / n).toFixed(2)}`);
});

for (const move of ["squats", "march", "reach"]) test(`bolt, free: forward and back swings are exact (${move})`, () => {
  let worst = 0;
  run(move, { each(t, qs, b, w) {
    if (t < .5) return; const a = robotDirs(bolt, false), p = personDirs(w, false);
    for (const k in a) for (const i of [0, 1]) worst = Math.max(worst, deg(a[k][i], p[k][i]));
  } });
  assert.ok(worst < 22, `worst ${worst.toFixed(1)}`); // the performer holds arms and knees up to 10 degrees outward
});

for (const move in MOVES) for (const mirror of [false, true]) test(`limits are never passed, feet stay on the floor (${move}${mirror ? ", mirrored" : ""})`, () => {
  run(move, { mirror, limits: true, noise: .02, smoothing: .35, each(t, qs) {
    [wood, bolt].forEach((f, i) => {
      for (const [n, a] of Object.entries(qs[i])) { assert.ok(Number.isFinite(a), n); const [lo, hi] = f.joints[n].limit; assert.ok(a >= lo - 1e-6 && a <= hi + 1e-6, `${n} ${a}`) }
      f.root.updateMatrixWorld(true); let low = 1e9; const p = new T.Vector3();
      for (const l of f.links) { const g = l.o.geometry.attributes.position; if (Math.round(t * 30) % 45 === 0) for (let k = 0; k < g.count; k++) low = Math.min(low, p.fromBufferAttribute(g, k).applyMatrix4(l.o.matrixWorld).z) }
      if (low < 1e8) assert.ok(Math.abs(low) < 1.5, `lowest point at ${low} mm`);
    });
  } });
});

for (const limits of [false, true]) test(`noisy tracking does not make joints flip (${limits ? "limits" : "free"})`, () => {
  for (const move in MOVES) for (const mirror of [false, true]) {
    const last = [{}, {}]; let worst = 0, where = "", flips = 0;
    run(move, { mirror, limits, noise: .025, smoothing: .35, each(t, qs) {
      if (t > .5) qs.forEach((q, i) => { for (const n in q) { const d = Math.abs(q[n] - (last[i][n] ?? q[n])); if (d > 60) flips++; if (d > worst) { worst = d; where = `${["wood", "bolt"][i]} ${n} at ${t.toFixed(2)}` } } });
      qs.forEach((q, i) => Object.assign(last[i], q));
    } });
    if (process.env.SHOW) console.log(limits, move, mirror, worst.toFixed(0), where, "flips", flips);
    assert.equal(flips, 0, `${move}: ${where} jumped ${worst.toFixed(0)} degrees in one frame`);
  }
});

test("mirror swaps sides", () => {
  const { world } = person({ shoulder_out_r: 80 }); // the performer's left arm
  for (const [mirror, up, down] of [[false, "arm_r", "arm_l"], [true, "arm_l", "arm_r"]]) {
    const r = new BodyReader(); let b; for (let i = 0; i < 20; i++) b = r.read(world, { mirror, smoothing: 0, dt: DT });
    assert.ok(Math.abs(b.limbs[up].u[0]) > .9); assert.ok(b.limbs[down].u[2] < -.99);
  }
});

test("hidden legs and lost people relax to standing", () => {
  run("squats", { secs: 6, landmarks: w => { for (let i = 23; i < 33; i++) w[i].visibility = .05 }, each(t, [q]) { for (const n of ["hip_r", "knee_r", "hip_l", "knee_l"]) assert.ok(Math.abs(q[n]) < 1) } });
  const r = new BodyReader(), s = new WoodSolver(data.wood.joints); let q;
  for (let i = 0; i < 30; i++) q = s.solve(r.read(person({ shoulder_r: 170, hip_l: 80 }).world, { dt: DT }), false);
  for (let i = 0; i < 60; i++) q = s.solve(r.read(null, { dt: DT }), false);
  assert.ok(Math.abs(q.shoulder_l % 360) < 1 && Math.abs(q.hip_r % 360) < 1, JSON.stringify(q));
});

test("Set upright cancels a phone that leans back", () => {
  const r = new BodyReader(), tilt = 15 * Math.PI / 180, { world } = person({});
  const w = world.map(p => ({ ...p, y: p.y * Math.cos(tilt) - p.z * Math.sin(tilt), z: p.y * Math.sin(tilt) + p.z * Math.cos(tilt) }));
  let b; for (let i = 0; i < 20; i++) b = r.read(w, { smoothing: 0, dt: DT });
  assert.ok(Math.abs(b.z[1]) > .2); r.level(); b = r.read(w, { smoothing: 0, dt: DT });
  assert.ok(b.z[2] > .9999 && b.head.up[2] > .9999);
});

// Landmarks the real tracker gave for two of MediaPipe's public sample photos.
const photos = read("./photos.json"), still = (name, opt) => {
  const w = photos[name].map(([x, y, z, visibility]) => ({ x, y, z, visibility })), r = new BodyReader(), s = new WoodSolver(data.wood.joints); r.clearLevel(CAMERA_LEAN);
  let b, q; for (let i = 0; i < 40; i++) { b = r.read(w, { ...opt, dt: DT }); q = s.solve(b, false) } wood.follow(q, b, 0, 0); return { b, d: robotDirs(wood, true) };
};
for (const mirror of [false, true]) test(`photo: left hand held in front of the belly (${mirror ? "mirrored" : "face to face"})`, () => {
  const { b, d } = still("hand_in_front", { mirror }), [left, right] = mirror ? ["arm_l", "arm_r"] : ["arm_r", "arm_l"], out = mirror ? -1 : 1;
  assert.ok(d[left][1][1] < -.4, "forearm points toward the viewer"); assert.ok(d[left][1][0] * out < -.3, "and across the body");
  assert.ok(d[right][1][0] * out < -.2 && d[right][1][2] < -.5, "the other hand is low and out to the side"); assert.ok(b.z[2] > .99, "stands upright");
});
for (const mirror of [false, true]) test(`photo: sideways lunge (${mirror ? "mirrored" : "face to face"})`, () => {
  const { b, d } = still("lunge", { mirror }), [left, right] = mirror ? ["l", "r"] : ["r", "l"], out = mirror ? -1 : 1;
  assert.ok(d["arm_" + left][0][0] * out > .9 && d["arm_" + right][0][0] * out < -.9, "arms straight out");
  assert.ok(d["leg_" + right][0][0] * out < -.6 && d["leg_" + right][1][2] < -.9, "right knee bent over the foot");
  assert.ok(d["leg_" + left][1][0] * out > .4, "left leg stretched out"); assert.ok(b.z[2] > .99 && Math.abs(b.head.up[0]) < .3, "torso upright, head not tipped");
});

// Next to a real stop the solver gives up a little accuracy so that noise cannot make a joint twitch.
for (const [limits, usual, most] of [[false, 1, 8], [true, 10, 20]]) test(`wood, ${limits ? "limits" : "free"}: any reachable pose is matched once held`, () => {
  let seed = 3; const rnd = (a, b) => { seed = seed * 16807 % 2147483647; return a + (b - a) * seed / 2147483647 }; const J = data.wood.joints, errs = [];
  {
    const s = new WoodSolver(J), r = new BodyReader();
    for (let n = 0; n < 300; n++) {
      const j = {}; for (const k in J) j[k] = rnd(...J[k].limit); const { world } = person(j); let q, b;
      for (let i = 0; i < 25; i++) { b = r.read(world, { mirror: false, smoothing: 0, dt: DT }); q = s.solve(b, limits) }
      wood.follow(q, b, 0, 0); const a = robotDirs(wood, true), p = personDirs(world, false); for (const k in a) for (const i of [0, 1]) errs.push([deg(a[k][i], p[k][i]), k, i, limits]);
    }
  }
  errs.sort((a, b) => b[0] - a[0]); const p99 = errs[Math.floor(errs.length * .01)][0];
  assert.ok(p99 < usual && errs[0][0] < most, `99% within ${p99.toFixed(1)}, worst ${errs.slice(0, 4).map(e => e[0].toFixed(0) + " " + e.slice(1)).join("; ")}`);
});

/** Which way the robot's hands point and its soles face, in the world. */
const ends = s => { wood.root.updateMatrixWorld(true); const d = (n, v) => v3(new T.Vector3(...v).transformDirection(wood.link(n + s).matrixWorld)); return { hand: d("wrist_sway_", [0, 0, -1]), up: d("ankle_sway_", [0, 0, 1]), toe: d("ankle_sway_", [0, -1, 0]) } };
for (const limits of [false, true]) for (const mirror of [false, true]) test(`wrists follow the hands (${limits ? "limits" : "free"}${mirror ? ", mirrored" : ""})`, () => {
  for (const move of ["hands", "wave", "dance"]) { let worst = 0; run(move, { limits, mirror, each(t, qs, b, w) {
    if (t < .5) return; const p = i => [mirror ? -w[i].x : w[i].x, w[i].z, -w[i].y];
    for (const [s, o] of mirror ? [["r", 1], ["l", 0]] : [["r", 0], ["l", 1]]) { const k = [0, 1, 2].map(i => (p(17 + o)[i] + p(19 + o)[i]) / 2); worst = Math.max(worst, deg(ends(s).hand, unit(sub(k, p(15 + o))))) }
  } }); assert.ok(worst < 14, `${move}: worst ${worst.toFixed(1)}`) }
});
test("standing feet stay flat on the floor, even when the body leans", () => {
  for (const move of ["squats", "dance", "jacks"]) for (const limits of [false, true]) { let worst = 0; run(move, { limits, secs: 6, each(t, qs, b, w, j) {
    if (t < .5) return; for (const s of ["r", "l"]) if (b.feet[s].down > .99) worst = Math.max(worst, deg(ends(s).up, [0, 0, 1]));
  } }); assert.ok(worst < (move === "squats" && limits ? 25 : 12), `${move} ${limits}: worst ${worst.toFixed(1)}`) }
});
test("a lifted foot follows the toes", () => {
  for (const toes of [-30, 0, 25]) { const { world } = person({ hip_r: 75, knee_r: 65, toes_r: toes }), r = new BodyReader(), s = new WoodSolver(data.wood.joints); let b, q;
    for (let i = 0; i < 20; i++) { b = r.read(world, { mirror: false, smoothing: 0, dt: DT }); q = s.solve(b, false) } wood.follow(q, b, 0, 0);
    assert.ok(Math.abs(Math.asin(ends("r").toe[2]) * 180 / Math.PI - toes) < 2, `${toes}: ${Math.asin(ends("r").toe[2]) * 180 / Math.PI}`); }
});
