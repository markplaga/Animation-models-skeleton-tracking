// The curvy plywood robot (data/curvy.json, made by tools/export_curvy.mjs from her CAD): single screws in a row stand in for a person's ball joints.
// The lifelike robot's solver works out how each limb turns; this splits every turn over her joints. Angles are in degrees.
import * as T from "../vendor/three/three.module.min.js";
import { LifeSolver } from "./life.js";

const DEG = 180 / Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), near = (a, b) => a + 360 * Math.round((b - a) / 360);
const m = new T.Matrix4(), e = new T.Euler(), turnZ = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -Math.PI / 2), back = turnZ.clone().conjugate();
const spin = new T.Quaternion(), UP = new T.Vector3(0, 0, 1);
const euler = (q, order) => { e.setFromQuaternion(q, order); return [e.x * DEG, e.y * DEG, e.z * DEG] };

export class CurvySolver {
  constructor(joints) { this.joints = joints; this.life = new LifeSolver(); this.last = {} }
  solve(body, limits) {
    const q = this.life.solve(body, limits), J = this.joints, out = {};
    const set = (n, angle, sign = Math.sign(J[n].axis.find(x => x))) => { const l = limits && J[n].limit; let a = angle * sign; if (l) a = this.#within(n, a, l); else a = near(a, this.last[n] ?? 0); return this.last[n] = out[n] = a };
    const three = (Q, z, x, y) => { const [a, b, c] = euler(Q, "ZXY"); set(z, c); set(x, a); set(y, b) };
    three(q.pelvis, "pelvis_turn", "pelvis_nod", "pelvis_lean"); three(q.chest, "waist_twist", "waist_bend", "waist_lean"); three(q.neck.clone().multiply(q.head), "neck_turn", "neck_nod", "neck_tilt");
    for (const s of ["_r", "_l"]) {
      // Her elbow is a hinge, so the upper arm must roll until the hinge faces the fold. Barely bent, the fold means nothing.
      const f = q["fore" + s], el = 2 * Math.acos(clamp(Math.hypot(f.z, f.w), 0, 1)), roll = 2 * Math.atan2(f.z, f.w), sx = f.x * f.w - f.y * f.z, sy = f.y * f.w + f.x * f.z, t = clamp((el * DEG - 18) / 22, 0, 1);
      const d = Math.atan2(-sy, -sx) * t * t * (3 - 2 * t);
      const short = this.#ball(q["upper" + s].clone().multiply(spin.setFromAxisAngle(UP, d)), ["shoulder_raise" + s, "shoulder_out" + s, "arm_twist" + s], limits, set, out);
      this.#ball(q["thigh" + s], ["hip_raise" + s, "hip_out" + s, "leg_twist" + s], limits, set, out);
      set("knee" + s, euler(q["shin" + s], "XYZ")[0]);
      // The elbow only folds; the forearm's own turn sits below it, a quarter turn from where the CAD has zero.
      set("elbow" + s, -el * DEG); const ft = "forearm_twist" + s, held = this.last[ft], to = set(ft, (roll - d) * DEG + short * clamp(1 - Math.sin(el) * 1.4, 0, 1) - 90); // a straight arm can turn the hand from either joint
      if (held !== undefined) this.last[ft] = out[ft] = held + clamp(to - held, -30, 30);
      const [bend, sway] = euler(back.clone().multiply(q["hand" + s]).multiply(turnZ), "XYZ"); set("wrist_bend" + s, bend); set("wrist_sway" + s, sway);
      const [point, tip] = euler(q["foot" + s], "XYZ"); set("ankle_point" + s, point); set("ankle_roll" + s, tip);
    }
    return out;
  }
  /** An angle inside a joint's limits. Past them, stay at the end the joint is already at unless the other end is much closer, or it would flip back and forth. */
  #within(n, a, [lo, hi]) {
    a = near(a, (lo + hi) / 2); if (a >= lo && a <= hi) return a;
    const low = Math.abs(near(a, lo) - lo), high = Math.abs(near(a, hi) - hi), at = this.last[n] ?? (lo + hi) / 2; return low + (at - lo < hi - at ? -50 : 50) < high ? lo : hi;
  }
  /** A shoulder or hip: swing about X, then out about Y, then twist about Z. */
  #ball(Q, [raise, out, twist], limits, set, done) {
    const E = m.makeRotationFromQuaternion(Q).elements, J = this.joints, so = Math.sign(J[out].axis[1]), was = -(this.last[raise] ?? 0), wasOut = (this.last[out] ?? 0) * so;
    // Two ways to reach any pose. Stay with the nearest that her joints allow.
    const [x0, y0] = euler(Q, "XYZ"); let best = null;
    for (const [x, y] of [[x0, y0], [x0 + 180, 180 - y0]]) {
      const l = J[raise].limit, o = J[out].limit, mid = (o[0] + o[1]) / 2, a = near(-x, (l[0] + l[1]) / 2), b = near(y * so, mid), over = Math.max(0, l[0] - a, a - l[1]) + Math.max(0, o[0] - b, b - o[1]);
      const cost = (limits ? over * 4 : 0) + Math.abs(near(x, was) - was) * Math.abs(Math.cos(y / DEG)) + Math.abs(near(y, wasOut) - wasOut); if (!best || cost < best.cost) best = { x, y, cost };
    }
    // Straight out sideways the swing means nothing, so hold it still.
    const t = clamp((Math.abs(Math.cos(best.y / DEG)) - .06) / .2, 0, 1), a = -set(raise, was + (near(best.x, was) - was) * t) / DEG;
    // With the swing fixed, aim the limb with the other two.
    const c = Math.cos(a), s = Math.sin(a), at = (r, k) => E[k * 4 + r], row = (r, k) => r === 0 ? at(0, k) : r === 1 ? c * at(1, k) + s * at(2, k) : c * at(2, k) - s * at(1, k);
    const b = set(out, Math.atan2(row(0, 2), row(2, 2)) * DEG) * so / DEG, cb = Math.cos(b), sb = Math.sin(b), top = k => cb * row(0, k) - sb * row(2, k);
    // Rolling passes through dead ends, so go at most 30 degrees a step. Returns the turn still missing.
    const turn = Math.atan2(row(1, 0) - top(1), top(0) + row(1, 1)) * DEG, st = Math.sign(J[twist].axis[2]), old = this.last[twist]; let got = set(twist, turn);
    if (old !== undefined) got = this.last[twist] = done[twist] = old + clamp(got - old, -30, 30); return near(turn - got * st, 0);
  }
}
