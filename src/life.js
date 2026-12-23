// The lifelike robot: a woman's proportions and ball joints with a person's range of motion.
// Unlike the plywood robots she is not from CAD: every part is shaped here, in mm, front facing -Y.
import * as T from "../vendor/three/three.module.min.js";
import { add, sub, mul, dot, cross, unit } from "./pose.js";
import { outermost } from "./figure.js";
import { grain, surface } from "./looks.js";

const RAD = Math.PI / 180, DEG = 180 / Math.PI, V = (x, y, z) => new T.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const step = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }, mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const NONE = new T.Quaternion();

// ---- skeleton: each link turns about `at`, given in its parent's frame
export const HIP = 17, THIGH = 84, SHIN = 84, SHOULDER = 34, UPPER = 62, FORE = 52;
const BONES = { pelvis: [null, 0, 0, 0], chest: ["pelvis", 0, 0, 28], neck: ["chest", 0, 1, 74], head: ["neck", 0, 0, 13] };
for (const [s, k] of [["r", 1], ["l", -1]]) Object.assign(BONES, {
  ["upper_" + s]: ["chest", SHOULDER * k, 0, 61.5], ["fore_" + s]: ["upper_" + s, 0, 0, -UPPER], ["hand_" + s]: ["fore_" + s, 0, 0, -FORE],
  ["thigh_" + s]: ["pelvis", HIP * k, 0, 0], ["shin_" + s]: ["thigh_" + s, 0, 0, -THIGH], ["foot_" + s]: ["shin_" + s, 0, 0, -SHIN]
});

// ---- solver: body directions in, each link's turn relative to its parent out
/** Rotation whose x axis is `x` and whose z axis is as close to `z` as possible. */
const frame = (x, z) => { x = unit(x) ?? [1, 0, 0]; z = unit(sub(z, mul(x, dot(z, x)))) ?? [0, 0, 1]; const y = cross(z, x); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(V(...x), V(...y), V(...z))) };
/** Rotation whose z axis is `z` and whose -y axis (front) is as close to `front` as possible. */
const facing = (z, front) => { const f = unit(sub(front, mul(z, dot(front, z)))) ?? [0, -1, 0], y = mul(f, -1); return frame(cross(y, z), z) };
const spin = (axis, deg) => new T.Quaternion().setFromAxisAngle(axis, deg * RAD), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const into = (q, v) => V(...v).applyQuaternion(q.clone().conjugate()).toArray(), out = (q, v) => V(...v).applyQuaternion(q).toArray();
const rel = (parent, child) => parent.clone().conjugate().multiply(child), fade = (rest, q, w) => rest.clone().slerp(q, w);
/** Limit a ball joint: how far it tips, and how far it twists about its own length. */
function socket(q, tip, twist) {
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const tw = new T.Quaternion(0, 0, q.z, q.w); if (tw.lengthSq() < 1e-9) return q; tw.normalize();
  const sw = q.clone().multiply(tw.clone().conjugate()), a = 2 * Math.acos(clamp(Math.abs(sw.w), 0, 1)) * DEG, b = 2 * Math.atan2(tw.z, tw.w) * DEG;
  return (a > tip ? NONE.clone().slerp(sw, tip / a) : sw).multiply(spin(Z, clamp(b > 180 ? b - 360 : b, -twist, twist)));
}
/** Keep a limb direction within `deg` of the middle of its reach. */
function cone(d, middle, deg) { const c = unit(middle), a = Math.acos(clamp(dot(d, c), -1, 1)) * DEG; if (a <= deg) return d; const o = unit(sub(d, mul(c, dot(d, c)))) ?? [0, 0, 1]; return add(mul(c, Math.cos(deg * RAD)), mul(o, Math.sin(deg * RAD))) }

