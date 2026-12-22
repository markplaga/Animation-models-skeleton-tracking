// Pose math: body landmarks in, robot joint angles (degrees) out. No drawing code and no
// dependencies, so the tests can run it in Node.
//
// Robot axes: X = viewer's right when the robot faces the camera, Y = away from the viewer, Z = up.
// Side "r" is always the robot's +X side.

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(...a);
export const unit = a => { const l = len(a); return l > 1e-6 ? mul(a, 1 / l) : null };
const mid = (a, b) => mul(add(a, b), .5);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const step = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) };
/** The turn that is the same as `a` but closest to `near`. */
const wrap = (a, near) => a + 360 * Math.round((near - a) / 360);

// ---- One Euro filter: steady when still, quick when moving
export class OneEuro {
  constructor() { this.x = null; this.v = null }
  reset() { this.x = null }
  /** values: flat array in meters. depth: every third value is depth, which is noisier. */
  step(values, dt, smoothing) {
    if (!this.x || this.x.length !== values.length) { this.x = Float64Array.from(values); this.v = new Float64Array(values.length); return this.x }
    if (smoothing <= 0) { this.x.set(values); this.v.fill(0); return this.x }
    dt = clamp(dt, 1 / 240, .25);
    const min = 9 * .045 ** smoothing, beta = 14 * .12 ** smoothing, k = f => { const t = 2 * Math.PI * f * dt; return t / (t + 1) }, kv = k(1.5);
    for (let i = 0; i < values.length; i++) {
      const d = (values[i] - this.x[i]) / dt; this.v[i] += (d - this.v[i]) * kv;
      this.x[i] += (values[i] - this.x[i]) * k((min + beta * Math.abs(this.v[i])) * (i % 3 === 2 ? .6 : 1));
    }
    return this.x;
  }
}

// ---- landmarks -> body: which way the torso, head and each limb segment point
const LEFT = { ear: 7, eye: 2, mouth: 9, shoulder: 11, elbow: 13, wrist: 15, pinky: 17, index: 19, heel: 29, toe: 31, hip: 23, knee: 25, ankle: 27 };
const RIGHT = { ear: 8, eye: 5, mouth: 10, shoulder: 12, elbow: 14, wrist: 16, pinky: 18, index: 20, heel: 30, toe: 32, hip: 24, knee: 26, ankle: 28 };

// The tracker's own habits, measured on photos of upright people: eyes sit in front of the mouth, and
// the whole body leans toward the camera. "Set upright" replaces both with the real person's values.
// Flat feet read as toes about 22 degrees down, because the heel point sits above the sole.
export const FACE_SLOPE = -.29, CAMERA_LEAN = -.15, FOOT_SLOPE = -22;

