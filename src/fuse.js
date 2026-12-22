// Blends the skeletons that several cameras see of one person into one better skeleton.
//
// One camera judges left/right and up/down well but guesses depth. A camera to the side sees that depth
// directly. Nobody measures where the cameras stand: the skeletons themselves are lined up.
import { add, sub, mul, dot, cross } from "./pose.js";

const JOINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], TORSO = [11, 12, 23, 24];
const ACROSS = .025 ** 2, DEPTH = .09 ** 2; // how wrong a camera tends to be across its picture and along its view (m, squared)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), step = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) };
const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], apply = (R, v) => [dot(R[0], v), dot(R[1], v), dot(R[2], v)], flip = R => R[0].map((_, i) => R.map(r => r[i]));
const times = (A, B) => { const C = flip(B); return A.map(r => C.map(c => dot(r, c))) };
const tip = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c] };

/** Best rotation for the summed products S[i][j] = sum(from[i] * to[j]) (Horn's method). */
export function bestTurn(S) {
  const [[a, b, c], [d, e, f], [g, h, i]] = S, N = [[a + e + i, f - h, g - c, b - d], [f - h, a - e - i, b + d, c + g], [g - c, b + d, e - a - i, f + h], [b - d, c + g, f + h, i - a - e]];
  const lift = Math.max(...N.map(r => r.reduce((s, x) => s + Math.abs(x), 0))) + 1e-9; let q = [1, .1, .13, .07];
  for (let k = 0; k < 400; k++) { const n = N.map((r, j) => r.reduce((s, x, m) => s + x * q[m], lift * q[j])), l = Math.hypot(...n), o = q; q = n.map(x => x / l); if (Math.hypot(...q.map((x, m) => x - o[m])) < 1e-9) break }
  const [w, x, y, z] = q; return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
}
function solve3(A, b) { const c = [cross(A[1], A[2]), cross(A[2], A[0]), cross(A[0], A[1])], d = dot(A[0], c[0]); return [0, 1, 2].map(i => (c[0][i] * b[0] + c[1][i] * b[1] + c[2][i] * b[2]) / d) }

class View {
  constructor(id) { this.id = id; this.frames = []; this.t = -1e9; this.sees = false; this.gap = 40; this.deep = 1; this.sxy = this.sxx = 0; this.restart() }
  restart() { this.R = null; this.S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; this.n = 0; this.off = 0; this.err = 0; this.since = 0 }
  /** The skeleton at time t, between the two nearest frames. */
  at(t) {
    const F = this.frames; let k = F.length - 1; if (k < 0) return null; while (k > 0 && F[k - 1].t >= t) k--;
    const b = F[k], a = F[k - 1]; const still = a && JOINTS.every(i => Math.hypot(...sub(a.p[i], b.p[i])) < .08); // slow cameras still count while you hold a pose
    if (!a || t >= b.t) return Math.abs(b.t - t) < (still ? 700 : 120) ? b : null; if (b.t - a.t > (still ? 1200 : 250)) return null;
    const u = clamp((t - a.t) / (b.t - a.t), 0, 1); return { t, p: a.p.map((v, i) => add(mul(v, 1 - u), mul(b.p[i], u))), v: a.v.map((v, i) => v * (1 - u) + b.v[i] * u) };
  }
  /** Is its last frame too old to use? Slow cameras get more time. */
  old(now, ms) { return now - this.t > Math.max(ms, this.gap * 2.5) }
  /** How fast each point moves now, m/s in this camera's frame. */
  speed() {
    const b = this.frames.at(-1), a = this.frames.findLast(f => f.t <= b.t - 60 && f.t > b.t - 250); if (!a) return b.p.map(() => [0, 0, 0]);
    return b.p.map((q, i) => mul(sub(q, a.p[i]), 1000 / (b.t - a.t)));
  }
}
const center = (f, set, w) => { let s = [0, 0, 0], n = 0; for (const i of set) { s = add(s, mul(f.p[i], w(i))); n += w(i) } return n > 1e-6 ? mul(s, 1 / n) : null };

