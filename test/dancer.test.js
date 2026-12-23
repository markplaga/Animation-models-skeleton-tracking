// The dancer: her skinned body checked against the performer. Pictures are left out, since node cannot decode them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { BodyReader, sub, unit, dot } from "../src/pose.js";
import { person, MOVES } from "../src/human.js";
import { LifeSolver } from "../src/life.js";
import { loadDancer } from "../src/dancer.js";

globalThis.self ??= globalThis;
const read = f => readFileSync(new URL(f, import.meta.url)), dance = JSON.parse(read("../data/dance.json")), DT = 1 / 30;
class Bare { async loadAsync() {
  const b = read("../data/dancer.glb"), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)); delete g.images; delete g.textures;
  for (const m of g.materials) { delete m.normalTexture; delete m.pbrMetallicRoughness?.baseColorTexture; delete m.pbrMetallicRoughness?.metallicRoughnessTexture; delete m.occlusionTexture; delete m.emissiveTexture }
  let j = Buffer.from(JSON.stringify(g)); j = Buffer.concat([j, Buffer.alloc(-j.length & 3, 32)]); const out = Buffer.concat([b.subarray(0, 20), j, b.subarray(20 + n)]); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(j.length, 12);
  return new GLTFLoader().parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), "");
} }
const fig = await loadDancer({ T, GLTFLoader: Bare, url: "", height: 340 }), a = new T.Vector3(), b = new T.Vector3(), deg = (p, q) => Math.acos(Math.min(1, Math.max(-1, dot(p, q)))) * 180 / Math.PI;
const SEGS = [["upperarm01_", "lowerarm01_", 11, 13], ["lowerarm01_", "wrist_", 13, 15], ["upperleg01_", "lowerleg01_", 23, 25], ["lowerleg01_", "foot_", 25, 27]];
for (const mirror of [false, true]) test(`dancer: limbs match the performer${mirror ? ", mirrored" : ""}, without jumps, feet on the floor`, () => {
  for (const move in MOVES) { const r = new BodyReader(), s = new LifeSolver(); r.clearLevel(0); let last = null, jump = 0, sum = 0, n = 0, worst = 0, who = "", floor = 0;
    for (let f = 0; f < 240; f++) { const w = person(MOVES[move].at(f * DT, dance)).world, body = r.read(w, { mirror, smoothing: 0, dt: DT }), now = []; fig.follow(s.solve(body, true), body, 0, 0);
      const at = i => [mirror ? -w[i].x : w[i].x, w[i].z, -w[i].y]; if (f < 15) continue;
      for (const [from, to, p, q] of SEGS) for (const [S, k] of mirror ? [["L", 1], ["R", 0]] : [["L", 0], ["R", 1]]) { a.setFromMatrixPosition(fig.bones[from + S].matrixWorld); b.setFromMatrixPosition(fig.bones[to + S].matrixWorld).sub(a).normalize(); const v = b.toArray(), e = deg(v, unit(sub(at(q + k), at(p + k)))); now.push(v); sum += e; n++; if (e > worst) { worst = e; who = from + S } }
      if (last) now.forEach((v, i) => jump = Math.max(jump, deg(v, last[i]))); last = now;
      if (f % 12 === 0) { let low = 1e9; for (const m of [fig.meshes.Body, fig.meshes.Unitard]) for (let i = 0; i < m.geometry.attributes.position.count; i += 7) low = Math.min(low, m.getVertexPosition(i, a).applyMatrix4(m.matrixWorld).z); floor = Math.max(floor, Math.abs(low)) } }
    if (process.env.SHOW) console.log(move, mirror, "mean", (sum / n).toFixed(1), "worst", worst.toFixed(0), who, "jump", jump.toFixed(0), "floor", floor.toFixed(1));
    assert.ok(sum / n < 6 && worst < 30, `${move}: mean ${sum / n}, worst ${worst} ${who}`); assert.ok(jump < 60, `${move} jumped ${jump}`); assert.ok(floor < 6, `${move} floor ${floor}`) }
});