export class BodyReader {
  constructor() { this.filter = new OneEuro(); this.w = {}; this.clearLevel(); this.last = null }
  reset() { this.filter.reset() }
  /** Call the present stance "upright": cancels a phone that leans back and the face's own slope. */
  level() {
    if (!this.last) return false;
    this.pitch += Math.atan2(this.last.rawUp[1], this.last.rawUp[2]); this.nod = this.last.rawNod; return true;
  }
  clearLevel(lean = 0) { this.pitch = lean; this.nod = FACE_SLOPE }
  /**
   * world: 33 landmarks {x,y,z,visibility} in meters, hip-centered, as MediaPipe gives them, or null.
   * Returns { x, y, z (torso axes), seen, limbs: {arm_r:{u,f,wu,wf}, ...}, hands, feet, head: {up, yaw, w} }.
   */
  read(world, { mirror = true, smoothing = .35, dt = 1 / 30 } = {}) {
    const fade = (k, to) => { const w = this.w[k] ?? 0, d = dt * 5; return this.w[k] = w + clamp(to - w, -d, d) };
    if (!world) {
      const b = this.last; if (!b) return null;
      b.seen = fade("seen", 0); b.wl = fade("legs", 0); b.head.w = fade("head", 0);
      for (const [k, l] of Object.entries(b.limbs)) { l.wu = fade(k + "u", 0); l.wf = fade(k + "f", 0) }
      for (const s of ["r", "l"]) { b.hands[s].w = fade("hand_" + s, 0); b.feet[s].w = fade("foot_" + s, 0) }
      this.filter.reset(); return b;
    }
    const flat = []; for (const p of world) flat.push(p.x, p.y, p.z);
    const s = this.filter.step(flat, dt, smoothing), c = Math.cos(this.pitch), n = Math.sin(this.pitch), sx = mirror ? -1 : 1;
    const P = i => { const y = s[i * 3 + 2], z = -s[i * 3 + 1]; return [s[i * 3] * sx, y * c - z * n, y * n + z * c] };
    const vis = (...i) => step(Math.min(...i.map(k => world[k].visibility ?? 1)), .3, .65);
    // In a mirror the person's right hand is on the robot's +X side; face to face it is the left one.
    const side = mirror ? { r: RIGHT, l: LEFT } : { r: LEFT, l: RIGHT }, r = side.r, l = side.l;
    const hips = fade("legs", vis(r.hip, l.hip)), seen = fade("seen", vis(r.shoulder, l.shoulder));
    const sh = mid(P(r.shoulder), P(l.shoulder)), hp = mid(P(r.hip), P(l.hip));
    const old = this.last;
    const rawUp = unit(sub(sh, hp)) ?? old?.rawUp ?? [0, 0, 1];
    // Without hips in view their guessed position would tip the robot over, so stand straight.
    const z = unit([rawUp[0] * hips, rawUp[1] * hips, lerp(1, rawUp[2], hips)]) ?? [0, 0, 1];
    const across = add(mul(unit(sub(P(r.shoulder), P(l.shoulder))) ?? [1, 0, 0], .65), mul(unit(sub(P(r.hip), P(l.hip))) ?? [1, 0, 0], .35 * hips));
    const x = unit(sub(across, mul(z, dot(across, z)))) ?? old?.x ?? [1, 0, 0], y = cross(z, x);
    const local = d => d && [dot(d, x), dot(d, y), dot(d, z)];
    const limbs = {};
    for (const k of ["r", "l"]) {
      const m = side[k], seg = (name, a, b, c, f) => {
        const prev = old?.limbs[name];
        limbs[name] = {
          u: local(unit(sub(P(b), P(a)))) ?? prev?.u ?? [0, 0, -1], f: local(unit(sub(P(c), P(b)))) ?? prev?.f ?? [0, 0, -1],
          wu: fade(name + "u", vis(a, b) * f), wf: fade(name + "f", vis(a, b, c) * f)
        };
      };
      seg("arm_" + k, m.shoulder, m.elbow, m.wrist, 1); seg("leg_" + k, m.hip, m.knee, m.ankle, 1);
    }
    // Hands point from the wrist to the knuckles. Feet point from heel to toe.
    // Both are short, so the same tracking noise swings them further: steady them a second time.
    const calm = smoothing > 0 ? 1 - Math.exp(-dt / (.22 * smoothing)) : 1, ease = (d, was) => d && was ? unit(add(was, mul(sub(d, was), calm))) : d;
    const hands = {}, feet = {}, floor = Math.min(P(r.ankle)[2], P(l.ankle)[2]);
    for (const k of ["r", "l"]) {
      const m = side[k], hand = unit(sub(mid(P(m.pinky), P(m.index)), P(m.wrist)));
      const knuckles = ease(local(unit(sub(P(m.index), P(m.pinky)))), old?.hands[k].side) ?? old?.hands[k].side ?? [0, -1, 0];
      hands[k] = { side: knuckles, d: ease(local(hand), old?.hands[k].d) ?? old?.hands[k].d ?? [0, 0, -1], w: fade("hand_" + k, vis(m.elbow, m.wrist, m.pinky, m.index)) };
      const foot = sub(P(m.toe), P(m.heel)), flat = Math.hypot(foot[0], foot[1]), down = 1 - step(P(m.ankle)[2] - floor, .06, .22);
      // The tracker is unsure about feet, so a foot that is on the ground and nearly level counts as level.
      let toes = Math.atan2(foot[2], flat) * DEG - FOOT_SLOPE; toes *= lerp(1, step(Math.abs(toes), 12, 34), down);
      const a = clamp(toes, -80, 80) * RAD, d = flat > 1e-3 ? [foot[0] / flat * Math.cos(a), foot[1] / flat * Math.cos(a), Math.sin(a)] : null;
      feet[k] = { d: ease(local(d), old?.feet[k].d) ?? old?.feet[k].d ?? local([0, -1, 0]), down, w: fade("foot_" + k, vis(m.knee, m.ankle, m.heel, m.toe)) };
    }
    const hx = local(unit(add(sub(P(r.ear), P(l.ear)), sub(P(r.eye), P(l.eye))))) ?? [1, 0, 0];
    const face = local(sub(mid(P(r.eye), P(l.eye)), mid(P(r.mouth), P(l.mouth))));
    let up = unit(sub(face, mul(hx, dot(face, hx)))) ?? [0, 0, 1];
    // Take the face's own slope off about the ear-to-ear line, so it does not turn into a tilt when the head turns.
    const hz = unit(sub([0, 0, 1], mul(hx, hx[2]))) ?? [0, 0, 1], hy = cross(hz, hx), rawNod = Math.atan2(dot(up, hy), dot(up, hz)), a = rawNod - this.nod;
    up = add(mul(hz, Math.cos(a)), mul(hy, Math.sin(a)));
    // In profile the far eye and ear are guesses, and the guess looks like a tilt: trust it less as the head turns.
    const yaw = Math.atan2(hx[1], hx[0]) * DEG; up = unit([up[0] * (1 - .85 * step(Math.abs(yaw), 12, 40)), up[1], up[2]]) ?? up;
    const head = { up, yaw, w: fade("head", vis(0, r.eye, l.eye)) };
    const shX = local(unit(sub(P(r.shoulder), P(l.shoulder)))) ?? [1, 0, 0], hipX = local(unit(sub(P(r.hip), P(l.hip)))) ?? [1, 0, 0];
    return this.last = { shX, hipX, headX: hx, x, y, z, rawUp, rawNod, seen, wl: hips, limbs, hands, feet, head };
  }
}