export const RANGE = { elbow: 150, knee: 150, wrist: 75, wristSide: 28, forearm: 90, waist: 35, waistTwist: 45, neck: 50, neckTwist: 80, ankle: 45, ankleTwist: 35 };
export class LifeSolver {
  constructor() { this.bend = {}; this.roll = {} }
  solve(body, limits) {
    const q = {}, W = {}, level = unit([body.x[2] * body.seen, body.y[2] * body.seen, 1 - body.seen + body.z[2] * body.seen]) ?? [0, 0, 1];
    // Hips and shoulders are followed separately, so the waist twists and leans. The hips stay a bit more upright than the back.
    W.pelvis = frame(mix([1, 0, 0], body.hipX, .75 * body.wl), mix([0, 0, 1], level, .25 * body.wl));
    W.chest = frame(body.shX, [0, 0, 1]); q.waist = rel(W.pelvis, W.chest); if (limits) q.waist = socket(q.waist, RANGE.waist, RANGE.waistTwist);
    q.pelvis = W.pelvis; q.chest = q.waist; delete q.waist; W.chest = W.pelvis.clone().multiply(q.chest);

    let head = rel(W.chest, frame(body.headX, body.head.up)); if (limits) head = socket(head, RANGE.neck, RANGE.neckTwist);
    head = fade(NONE, head, body.head.w); q.neck = NONE.clone().slerp(head, .4); q.head = rel(q.neck, head);

    for (const [s, k] of [["r", 1], ["l", -1]]) {
      // Arm. The way the elbow bends tells how the upper arm is rolled.
      const arm = body.limbs["arm_" + s]; let u = into(W.chest, arm.u), f = into(W.chest, arm.f);
      if (limits) u = cone(u, [.5 * k, -.6, -.1], 130);
      let up = this.#limb("arm_" + s, u, f, [0, -1, 0], 1);
      const e = clamp(Math.acos(clamp(dot(u, f), -1, 1)) * DEG, 0, limits ? RANGE.elbow : 175);
      q["upper_" + s] = fade(spin(Y, -7 * k), up, arm.wu);
      // Mostly a hinge; its ball takes up what is left while the upper arm is still rolling into line.
      const g = into(up, f), side0 = unit([g[0], g[1], 0]) ?? [0, -1, 0], fold = new T.Quaternion().setFromAxisAngle(V(side0[1], -side0[0], 0), e * RAD), el = fade(spin(X, -14), fold, arm.wf);
      // The line across the knuckles turns the forearm: thumbs point forward at rest.
      const hand = body.hands[s], fw = W.chest.clone().multiply(q["upper_" + s]).multiply(el), side = into(fw, hand.side), sure = step(Math.hypot(side[0], side[1]), .25, .7) * hand.w;
      const was = this.roll[s] ?? 0; let r = Math.atan2(side[0], -side[1]) * DEG; r += 360 * Math.round((was - r) / 360); r = clamp(r, -(limits ? RANGE.forearm : 150), limits ? RANGE.forearm : 150);
      this.roll[s] = was + clamp((r - was) * .5 * sure, -25, 25); if (hand.w < .05) this.roll[s] *= .9;
      q["fore_" + s] = el.multiply(spin(Z, this.roll[s])); fw.multiply(spin(Z, this.roll[s]));
      const d = into(fw, hand.d), hard = Math.hypot(d[1], d[2]), bendIn = Math.asin(clamp(d[0], -1, 1)) * DEG, dev = Math.atan2(-d[1], -d[2]) * DEG * step(hard, .1, .4);
      q["hand_" + s] = fade(NONE, spin(X, -clamp(dev, -RANGE.wristSide, RANGE.wristSide)).multiply(spin(Y, -clamp(bendIn, -RANGE.wrist, RANGE.wrist))), hand.w);

      // Leg. A straight leg gives no bend to read, so its roll comes from where the foot points.
      const leg = body.limbs["leg_" + s], foot = body.feet[s], toes = mix([0, -1, 0], into(W.pelvis, foot.d), foot.w); u = into(W.pelvis, leg.u); f = into(W.pelvis, leg.f);
      if (limits) u = cone(u, [.2 * k, -.55, -.8], 84);
      up = this.#limb("leg_" + s, u, f, toes, -1); const bent = into(up, f), kn = clamp(Math.atan2(bent[1], -bent[2]) * DEG, 0, limits ? RANGE.knee : 175);
      q["thigh_" + s] = fade(NONE, up, leg.wu); q["shin_" + s] = fade(NONE, spin(X, kn), leg.wf);
      // Foot: heading and toe lift are seen; level on the ground, in line with the shin in the air.
      const sh = W.pelvis.clone().multiply(q["thigh_" + s]).multiply(q["shin_" + s]), front = unit(mix(out(sh, [0, -1, 0]), foot.d, foot.w)) ?? [0, -1, 0], ref = mix(out(sh, [0, 0, 1]), level, foot.down);
      const sole = unit(sub(ref, mul(front, dot(ref, front)))) ?? level, z = unit(mix(level, sole, foot.w)) ?? level, a = rel(sh, facing(z, front));
      q["foot_" + s] = socket(a, limits ? RANGE.ankle : 75, limits ? RANGE.ankleTwist : 70);
    }
    return q;
  }
  /** Turn of an upper arm or thigh. way: elbows bend to the front (1), knees to the back (-1). */
  #limb(n, u, f, front, way) {
    const p = mul(sub(f, mul(u, dot(u, f))), way), flat = d => unit(sub(d, mul(u, dot(d, u)))), hint = flat(V(front[0], front[1], 0).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 0, -1), V(...u))).toArray()); // the standing front, swung along with the limb
   
    let was = flat(this.bend[n] ?? front) ?? hint ?? [0, -1, 0]; const bend = Math.hypot(...p);
    if (hint) was = unit(mix(was, hint, way < 0 ? .3 : .04)) ?? was;
    // A knee cannot fold forward: a small bend the wrong way is noise.
    const real = step(bend, .15, .45) * (way < 0 && hint ? step(dot(p, hint) / (bend || 1), -.2, .3) : 1), turnBy = clamp(Math.atan2(dot(cross(was, p), u), dot(was, p)) * DEG * real, -30, 30);
    // At most 30 degrees of roll a frame, so an elbow passing through straight does not whip the arm around.
    const to = V(...was).applyAxisAngle(V(...u), turnBy * RAD).toArray();
    this.bend[n] = to; return facing(mul(u, -1), to);
  }
}

