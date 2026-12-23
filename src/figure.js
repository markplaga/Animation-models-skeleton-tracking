// Loads a robot from data/robots.json and moves it. The loader comes from reference/robot-dance.html.
import * as T from "../vendor/three/three.module.min.js";
import { grain, surface } from "./looks.js";

const rad = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z);
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const ply = surface(grain(new T.MeshPhysicalMaterial({ vertexColors: true, flatShading: true, roughness: .68, side: T.DoubleSide, envMapIntensity: .42 })), { envMapIntensity: .62, roughness: .5, clearcoat: .22, clearcoatRoughness: .4 });

export function loadFigure(r) {
  const root = new T.Group(), links = {}, col = new T.Color(), side = new T.Color("#74502f"), v = V(), m = new T.Matrix4();
  const P = r.parts.map(p => ({ ...p, v: new Int16Array(bytes(p.v)), i: new Uint16Array(bytes(p.i)) }));
  // The wood robot's display stand would swing around with its body, so it is left out.
  for (const b of r.bodies) if (!b.id.startsWith("stand.")) (links[b.j.join()] ??= { j: b.j, b: [] }).b.push(b);
  const list = Object.values(links).map(l => {
    const pos = [], color = [], sheet = [], idx = [];
    l.b.forEach((b, n) => {
      const p = P[b.part], wood = p.c === "#e6cd9f" ? 1 : 0; m.set(...b.m.flat(), 0, 0, 0, 1); let end = 0;
      // `paint` lists [triangles, color, kind]; without it a part has painted faces and charred edges.
      const groups = p.paint ?? [[p.face, p.c, wood], [p.i.length / 3 - p.face, null, -1]];
      for (const [count, tone, kind] of groups) {
        const from = end, to = end += count * 3; if (from === to) continue; const map = new Map(), c = tone ? col.set(tone) : side;
        for (let k = from; k < to; k++) {
          let e = map.get(p.i[k]);
          if (e === undefined) { e = pos.length / 3; map.set(p.i[k], e); const a = p.i[k] * 3; v.set(p.v[a] / 50, p.v[a + 1] / 50, p.v[a + 2] / 50); sheet.push(v.x + n * 13, v.y, v.z, kind); v.applyMatrix4(m); pos.push(v.x, v.y, v.z); color.push(c.r, c.g, c.b) }
          idx.push(e);
        }
      }
    });
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(color, 3)); g.setAttribute("sheet", new T.Float32BufferAttribute(sheet, 4)); g.setIndex(idx);
    const o = new T.Mesh(g, ply); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.frustumCulled = false; root.add(o);
    return { o, j: l.j, tips: outermost(pos) };
  });
  const J = Object.fromEntries(Object.entries(r.joints).map(([k, j]) => [k, { ax: V(...j.axis), to: new T.Matrix4().makeTranslation(...j.at), fro: new T.Matrix4().makeTranslation(...j.at.map(x => -x)) }]));
  const hip = V(0, 0, r.hip ?? r.joints.hip_r.at[2]), spin = new T.Matrix4(), look = new T.Matrix4(), want = new T.Quaternion(), upright = new T.Quaternion(), shown = {}, p = V();

  const fig = {
    root, joints: r.joints, links: list, shown, x: 0, y: 0, z: 0,
    link: n => list.find(l => l.j.at(-1) === n).o,
    /** Put every link where the joint angles (degrees) say. */
    pose(q) {
      for (const l of list) { const M = l.o.matrix.identity(); for (const k of l.j) { const j = J[k]; M.multiply(j.to).multiply(spin.makeRotationAxis(j.ax, (q[k] || 0) * rad)).multiply(j.fro) } l.o.matrixWorldNeedsUpdate = true }
    },
    /** Turn about the hips and stand the lowest point on the floor. */
    plant() {
      let low = 1e9; for (const l of list) for (const t of l.tips) low = Math.min(low, p.copy(t).applyMatrix4(l.o.matrix).applyQuaternion(root.quaternion).z);
      const h = p.copy(hip).applyQuaternion(root.quaternion); root.position.set(fig.x - h.x, fig.y - h.y, fig.z - low);
    },
    /** Glide from the pose on screen to the new one. dt = 0 jumps straight there. */
    follow(q, body, dt, smoothing) {
      const k = dt ? 1 - Math.exp(-dt * (45 - 30 * smoothing)) : 1, most = dt ? 900 * dt : 1e9;
      for (const n in q) { let a = shown[n] ?? q[n]; a += 360 * Math.round((q[n] - a) / 360); shown[n] = a + Math.max(-most, Math.min(most, (q[n] - a) * k)) }
      want.setFromRotationMatrix(look.makeBasis(V(...body.x), V(...body.y), V(...body.z)));
      root.quaternion.slerp(upright.identity().slerp(want, body.seen), k);
      fig.pose(shown); fig.plant();
    }
  };
  return fig;
}

/** The outermost points of a link: enough to find what touches the floor in any pose. */
export function outermost(pos) {
  const keep = new Map();
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
    if (!a && !b && !c) continue; let best = -1e9, at = 0;
    for (let i = 0; i < pos.length; i += 3) { const d = pos[i] * a + pos[i + 1] * b + pos[i + 2] * c; if (d > best) { best = d; at = i } }
    keep.set(at, V(pos[at], pos[at + 1], pos[at + 2]));
  }
  return [...keep.values()];
}