// ---- limb solver for two-way joints (swing about X, then sideways about Y; twice per limb)
// Swing is positive forward for shoulders, elbows and hips. Knees (k = -1) are positive backward.
const seg = (a, b, k) => [Math.sin(b), -k * Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b)];
export const turn = (v, a, b, k) => { // the frame after swing a and sway b
  const cb = Math.cos(b), sb = Math.sin(b), x = v[0] * cb - v[2] * sb, z = v[0] * sb + v[2] * cb, c = Math.cos(a), s = -k * Math.sin(a);
  return [x, v[1] * c - z * s, v[1] * s + z * c];
};
const unturn = (v, a, b, k) => {
  const c = Math.cos(a), s = k * Math.sin(a), y = v[1] * c - v[2] * s, z = v[1] * s + v[2] * c, cb = Math.cos(b), sb = Math.sin(b);
  return [v[0] * cb + z * sb, y, -v[0] * sb + z * cb];
};
const angles = (d, k) => [Math.atan2(-k * d[1], -d[2]), Math.asin(clamp(d[0], -1, 1))];
/** Directions of both segments, in the torso frame. q in radians. */
export function forward(q, k2) { return [seg(q[0], q[1], 1), turn(seg(q[2], q[3], k2), q[0], q[1], 1)] }

const WU = 1.5, WF = 1, DAMP = .003, FAR = .002, STAY = .01, CALM = .05, HOME = .15;
/** How close each swing joint is to losing its effect, 0..1. */
const edges = q => [q[1], 0, q[3], 0].map((b, i) => i % 2 ? 0 : 1 - step(Math.abs(Math.cos(b)), .1, .5));
export function solveLimb(u, f, wu, wf, prev, k2, lim) {
  const WUq = WU * wu, WFq = WF * wf, TAU = 2 * Math.PI;
  // Bring every start to the turn nearest the last frame, or inside the limits.
  const tidy = q => q.map((a, i) => {
    if (!lim) return a + TAU * Math.round((prev[i] - a) / TAU);
    a -= TAU * Math.round(a / TAU); return clamp(a, lim[i][0], lim[i][1]);
  });
  const starts = [prev], one = angles(u, 1);
  for (const [a, b] of [one, [one[0] + Math.PI, Math.PI - one[1]]]) {
    const t = lim ? tidy([a, b, 0, 0]) : [a, b];
    const two = angles(unturn(f, t[0], t[1], 1), k2);
    for (const [c, d] of [two, [two[0] + Math.PI, Math.PI - two[1]]]) starts.push([a, b, c, d]);
  }
  let best = null, home = null;
  for (let n = 0; n < starts.length; n++) {
    const q = tidy(starts[n]);
    for (let it = 0; it < 8; it++) {
      const [pu, pf] = forward(q, k2), ca = Math.cos(q[0]), sa = Math.sin(q[0]);
      const ax = [[-1, 0, 0], [0, -ca, sa], turn([-k2, 0, 0], q[0], q[1], 1), turn([0, -Math.cos(q[2]), k2 * Math.sin(q[2])], q[0], q[1], 1)];
      const eu = sub(u, pu), ef = sub(f, pf), A = [], g = [];
      const ju = ax.map((a, i) => i < 2 ? cross(a, pu) : [0, 0, 0]), jf = ax.map(a => cross(a, pf));
      // Near straight out sideways the swing hardly changes the direction, so noise could spin it: hold it back.
      // Against a real limit it can also hang between full forward and full back, so there it is drawn to the middle.
      const edge = edges(q), damp = edge.map(e => DAMP + CALM * e), pull = edge.map(e => lim ? HOME * e : 0);
      for (let i = 0; i < 4; i++) {
        g[i] = WUq * dot(ju[i], eu) + WFq * dot(jf[i], ef) + damp[i] * (prev[i] - q[i]) - pull[i] * q[i];
        A[i] = []; for (let j = 0; j < 4; j++) A[i][j] = WUq * dot(ju[i], ju[j]) + WFq * dot(jf[i], jf[j]) + (i === j ? damp[i] + pull[i] + 1e-3 : 0);
      }
      if (lim) for (let i = 0; i < 4; i++) if ((q[i] <= lim[i][0] && g[i] < 0) || (q[i] >= lim[i][1] && g[i] > 0)) { for (let j = 0; j < 4; j++) A[i][j] = A[j][i] = 0; A[i][i] = 1; g[i] = 0 }
      const d = solve4(A, g); let most = 0;
      for (let i = 0; i < 4; i++) { const m = clamp(d[i], -.6, .6); q[i] += m; if (lim) q[i] = clamp(q[i], lim[i][0], lim[i][1]); most = Math.max(most, Math.abs(m)) }
      if (most < 1e-4) break;
    }
    const [pu, pf] = forward(q, k2), eu = sub(u, pu), ef = sub(f, pf);
    const cost = WUq * dot(eu, eu) + WFq * dot(ef, ef) + FAR * q.reduce((s, a, i) => s + (a - prev[i]) ** 2, 0) + (lim ? HOME * edges(q).reduce((s, e, i) => s + e * q[i] ** 2, 0) : 0);
    if (n === 0) home = { q, cost };
    if (!best || cost < best.cost) best = { q, cost };
  }
  // Out of reach (arms overhead with real limits) several poses are about as good: only change for a clearly better one.
  return home.cost * .65 - STAY <= best.cost ? home.q : best.q;
}
function solve4(A, g) {
  const n = 4, M = A.map((r, i) => [...r, g[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = i + 1; j < n; j++) { const k = M[j][i] / M[i][i]; for (let c = i; c <= n; c++) M[j][c] -= k * M[i][c] }
  }
  const x = []; for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i] }
  return x;
}