// ---- shapes
const C = { wood: "#e6cd9f", teal: "#2f918c", coral: "#e2674a", gold: "#e9b23c", hair: "#a8432c", dark: "#3b2a22", steel: "#8b9096", white: "#fff6e6", seam: "#74502f" };
class Shape { // collects parts of one link into one mesh
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.i = [] }
  /**
   * A smooth hull through rings [z, half width, front depth, back depth, color, center x, center y].
   * round: how far each end domes out. m: where it goes.
   */
  hull(rings, { m = null, round = [.6, .6], square = 2.2, around = 36, fine = 5 } = {}) {
    let R = rings.map(([z, x, f, b = f, c, cx = 0, cy = 0]) => ({ v: [z, x, f, b, cx, cy], c })), col = C.wood; for (const r of R) r.c = col = r.c ?? col;
    const smooth = []; for (let k = 0; k < R.length - 1; k++) {
      const a = R[Math.max(0, k - 1)].v, b = R[k].v, c = R[k + 1].v, d = R[Math.min(R.length - 1, k + 2)].v;
      for (let j = 0; j < fine; j++) { const t = j / fine; smooth.push({ v: b.map((_, i) => .5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3)), c: R[k].c }) }
    } smooth.push(R.at(-1));
    const dome = (r, sign, k) => [1, .93, .8, .6, .35, .02].map((w, i) => ({ v: [r.v[0] + sign * k * Math.min(r.v[1], r.v[2]) * Math.sqrt(1 - w * w), r.v[1] * w, r.v[2] * w, r.v[3] * w, r.v[4], r.v[5]], c: r.c })).slice(1);
    const down = R[0].v[0] < R.at(-1).v[0] ? -1 : 1; R = [...dome(R[0], down, round[0]).reverse(), ...smooth, ...dome(R.at(-1), -down, round[1])];
    const pt = (r, a) => { const c = Math.cos(a), s = Math.sin(a), e = 2 / square, y = Math.sign(s) * Math.abs(s) ** e; return V(r.v[4] + r.v[1] * Math.sign(c) * Math.abs(c) ** e, r.v[5] + y * (s < 0 ? r.v[2] : r.v[3]), r.v[0]) };
    const G = R.map(r => Array.from({ length: around }, (_, k) => pt(r, k / around * 2 * Math.PI))), base = [], turnN = m && new T.Matrix3().getNormalMatrix(m), flip = down > 0 ? -1 : 1;
    const row = (k, c) => { const at = this.p.length / 3; for (let a = 0; a < around; a++) {
      const n = G[k][(a + 1) % around].clone().sub(G[k][(a + around - 1) % around]).cross(G[Math.min(k + 1, G.length - 1)][a].clone().sub(G[Math.max(k - 1, 0)][a])).multiplyScalar(flip), p = G[k][a].clone(); if (n.lengthSq() < 1e-9) n.set(0, 0, k ? -down : down); n.normalize();
      const o = p.clone(); if (m) { p.applyMatrix4(m); n.applyMatrix3(turnN).normalize() } this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); const l = new T.Color(c); this.c.push(l.r, l.g, l.b); this.s.push(o.x + 7, o.y * 2, o.z, c === C.wood ? 1 : 0);
    } return at };
    for (let k = 0; k < G.length - 1; k++) { const a = row(k, R[k].c), b = row(k + 1, R[k].c); for (let j = 0; j < around; j++) { const n = (j + 1) % around; if (down > 0) this.i.push(a + j, b + n, a + n, a + j, b + j, b + n); else this.i.push(a + j, a + n, b + n, a + j, b + n, b + j) } }
    return this;
  }
  ball(r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) { return this.mesh(new T.SphereGeometry(r, 28, 18), c, new T.Matrix4().makeTranslation(x, y, z).scale(V(sx, sy, sz))) }
  mesh(g, c, m, kind = 0) { // kind 3 = eye, so that it can blink
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); if (m) g.applyMatrix4(m); const at = this.p.length / 3, l = new T.Color(c), P = g.attributes.position;
    this.p.push(...P.array); this.n.push(...g.attributes.normal.array); for (let k = 0; k < P.count; k++) { this.c.push(l.r, l.g, l.b); this.s.push(P.getX(k), P.getY(k), P.getZ(k), kind) } for (const k of g.index.array) this.i.push(at + k); return this;
  }
  build(mat) {
    const g = new T.BufferGeometry(); for (const [n, a, k] of [["position", this.p, 3], ["normal", this.n, 3], ["color", this.c, 3], ["sheet", this.s, 4]]) g.setAttribute(n, new T.Float32BufferAttribute(a, k)); g.setIndex(this.i);
    const o = new T.Mesh(g, mat); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o;
  }
}
const place = (x, y, z, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(1, 1, 1));
const tube = (pts, r, c, s) => s.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p))), 16, r, 8), c);

