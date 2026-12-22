// Simulated cameras around the demo performer, with the faults a real one has: guessed depth, noise,
// hidden limbs, late delivery. The blended skeleton must beat the single camera.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Fusion } from "../src/fuse.js";
import { person, MOVES } from "../src/human.js";
const dance = JSON.parse(readFileSync(new URL("../data/dance.json", import.meta.url))), R = Math.PI / 180;

function camera(seed, yaw, pitch, { depth = .7, noise = .012, hide = null } = {}) {
  let s = seed; const rnd = () => { s = s * 16807 % 2147483647; return s / 2147483647 - .5 }, drift = Array.from({ length: 33 }, () => 0);
  return (w, t) => w.map((p, i) => { // turn the person as this camera sees them, then spoil it
    let x = p.x * Math.cos(yaw * R) - p.z * Math.sin(yaw * R), z = p.x * Math.sin(yaw * R) + p.z * Math.cos(yaw * R), y = p.y;
    [y, z] = [y * Math.cos(pitch * R) - z * Math.sin(pitch * R), y * Math.sin(pitch * R) + z * Math.cos(pitch * R)];
    drift[i] = drift[i] * .97 + rnd() * .03; const gone = hide?.(i, t);
    return { x: x + rnd() * noise + (gone ? .2 : 0), y: y + rnd() * noise + (gone ? .2 : 0), z: z * depth + drift[i] + rnd() * noise * 2 + (gone ? .2 : 0), // a hidden limb is guessed wrong every way
      visibility: gone ? .1 : .97 };
  });
}
const err = (a, b, set = [13, 14, 15, 16, 25, 26, 27, 28]) => Math.sqrt(set.reduce((s, i) => s + (a[i].x - b[i].x) ** 2 + (a[i].y - b[i].y) ** 2 + (a[i].z - b[i].z) ** 2, 0) / set.length);
function play(move, cams, { secs = 14, warm = 5, late = [0, 120, 160], cut = null, set } = {}) {
  const f = new Fusion(), q = []; let one = 0, all = 0, n = 0, jump = 0, last;
  for (let k = 0; k < secs * 30; k++) {
    const t = k * 1000 / 30, { world } = person(MOVES[move].at(t / 1000, dance));
    cams.forEach((c, i) => q.push({ due: t + late[i], t: t - i * 9, id: "c" + i, w: c(person(MOVES[move].at((t - i * 9) / 1000, dance)).world, t) }));
    let mine; for (const m of q.filter(m => m.due <= t + .01)) if (!cut?.(m.id, t)) { f.add(m.id, m.t, m.w); if (m.id === "c0") mine = m.w } for (let i = q.length; i--;) if (q[i].due <= t + .01) q.splice(i, 1);
    const got = f.read(t); if (t > warm * 1000 && got) { if (mine) one += err(mine, world, set); all += err(got, world, set); n++; if (last) jump = Math.max(jump, err(got, last)) } last = got;
  }
  return { one: one / n, all: all / n, n, f, jump };
}
for (const yaw of [75, -60, 180]) test(`a helper at ${yaw} degrees is found on its own`, () => {
  const { f } = play("dance", [camera(3, 0, 0, { depth: 1 }), camera(5, yaw, 12, { depth: 1 })]), v = f.views.get("c1"); assert.equal(f.status("c1", 14000), "good");
  const got = Math.atan2(v.R[1][0], v.R[0][0]) / R; assert.ok(Math.abs(Math.atan2(Math.sin((Math.abs(got) - Math.abs(yaw)) * R), Math.cos((Math.abs(got) - Math.abs(yaw)) * R))) / R < 4, `found ${got}`);
});
test("two and three cameras beat one, even when the helpers are late", () => {
  for (const move of ["dance", "squats", "march", "flow", "turn", "jacks"]) {
    const two = play(move, [camera(3, 0, 0), camera(5, 80, 8)]), three = play(move, [camera(3, 0, 0), camera(5, 80, 8), camera(9, -110, 5)]);
    if (process.env.SHOW) console.log(move.padEnd(8), "cm: one", (two.one * 100).toFixed(1), "two", (two.all * 100).toFixed(1), "three", (three.all * 100).toFixed(1), "lineup", two.f.views.get("c1").err.toFixed(3));
    assert.ok(two.all < two.one * .8 && three.all < three.one * .8, `${move}: ${two.one} ${two.all} ${three.all}`);
  }
});
test("a hidden arm is filled in by the camera that sees it", () => {
  const { one, all } = play("dance", [camera(3, 0, 0, { hide: i => [13, 15, 17, 19].includes(i) }), camera(5, 80, 8)], { set: [13, 15] }); if (process.env.SHOW) console.log("hidden", one, all); assert.ok(all < one * .6, `${one} ${all}`);
});
test("helpers that stop, and a main camera that loses you, do not stop the tracking or make it jump", () => {
  const a = play("squats", [camera(3, 0, 0), camera(5, 80, 8)], { cut: (id, t) => id === "c1" && t > 8000 }); assert.ok(a.n > 260 && a.jump < .15, JSON.stringify([a.n, a.jump]));
  const b = play("squats", [camera(3, 0, 0), camera(5, 80, 8)], { cut: (id, t) => id === "c0" && t > 8000 }); assert.ok(b.n > 260 && b.all < .15 && b.jump < .2, JSON.stringify([b.n, b.all, b.jump]));
});
test("a camera that is moved lines itself up again", () => {
  const near = camera(5, 80, 8), moved = camera(6, 20, 8), { f, all } = play("dance", [camera(3, 0, 0), (w, t) => (t < 7000 ? near : moved)(w, t)], { secs: 22, warm: 15 }); assert.equal(f.status("c1", 22000), "good"); assert.ok(all < .12, all);
});
test("one camera alone passes through unchanged", () => {
  const f = new Fusion(-.15), { world } = person({ shoulder_r: 50 }); f.add("c0", 0, world); assert.ok(err(f.read(10), world) < 1e-9);
});
test("slow cameras still line up while you hold a pose", () => {
  const f = new Fusion(), a = camera(3, 0, 0), b = camera(5, 80, 8), w = person({ shoulder_r: 50, elbow_l: 40 }).world; let gone = 0;
  for (let k = 0; k < 40; k++) { f.add("c0", k * 650, a(w, 0)); f.add("c1", k * 650 + 300, b(w, 0)); if (!f.read(k * 650 + 640) && k > 1) gone++ } assert.equal(f.status("c1", 40 * 650 - 300), "good"); assert.equal(gone, 0);
});