const LIMBS = { arm_r: ["r", ["shoulder", "shoulder_out", "elbow", "elbow_sway"], 1, [0, 8, 12, 0]], arm_l: ["l", ["shoulder", "shoulder_out", "elbow", "elbow_sway"], 1, [0, -8, 12, 0]],
  leg_r: ["r", ["hip", "hip_out", "knee", "knee_sway"], -1, [0, 0, 0, 0]], leg_l: ["l", ["hip", "hip_out", "knee", "knee_sway"], -1, [0, 0, 0, 0]] };

// Without real limits, wrists and ankles still stop where a person's would: past that is only tracking noise.
const ENDS = { wrist: [85, 55], ankle: [60, 45] };
/** The robot with two-way joints. */
export class WoodSolver {
  constructor(joints) { this.J = joints; this.prev = {}; for (const k in LIMBS) this.prev[k] = LIMBS[k][3].map(a => a * RAD) }
  solve(body, limits) {
    const q = {}, J = this.J, lim = n => limits ? J[n].limit : [-1e9, 1e9];
    for (const [k, [s, names, k2, rest]] of Object.entries(LIMBS)) {
      const l = body.limbs[k], id = names.map(n => n + "_" + s), L = limits ? id.map(n => J[n].limit.map(a => a * RAD)) : null;
      const got = l.wu > .01 ? solveLimb(l.u, l.f, l.wu, l.wf, this.prev[k], k2, L) : this.prev[k].slice();
      if (l.wu > .01) this.prev[k] = got;
      const out = got.map((a, i) => { const w = i < 2 ? l.wu : l.wf, d = a * DEG, r = wrap(rest[i], d); return clamp(r + (d - r) * w, ...lim(id[i])) });
      if (l.wu < .05) this.prev[k] = out.map(a => a * RAD);
      id.forEach((n, i) => q[n] = out[i]);
    }
    for (const s of ["r", "l"]) {
      const at = (n, a, b, k, sway) => { // near straight sideways the swing means nothing, so let it go
        const j = n + "_" + s, c = n + "_sway_" + s, [ea, eb] = ENDS[n]; a *= step(k, .1, .4);
        q[j] = clamp(a, ...(limits ? J[j].limit : [-ea, ea])); q[c] = clamp(b, ...(limits ? J[c].limit : [-eb, eb]));
      };
      const into = (v, up, lo, k) => unturn(unturn(v, q[up + s] * RAD, q[up + "out_" + s] * RAD, 1), q[lo + s] * RAD, q[lo + "sway_" + s] * RAD, k);
      const h = body.hands[s], d = into(h.d, "shoulder_", "elbow_", 1), [a, b] = angles(d, 1);
      at("wrist", a * DEG * h.w, b * DEG * h.w, Math.hypot(d[1], d[2]));
      // The sole follows the toes. Its sideways roll cannot be seen: level on the ground, in line with the shin in the air.
      const t = body.feet[s], level = unit([body.x[2] * body.seen, body.y[2] * body.seen, lerp(1, body.z[2], body.seen)]) ?? [0, 0, 1];
      const shin = turn(turn([0, 0, 1], q["knee_" + s] * RAD, q["knee_sway_" + s] * RAD, -1), q["hip_" + s] * RAD, q["hip_out_" + s] * RAD, 1);
      const ref = add(mul(shin, 1 - t.down), mul(level, t.down)), sole = unit(sub(ref, mul(t.d, dot(ref, t.d)))) ?? level;
      const n = into(unit(add(mul(level, 1 - t.w), mul(sole, t.w))) ?? level, "hip_", "knee_", -1);
      at("ankle", Math.atan2(n[1], n[2]) * DEG, Math.asin(clamp(-n[0], -1, 1)) * DEG, Math.hypot(n[1], n[2]));
    }
    const { up, w } = body.head;
    q.neck_tilt = clamp(Math.asin(clamp(-up[0], -1, 1)) * DEG * w, ...lim("neck_tilt"));
    q.neck_nod = clamp(Math.atan2(up[1], up[2]) * DEG * w, ...lim("neck_nod"));
    return q;
  }
}