function shapes() {
  const S = Object.fromEntries(Object.keys(BONES).map(n => [n, new Shape()])), M = Object.fromEntries(Object.keys(BONES).map(n => [n, new Shape()]));
  S.pelvis.hull([[-13, 13, 11, 12, C.teal], [-6, 23, 15, 17], [1, 28.5, 16.5, 19.5], [8, 28, 16, 18.5], [14, 24, 14.5, 15.5], [16, 22.8, 14, 14.7, C.gold], [18.5, 21.5, 13.4, 13.8]], { round: [.5, .25] });
  for (let k = 0; k < 5; k++) M.pelvis.hull([[20 + k * 3.2, 17.6 - Math.sin(k / 4 * Math.PI) * 1.2, 11.6, 11.6, C.steel], [21.6 + k * 3.2, 17.6 - Math.sin(k / 4 * Math.PI) * 1.2, 11.6]], { round: [.12, .12], fine: 1 }); // flexible waist
  M.chest.ball(13, C.steel, 0, 0, 4, 1.25, .85, .7);
  S.chest.hull([[8, 19.3, 13, 12.8, C.teal], [15, 21.5, 14.5, 13.6], [25, 25, 18.2, 14.8], [33, 27, 19.8, 15.8], [41, 28, 18.2, 16.4], [50, 28.6, 15, 16.2], [54, 28.2, 14, 15.8, C.gold], [55.5, 27.8, 13.7, 15.6, C.wood], [62, 26.4, 12, 13.8], [67, 20.5, 10.4, 11.8], [70.5, 12.5, 8.8, 9.8], [74, 8, 7.4, 8]], { round: [.25, .3] });
  { // heart badge, over the heart
    const h = new T.Shape(); h.moveTo(0, -4.4); h.bezierCurveTo(-7, .4, -4.6, 4.8, -2, 4.2); h.bezierCurveTo(-.8, 3.9, 0, 2.6, 0, 2.2); h.bezierCurveTo(0, 2.6, .8, 3.9, 2, 4.2); h.bezierCurveTo(4.6, 4.8, 7, .4, 0, -4.4);
    S.chest.mesh(new T.ExtrudeGeometry(h, { depth: 1.6, bevelSize: .4, bevelThickness: .4, bevelSegments: 2, curveSegments: 10 }), C.coral, place(11, -15.8, 47, Math.PI / 2 - .42, .3, 0));
  }
  M.neck.hull([[-6, 7, 7, 7, C.steel], [2, 5.6, 5.6], [11, 5.4, 5.4]], { round: [.1, .1] }); for (const z of [0, 4, 8]) M.neck.mesh(new T.TorusGeometry(5.7, .7, 8, 28), C.gold, place(0, 0, z));

  // head: face, then hair as a second hull that dips inside the face where the skin should show
  const face = [[-5, 6.6, 13.2, 4], [-1, 10.4, 15.6, 9], [6, 14.2, 16.8, 14.5], [15, 16.4, 17.2, 17.8], [25, 16.8, 17, 18.4], [34, 14.6, 15, 16], [40, 9.6, 10.4, 11]], h = S.head.hull(face, { round: [.35, .4], around: 44 });
  h.hull([[-7, 13.5, -5, 17, C.hair], [0, 17.4, -4, 20], [10, 19, -3.5, 21], [20, 19.4, -2.5, 21.4], [26, 19.4, 6, 21.4], [30, 18.8, 17.6, 20.8], [35, 16.6, 17.4, 18.8], [41, 11.6, 12.6, 13.6], [44, 7, 8, 8.4]], { round: [.2, .35], around: 44 });
  h.ball(8.2, C.hair, 0, 14, 42, 1, 1, .92); h.mesh(new T.TorusGeometry(6.6, 1.1, 8, 28), C.gold, place(0, 11.2, 37.8, -.62)); // bun and its band
  const skin = (x, z) => { let k = 0; while (k < face.length - 2 && face[k + 1][0] < z) k++; const t = (z - face[k][0]) / (face[k + 1][0] - face[k][0]), r = face[k].map((v, i) => v + (face[k + 1][i] - v) * t); return -r[2] * (1 - Math.abs(x / r[1]) ** 2.2) ** (1 / 2.2) };
  for (const s of [1, -1]) {
    const x = 6.6 * s, z = 16.5, y = skin(x, z), tip = place(x, y, z, 0, 0, .3 * s);
    h.mesh(new T.SphereGeometry(4, 24, 16), C.white, tip.clone().scale(V(1, .42, 1.12)), 3); h.mesh(new T.SphereGeometry(2.7, 20, 14), C.teal, tip.clone().multiply(place(0, -1.05, 0)).scale(V(1, .3, 1.1)), 3); h.mesh(new T.SphereGeometry(1.55, 16, 12), C.dark, tip.clone().multiply(place(0, -1.6, 0)).scale(V(1, .3, 1.1)), 3); h.mesh(new T.SphereGeometry(.6, 10, 8), C.white, tip.clone().multiply(place(-.8, -1.95, 1)), 3);
    M.head.mesh(new T.TorusGeometry(4.15, .55, 8, 32), C.gold, tip.clone().multiply(place(0, -.3, 0, Math.PI / 2)).scale(V(1, 1.12, 1)));
    for (const a of [.35, .75, 1.15]) { const c = Math.cos(a) * s, n = Math.sin(a); tube([[c * 4.2, -.7, n * 4.7], [c * 5.6, -1.9, n * 6], [c * 6.5, -2.2, n * 7.4]].map(p => V(...p).applyMatrix4(tip).toArray()), .38, C.dark, h) }
    tube([[x - 3.6 * s, skin(x - 3.6 * s, 24) - .3, 23.6], [x, skin(x, 25) - .3, 24.9], [x + 3.8 * s, skin(x + 3.8 * s, 24) - .3, 23.4]], .5, C.hair, h);
    h.ball(2.6, "#eda385", 9 * s, skin(9 * s, 9.4) + 1, 9.4, 1.05, .5, .8);
    M.head.mesh(new T.CylinderGeometry(4, 4, 3, 28), C.gold, place(19.2 * s, 2, 14, 0, 0, Math.PI / 2)); M.head.mesh(new T.CylinderGeometry(2, 2, 4.4, 20), C.coral, place(19.4 * s, 2, 14, 0, 0, Math.PI / 2)); // ear discs
  }
  h.ball(1.5, C.wood, 0, skin(0, 11) - .3, 11.2, .9, .9, 1.2);
  tube([-3.6, -1.8, 0, 1.8, 3.6].map(x => [x, skin(x, 5.6) - .15, 5 + Math.abs(x) ** 1.7 * .16]), .75, C.coral, h);

  for (const [s, k] of [["r", 1], ["l", -1]]) {
    M["upper_" + s].ball(8.3, C.steel);
    S["upper_" + s].hull([[1, 7.2, 7.4, 7.4, C.wood], [-6, 8, 8.2, 8.2], [-15, 7.4, 7.8, 7.7], [-30, 6, 6.6, 6.4], [-46, 5.2, 5.6, 5.7, C.gold], [-48, 5.1, 5.5, 5.6, C.wood], [-54, 4.9, 5.2, 5.3]], { round: [.8, .5] });
    M["fore_" + s].ball(5.4, C.steel);
    S["fore_" + s].hull([[-6, 4.8, 5, 5, C.wood], [-13, 5.5, 5.8, 5.6], [-24, 4.9, 5.3, 5.1, C.teal], [-36, 4.2, 4.9, 4.8], [-44, 3.5, 4.4, 4.3, C.gold], [-46.5, 3.4, 4.3, 4.2]], { round: [.5, .3] });
    M["hand_" + s].ball(3.5, C.steel); const H = S["hand_" + s];
    H.hull([[-3, 2.4, 3.2, 3.2, C.wood], [-8, 2.9, 5.6, 5], [-14, 2.8, 6.4, 6], [-17.5, 2.4, 6.2, 5.8]], { round: [.4, .5], around: 24 });
    [[-4.9, 12.5, .1], [-1.6, 14.5, .03], [1.7, 13.4, -.03], [4.7, 10.6, -.12]].forEach(([y, l, a], n) => { const curl = -k * (.12 + n * .05); // two pieces for each finger
      const m = place(0, y, -17.5, a, -curl); H.hull([[0, 1.5, 1.5, 1.5, C.wood], [-l * .55, 1.35, 1.35]], { m, round: [.8, .8], around: 12, fine: 1 }); H.hull([[0, 1.3, 1.3, 1.3, C.wood], [-l * .4, 1.05, 1.05]], { m: m.clone().multiply(place(0, 0, -l * .57, 0, -curl * 1.8)), round: [.8, .9], around: 12, fine: 1 }) });
    H.hull([[0, 1.7, 1.7, 1.7, C.wood], [-6.5, 1.5, 1.5], [-11, 1.15, 1.15]], { m: place(-k * .8, -4.6, -6.5, -.62, k * .25), round: [.8, .9], around: 12, fine: 2 }); // thumb

    M["thigh_" + s].ball(11.6, C.steel);
    S["thigh_" + s].hull([[1, 11.4, 11.5, 12.5, C.teal], [-9, 14, 14.2, 15], [-20, 14, 14.4, 15, C.gold], [-22.5, 13.9, 14.3, 14.8, C.wood], [-40, 12.4, 13.4, 13], [-58, 10.2, 11.2, 10.4], [-73, 8.6, 9.2, 8.8]], { round: [.7, .4] });
    M["shin_" + s].ball(8, C.steel); S["shin_" + s].ball(5.6, C.teal, 0, -4.6, -.5, 1, .8, 1.15); // knee cap
    S["shin_" + s].hull([[-9, 7.8, 7.6, 8.4, C.wood], [-19, 8.6, 7.6, 11], [-32, 8, 7.2, 10.8], [-48, 6.4, 6.4, 8, C.gold], [-50, 6.3, 6.3, 7.8, C.coral], [-66, 5.4, 5.6, 6.2], [-76, 5.6, 5.8, 6.4]], { round: [.4, .3] });
    M["foot_" + s].ball(5, C.steel);
    const along = new T.Matrix4().set(-1, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0, -7, 0, 0, 0, 1);
    S["foot_" + s].hull([[-12, 5.4, 8, 5, C.coral], [-6, 6.6, 9.6, 5], [2, 7, 9, 5], [12, 7.8, 5.6, 5], [22, 8.7, 2.8, 5], [31, 8, .8, 5], [36, 6, -.6, 5]], { m: along, round: [.35, .5], square: 2.6 });
    S["foot_" + s].hull([[-12.5, 5.6, -4, 7, C.dark], [-4, 6.8, -4, 7], [10, 7.4, -4, 7], [22, 9.1, -4, 7], [32, 8.3, -4, 7], [37, 6, -4, 7]], { m: along, round: [.3, .4], square: 3.4 }); // sole
  }
  return [S, M];
}