export class Fusion {
  /** lean: the tilt toward the camera that the tracker adds, taken off each view before lining up. */
  constructor(lean = 0) { this.lean = lean; this.views = new Map(); this.base = null; this.last = null }
  reset() { this.views.clear(); this.base = null; this.last = null }
  drop(id) { this.views.delete(id); if (this.base === id) this.#rebase() }
  #rebase(to = [...this.views.values()].find(v => v.R) ?? this.views.values().next().value) {
    this.last = null; this.base = to?.id ?? null; if (!to) return; const back = to.R && flip(to.R);
    for (const v of this.views.values()) if (v !== to) { if (back && v.R) { const R = times(back, v.R); v.restart(); v.R = R; v.n = 40; v.S = flip(R).map(r => mul(r, .5)) } else v.restart() }
    to.restart(); to.R = ID; to.n = 1e9;
  }
  /** Make this camera the one the robots face. */
  lead(id) { const v = this.views.get(id); if (v && this.base !== id) this.#rebase(v) }
  /** One camera's result. t: ms on this device's clock. world: 33 landmarks {x,y,z,visibility}, or null when it sees nobody. */
  add(id, t, world) {
    let v = this.views.get(id); if (!v) this.views.set(id, v = new View(id));
    if (world && !this.views.get(this.base)?.R) { this.base = id; v.R = ID; v.n = 1e9 } // the first to see someone leads
    if (t > v.t && t - v.t < 2000) { const d = t - v.t - v.gap; v.gap += d * (d > 0 ? .5 : .2) } v.t = Math.max(v.t, t); v.sees = !!world; if (!world || (v.frames.length && t <= v.frames.at(-1).t)) return;
    v.frames.push({ t, p: world.map(q => { const p = tip([q.x, q.z, -q.y], this.lean); p[1] *= v.deep; return p }), v: world.map(q => q.visibility ?? 1) }); while (v.frames.length > 60 || v.frames[0].t < t - 1500) v.frames.shift();
    if (id !== this.base) this.#align(v, v.frames.at(-1));
  }
  /** Keep improving the guess of where a camera stands, from every moment it shares with the main one. */
  #align(v, f) {
    const g = this.views.get(this.base)?.at(f.t); if (!g) return;
    const w = i => step(Math.min(f.v[i], g.v[i]), .4, .8), use = JOINTS.filter(i => w(i) > .1); if (use.length < 7) return;
    const cf = center(f, use, w), cg = center(g, use, w); let size = 0; const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const i of use) { const a = sub(f.p[i], cf), b = sub(g.p[i], cg); size += w(i); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += w(i) * a[r] * b[c] }
    const keep = v.n < 1200 ? 1 : .999; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) v.S[r][c] = v.S[r][c] * keep + S[r][c] / size;
    v.n++; if (v.n < 40 || v.n % 5 === 0) { const R = bestTurn(v.S); if (v.n >= 20) v.R = R; v.try = R }
    let e = 0; for (const i of use) { const d = sub(apply(v.try ?? ID, sub(f.p[i], cf)), sub(g.p[i], cg)); e += w(i) * dot(d, d) } e = Math.sqrt(e / size); v.err += (e - v.err) * .1; v.now = e;
    if (v.R) { this.#depth(this.views.get(this.base), g, cg, v.R, f, cf, use, w); this.#depth(v, f, cf, flip(v.R), g, cg, use, w) }
    // A camera that was moved stops agreeing: start its lineup again.
    if (e > .22) { v.off ||= f.t; if (f.t - v.off > 2000) v.restart() } else v.off = 0;
  }
  /** Trackers squash depth. A camera that looks from the side measures by how much: learn that scale. R turns b into a's frame. */
  #depth(a, fa, ca, R, fb, cb, use, w) {
    if (Math.abs(R[1][1]) > .6) return; // both look along nearly the same line: no side view
    for (const i of use) { const y = (fa.p[i][1] - ca[1]) / a.deep, s = apply(R, sub(fb.p[i], cb))[1]; a.sxy += w(i) * y * s; a.sxx += w(i) * y * y }
    a.sxy *= .998; a.sxx *= .998; if (a.sxx > 3) a.deep += (clamp(a.sxy / a.sxx, .8, 1.6) - a.deep) * .02;
  }
  /** The blended skeleton now, as 33 landmarks seen by the main camera, or null when nobody is seen. */
  read(now) {
    const live = [...this.views.values()].filter(v => v.R && v.sees && !v.old(now, 600)); if (!live.length) { this.last = null; return null }
    const main = live.find(v => v.id === this.base && !v.old(now, 250)) ?? live.reduce((a, b) => a.t > b.t ? a : b), F = main.frames.at(-1), T = F.t;
    const P = [{ v: main, vis: F.v, n: main.R.map(r => r[1]), p: F.p.map(q => apply(main.R, q)), late: 0, on: 1 }]; // n: the camera's line of sight
    for (const v of live) if (v !== main && (v.id === this.base || (v.err < .2 && (v.now ?? 0) < .3))) {
      const f = v.at(T) ?? v.frames.at(-1), late = clamp((T - f.t) / 1000, 0, .6), then = late && main.at(f.t), speed = v.speed();
      let p = f.p.map(q => apply(v.R, q)); const w = i => .02 + Math.min(f.v[i], F.v[i]), at = then || F;
      const m = sub(apply(main.R, center(at, TORSO, w)), center({ p }, TORSO, w)); p = p.map(q => add(q, m));
      // A helper's skeleton arrives late. Carry it to now with the movement the main camera saw since then,
      // and with the helper's own speed where the main camera cannot see.
      if (late) p = p.map((q, i) => {
        const own = apply(main.R, then ? sub(F.p[i], then.p[i]) : [0, 0, 0]), guess = mul(apply(v.R, speed[i]), Math.min(late, .2) * .85), sure = then ? step(Math.min(F.v[i], then.v[i]), .3, .8) : 0;
return add(q, add(mul(own, sure), mul(guess, 1 - sure)));
      });
      P.push({ v, vis: f.v, n: v.R.map(r => r[1]), p, late, on: 1 - step((now - v.t) / Math.max(1, v.gap / 200), 300, 600) });
    }
    const out = F.p.map((_, i) => {
      if (P.length < 2) return P[0].p[i];
      const L = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
      for (const o of P) { const slip = (o.late * .3) ** 2, A = 1 / (ACROSS + slip), D = 1 / (DEPTH + slip), c = o.on * (step(o.vis[i], .2, .85) ** 2 + .002) + 1e-6;
        for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { const x = c * ((r === k ? A : 0) + (D - A) * o.n[r] * o.n[k]); L[r][k] += x; b[r] += x * o.p[i][k] } }
      return solve3(L, b);
    });
    // When cameras come or go the answer shifts a little: ease into it.
    const used = P.map(o => o.v.id).join(), L = this.last, k = L ? Math.exp(-(now - L.now) / 150) : 0;
    const gap = !L ? null : L.used !== used ? out.map((q, i) => sub(L.out[i], q)) : L.gap?.map(g => mul(g, k)), eased = gap ? out.map((q, i) => add(q, gap[i])) : out;
    this.last = { now, used, out: eased, gap };
    return eased.map((q, i) => { const p = tip(q, -this.lean); return { x: p[0], y: -p[2], z: p[1], visibility: P.length < 2 ? F.v[i] : 1 - P.reduce((h, o) => h * (1 - o.vis[i] * o.on), 1) } });
  }
  /** For the camera list: is it seen, lined up and in use? */
  status(id, now) {
    const v = this.views.get(id); if (!v || now - v.t > 3000) return "quiet"; if (!v.sees) return "empty"; if (id === this.base) return "main"; return v.R && v.err < .2 ? "good" : "lining up";
  }
  latest(id) { const v = this.views.get(id); return v?.sees ? v.frames.at(-1) : null }
}
