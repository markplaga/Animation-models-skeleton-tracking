import test from "node:test";
import assert from "node:assert/strict";
import { BodyReader } from "../src/pose.js";
import { person, GREETINGS } from "../src/human.js";
import { LifeSolver } from "../src/life.js";
test("greetings start and end at rest, and move without jumps", () => {
  for (const [name, g] of Object.entries(GREETINGS)) {
    const r = new BodyReader(), s = new LifeSolver(); r.clearLevel(0); let last;
    for (let t = 0; t <= g.secs; t += 1 / 60) {
      const b = r.read(person(g.at(t)).world, { mirror: false, smoothing: .1, dt: 1 / 60 }), q = s.solve(b, true);
      if (last) for (const n in q) assert.ok(last[n].angleTo(q[n]) < .5, `${name} ${n} jumped at ${t.toFixed(2)}`); last = q;
    }
    for (const t of [0, g.secs]) for (const [n, v] of Object.entries(g.at(t))) assert.ok(Math.abs(v) < 16, `${name} ${n} is ${v} at ${t}`);
  }
});