export function makeLife() {
  const root = new T.Group(), links = {}, wood = surface(grain(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, envMapIntensity: .5, side: T.DoubleSide, defines: { LONG: "" } })), { envMapIntensity: .7, roughness: .42, clearcoat: .35, clearcoatRoughness: .28 }), metal = surface(new T.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .75, envMapIntensity: 1.1, side: T.DoubleSide }), { metalness: 1, roughness: .24, envMapIntensity: 1.5 });
  const [S, M] = shapes(), list = [];
  for (const [n, [parent, ...at]] of Object.entries(BONES)) {
    const g = links[n] = new T.Group(); g.position.set(...at); (parent ? links[parent] : root).add(g); const all = [];
    for (const [s, mat] of [[S[n], wood], [M[n], metal]]) if (s.i.length) { g.add(s.build(mat)); all.push(...s.p) }
    list.push({ o: g, tips: outermost(all) });
  }
  const p = V(), want = new T.Quaternion(), look = new T.Matrix4(), whole = new T.Quaternion();
  const fig = {
    root, links, list, x: 0, y: 0, z: 0,
    plant() { root.position.set(0, 0, 0); root.updateMatrixWorld(true); let low = 1e9; for (const l of list) for (const t of l.tips) low = Math.min(low, p.copy(t).applyMatrix4(l.o.matrixWorld).z); root.position.set(fig.x, fig.y, fig.z - low); root.updateMatrixWorld(true) },
    follow(q, body, dt, smoothing) {
      const k = dt ? 1 - Math.exp(-dt * (45 - 30 * smoothing)) : 1, most = dt ? 15 * dt : 9; // at most 15 radians a second
      const go = (from, to) => { const a = from.angleTo(to); from.slerp(to, a > 1e-4 ? Math.min(k, most / a) : 1) };
      look.makeBasis(V(...body.x), V(...body.y), V(...body.z)); whole.identity().slerp(want.setFromRotationMatrix(look), body.seen); go(root.quaternion, whole);
      for (const n in q) go(links[n].quaternion, q[n]); fig.plant();
    }
  };
  return fig;
}