/** The robot with one pivot per joint: it can only swing limbs forward and back. */
export class BoltSolver {
  constructor(joints) { this.J = joints; this.prev = {} }
  /**
   * How far a limb is raised. Straight ahead or behind this is the exact swing. A limb raised to the
   * side cannot be copied, so past about 45 degrees its height is shown to the front instead.
   */
  static swing(d) {
    const up = Math.acos(clamp(-d[2], -1, 1)) * DEG, flat = Math.hypot(d[0], d[1]), s = flat > 1e-6 ? -d[1] / flat : 0;
    const a = up * lerp(s, clamp(1 + 2.857 * Math.min(0, s), -1, 1), step(up, 30, 80));
    // Close to straight overhead, front and back are nearly the same place: count on through 180.
    return up < 120 ? a : lerp((a + 360) % 360, (Math.atan2(-d[1], -d[2]) * DEG + 360) % 360, step(up, 120, 155));
  }
  solve(body, limits) {
    const q = {};
    const put = (n, a, w, rest = 0) => {
      const prev = this.prev[n] ?? rest, L = this.J[n].limit;
      if (limits) { let c = 1e9, to = a; for (const o of [a - 360, a, a + 360]) { const e = Math.abs(o - clamp(o, ...L)) + .1 * Math.abs(o - prev); if (e < c) { c = e; to = o } } a = clamp(to, ...L) }
      else a = wrap(a, prev);
      const r = limits ? rest : wrap(rest, a); return this.prev[n] = q[n] = r + (a - r) * w;
    };
    for (const s of ["r", "l"]) for (const [k, hi, lo, rest] of [["arm_", "shoulder_", "elbow_", 12], ["leg_", "hip_", "knee_", 0]]) {
      const l = body.limbs[k + s], bend = Math.acos(clamp(dot(l.u, l.f), -1, 1)) * DEG;
      put(hi + s, BoltSolver.swing(l.u), l.wu); put(lo + s, bend, l.wf, rest);
    }
    put("neck", body.head.yaw, body.head.w);
    return q;
  }
}
