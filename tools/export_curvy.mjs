// Turns the curvy plywood robot's CAD (a 3D Builds design) into data/curvy.json.
// node tools/export_curvy.mjs MESHES JOINTS.json PROJECT, run where `npm i meshoptimizer` was done.
// MESHES: one STL per right-side and middle body, in the part's own axes. JOINTS.json: each body's placement with all joints at zero.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { MeshoptSimplifier: S } = createRequire(process.cwd() + "/")("meshoptimizer"); await S.ready;
const [meshes, joints, project] = process.argv.slice(2), J = JSON.parse(readFileSync(joints)), text = f => readFileSync(`${project}/${f}.txt`, "utf8");
const uses = s => Object.fromEntries([...s.matchAll(/use (\w+) = \w+\("([\w.]+)"/g)].map(m => [m[1], m[2]])), main = uses(text("main.asm"));
const TONE = { "#e8cfa0": "#e6cd9f", "#2f9e98": "#2f918c", "#e8694c": "#e2674a", "#efb63f": "#e9b23c", "#c3c8cf": "#b9bec6" }, WOOD = "#e6cd9f", EDGE = "#74502f"; // the app's palette

function load(body) {
  const b = readFileSync(`${meshes}/${body}.stl`), n = b.readUInt32LE(80), at = new Map(), p = [], i = [];
  for (let t = 0; t < n; t++) { const k = []; for (let v = 0; v < 3; v++) { const c = [0, 4, 8].map(o => b.readFloatLE(84 + t * 50 + 12 + v * 12 + o)), id = c.map(x => Math.round(x * 500)).join(); let e = at.get(id); if (e === undefined) { e = p.length / 3; at.set(id, e); p.push(...c) } k.push(e) } if (k[0] !== k[1] && k[1] !== k[2] && k[0] !== k[2]) i.push(...k) }
  return { p: new Float32Array(p), i: new Uint32Array(i) };
}
/** What is painted at a pocket floor of the face or the chest panel: across, up, depth. */
function pocket(file, x, z, d) {
  if (file === "chest_panel.part") return "#e2674a"; if (file !== "face.part") return null; const ax = Math.abs(x);
  if (d > .55) return "#3a2a24"; if (d > .42) return z < 453 ? "#e2674a" : z < 461 ? "#9a6a48" : z > 475 ? "#9a4a34" : Math.hypot(ax - 9, z - 468) < 3.6 && d < .475 ? "#2f918c" : "#4a3026";
  if (((ax - 9.2) / 5.6) ** 2 + ((z - 468) / 4.3) ** 2 < 1) return "#fffaf0"; return ax < 16.3 && z < 460.5 && z > 454.7 ? "#eda385" : "#e2674a";
}
const parts = [], known = new Map(), before = { n: 0 }, after = { n: 0 };
function part(body) {
  const [link, use] = body.split("."), file = uses(text(main[link]))[use], src = text(file), { p, i } = load(body), steel = /screw|nut|washer/.test(file);
  const key = Buffer.from(p.buffer).toString("base64"); if (known.has(key)) return known.get(key);
  const [id] = S.simplify(i, p, 3, 0, file === "face.part" ? .035 : steel ? .16 : .1, ["ErrorAbsolute"]);
  // Lay the plate flat: thickness along z, its longer side along y, so that the wood grain and ply layers come out right.
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const k of id) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[k * 3 + a]); hi[a] = Math.max(hi[a], p[k * 3 + a]) }
  const size = hi.map((h, a) => h - lo[a]), th = [0, 1, 2].find(a => Math.abs(size[a] - 3.175) < .02) ?? 2, [u, v] = [(th + 1) % 3, (th + 2) % 3], turn = size[u] > size[v], ax = turn ? [v, u, th] : [u, v, th], sg = turn ? [-1, 1, 1] : [1, 1, 1], mid = lo.map((l, a) => (l + hi[a]) / 2);
  const C = TONE[/\n  color "(#\w+)"/.exec(src)[1]] ?? /\n  color "(#\w+)"/.exec(src)[1], charred = /color plate\.sides/.test(src), groups = new Map(), n = [0, 0, 0];
  for (let t = 0; t < id.length; t += 3) {
    const q = [0, 1, 2].map(k => [0, 1, 2].map(a => p[id[t + k] * 3 + a])), e = q[1].map((x, a) => x - q[0][a]), f = q[2].map((x, a) => x - q[0][a]);
    n[0] = e[1] * f[2] - e[2] * f[1]; n[1] = e[2] * f[0] - e[0] * f[2]; n[2] = e[0] * f[1] - e[1] * f[0]; const L = Math.hypot(...n); if (L < 1e-7) continue;
    let c = C, kind = C === WOOD ? 1 : 0;
    if (!steel) { if (Math.abs(n[th]) / L < .7) { if (charred) { c = EDGE; kind = -1 } } else { const m = q[0].map((_, a) => (q[0][a] + q[1][a] + q[2][a]) / 3), d = m[1] - lo[1]; if (th === 1 && d > .2 && d < .8) { const paint = pocket(file, m[0], m[2], d); if (paint) { c = paint; kind = 0 } } } }
    const g = c + kind; if (!groups.has(g)) groups.set(g, { c, kind, i: [] }); groups.get(g).i.push(id[t], id[t + 1], id[t + 2]);
  }
  const at = new Map(), pos = [], idx = [], paint = [];
  for (const { c, kind, i } of groups.values()) { paint.push([i.length / 3, c, kind]); for (const k of i) { let e = at.get(k); if (e === undefined) { e = pos.length / 3; at.set(k, e); pos.push(...ax.map((a, j) => Math.round(sg[j] * (p[k * 3 + a] - mid[a]) * 50))) } idx.push(e) } }
  const b64 = a => Buffer.from(a.buffer).toString("base64"), out = { at: parts.length, ax, sg, mid, was: i.length / 3, tris: idx.length / 3 };
  parts.push({ v: b64(new Int16Array(pos)), i: b64(new Uint16Array(idx)), c: C, paint }); known.set(key, out); return out;
}

// Her hips lean and turn on their own; three made-up joints at the hips carry that.
const HIP = 269, own = { pelvis_turn: [0, 0, 1], pelvis_nod: [1, 0, 0], pelvis_lean: [0, 1, 0] }, chain = { pelvis: Object.keys(own) };
const out = { joints: Object.fromEntries(Object.entries(own).map(([k, axis]) => [k, { axis, at: [0, 0, HIP] }])), hip: HIP, parts, bodies: [] };
for (const j of J.joints) { chain[j.child] = [...chain[j.parent], j.name]; out.joints[j.name] = { axis: j.axis, at: j.pivot, limit: j.limit } }
const r6 = x => +x.toFixed(6);
for (const b of J.bodies) {
  const p = part(b.body.replace("_l.", "_r.")), m = b.m0.map(r => [...p.ax.map((a, j) => r6(r[a] * p.sg[j])), r6(r[3] + r[0] * p.mid[0] + r[1] * p.mid[1] + r[2] * p.mid[2])]);
  before.n += p.was; after.n += p.tris; out.bodies.push({ id: b.body, part: p.at, m, j: chain[b.link] });
}
writeFileSync(new URL("../data/curvy.json", import.meta.url), JSON.stringify(out));
console.log(`${out.bodies.length} bodies, ${parts.length} different parts, ${before.n} -> ${after.n} triangles`);
