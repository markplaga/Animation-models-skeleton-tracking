// The demo performer: a made-up person whose moves come out as the same 33 landmarks the camera
// tracker gives, so demos run through exactly the same math as a real person.
import { add, sub, mul, forward, turn, FOOT_SLOPE } from "./pose.js";

const RAD = Math.PI / 180;
const rx = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c] };
const ry = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c] };
const rz = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]] };

/**
 * toes_r / toes_l: degrees the toes point up from level; feet are flat unless told otherwise.
 * twist: shoulders turned against the hips. palm_r / palm_l: forearm roll; 0 has the thumbs forward.
 * j: joint angles in degrees, named as on the robots, plus yaw, lean (forward), side, turn (head), hop (m).
 * The performer faces the camera, so the +X "r" side is their left.
 * Returns { world, image }: meters hip-centered, and 0..1 picture positions for a 3:4 view.
 */
export function person(j, aspect = .75) {
  const g = (n, d = 0) => j[n] ?? d, P = Array(33).fill(null);
  const body = v => rz(rx(ry(v, g("side") * RAD), g("lean") * RAD), g("yaw") * RAD);
  const limb = (at, names, s, k2, a, b) => {
    const [u, f] = forward(names.map(n => g(n + "_" + s) * RAD), k2), p = add(at, mul(u, a)), q = names.map(n => g(n + "_" + s) * RAD);
    return [p, add(p, mul(f, b)), v => turn(turn(v, q[2], q[3], k2), q[0], q[1], 1)];
  };
  for (const [s, x, o] of [["r", 1, 0], ["l", -1, 1]]) {
    const sh = [.18 * x, 0, .5], hp = [.1 * x, 0, 0];
    const [el, wr, arm] = limb(sh, ["shoulder", "shoulder_out", "elbow", "elbow_sway"], s, 1, .28, .25);
    const f = arm(turn([0, 0, -1], g("wrist_" + s) * RAD, g("wrist_sway_" + s) * RAD, 1)), [kn, an] = limb(hp, ["hip", "hip_out", "knee", "knee_sway"], s, -1, .42, .42);
    P[11 + o] = sh; P[13 + o] = el; P[15 + o] = wr; const palm = arm(rz([0, -.02, 0], g("palm_" + s) * RAD)); P[17 + o] = add(wr, sub(mul(f, .09), palm)); P[19 + o] = add(wr, add(mul(f, .1), palm)); P[21 + o] = add(wr, mul(f, .04));
    P[23 + o] = hp; P[25 + o] = kn; P[27 + o] = an;
    const head = v => { let h = rz(v, g("turn") * RAD); h = ry(h, -g("neck_tilt") * RAD); h = rx(h, -g("neck_nod") * RAD); return add(h, [0, 0, .58]) };
    P[1 + o * 3] = head([.02 * x, -.09, .13]); P[2 + o * 3] = head([.032 * x, -.085, .13]); P[3 + o * 3] = head([.045 * x, -.08, .13]);
    P[7 + o] = head([.075 * x, 0, .11]); P[9 + o] = head([.025 * x, -.0582, .04]); P[0] = head([0, -.11, .09]);
  }
  const R = P.map((p, i) => p && body(i < 23 ? rz(p, g("twist") * RAD) : p));
  for (const [s, o] of [["r", 0], ["l", 1]]) { // feet turn with the body but do not lean with it
    const a = (g("toes_" + s) + FOOT_SLOPE) * RAD, dir = rz([0, -Math.cos(a), Math.sin(a)], g("yaw") * RAD), heel = add(R[27 + o], add(rz([0, .05, 0], g("yaw") * RAD), [0, 0, -.03]));
    R[29 + o] = heel; R[31 + o] = add(heel, mul(dir, .21));
  }
  const low = Math.min(...R.map(p => p[2])), far = 3.1, f = 1.45;
  const world = R.map(p => ({ x: p[0], y: -p[2], z: p[1], visibility: 1 }));
  const image = R.map(p => { const z = p[2] - low + g("hop") - .85, d = far + p[1]; return { x: .5 + p[0] * f / d / aspect, y: .5 - z * f / d, visibility: 1 } });
  return { world, image };
}

// ---- moves. t is in seconds; every move loops smoothly.
const wave = (t, f, a = 0) => Math.sin(2 * Math.PI * (t * f + a)), up = (t, f, a = 0) => .5 - .5 * Math.cos(2 * Math.PI * (t * f + a));
const both = (o, n, v, m = v) => { o[n + "_r"] = v; o[n + "_l"] = m };
/** One value of the plywood robot's dance: keys are [beat, value], reached with a quick snap. */
function key(p, b, beats = 48) {
  let v = p.at(-1)[1], at = p.at(-1)[0] - beats;
  for (const [t, to] of p) { const f = Math.min(t - at, .84); if (b <= t - f) return v; if (b < t) { const u = (b - t + f) / f; return v + (to - v) * u * u * (3 - 2 * u) } v = to; at = t }
  return v;
}
const during = (t, a, b, e = .5) => { const s = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }; return s((t - a) / e) * s((b - t) / e) };
/** What a robot does when you tap it or step into view. t in seconds; each lasts `secs`. */
export const GREETINGS = {
  hello: { secs: 2.4, at(t) { const k = during(t, 0, 2.4, .45); return { shoulder_out_r: 6 + 74 * k, elbow_sway_r: k * (66 + 26 * wave(t, 1.6)), wrist_sway_r: 20 * k * wave(t, 1.6, -.12), neck_tilt: 9 * k, side: 3 * k, shoulder_out_l: -8, elbow_l: 14, elbow_r: 12 * (1 - k) } } },
  cheer: { secs: 2.2, at(t) { const k = during(t, 0, 2.2, .4), o = { neck_nod: -8 * k }; both(o, "shoulder_out", 8 + 120 * k + 12 * k * wave(t, 2), -8 - 120 * k - 12 * k * wave(t, 2)); both(o, "elbow_sway", 25 * k, -25 * k); both(o, "elbow", 12 * (1 - k)); return o }, lift: t => 26 * during(t, .1, 2.1, .3) * Math.abs(wave(t, 1)) },
  bow: { secs: 2.4, at(t) { const k = during(t, 0, 2.4, .7), o = { lean: 34 * k, neck_nod: 16 * k, shoulder_out_l: -10 - 45 * k, shoulder_r: 45 * k, shoulder_out_r: 8, elbow_sway_r: -70 * k, elbow_l: 14 }; both(o, "hip", 34 * k); o.elbow_r = 14; return o } }
};
export const MOVES = {
  home: { name: "Hanging out", at(t) { // breathes, shifts its weight, looks about, and now and then waves or stretches
    t %= 24; const look = 34 * during(t, 2, 4.6, .6) - 38 * during(t, 5.4, 8.2, .6), hi = during(t, 10, 13, .5), s = during(t, 16, 20, .9), sway = wave(t, 1 / 6), rest = 1 - Math.max(hi, s);
    return { turn: look, neck_nod: 6 * during(t, 5.4, 8.2, .6) - 9 * s, neck_tilt: 5 * sway + 8 * hi, side: 2.2 * sway, twist: look * .22, shoulder_r: 4 * wave(t, .25) * rest, shoulder_l: 4 * wave(t, .25, .4) * rest, shoulder_out_r: 9 + 70 * hi + 105 * s, shoulder_out_l: -9 - 105 * s,
      elbow_r: 16 * rest, elbow_l: 16 * (1 - s), elbow_sway_r: hi * (66 + 24 * wave(t, 1.5)) + 40 * s, elbow_sway_l: -40 * s, hip_out_r: 3 + 2 * sway, hip_out_l: -3 + 2 * sway } } },
  dance: { name: "Robot dance", at: (t, dance) => Object.fromEntries(Object.entries(dance).map(([n, p]) => [n, key(p, (t / .5) % 48)]).concat([["wrist_r", 25 * wave(t, 1)], ["wrist_l", -25 * wave(t, 1)]])) },
  wave: { name: "Wave", at(t) {
    const o = { neck_tilt: 8 * wave(t, .5), side: 3 * wave(t, .5), turn: 10 * wave(t, .25), elbow_l: 25, shoulder_out_l: -14 };
    o.shoulder_out_r = 78; o.elbow_sway_r = 72 + 24 * wave(t, 1); o.wrist_sway_r = 24 * wave(t, 1, -.12); return o } },
  jacks: { name: "Jumping jacks", at(t) {
    const k = up(t, .8), o = { hop: .1 * up(t, 1.6) }; both(o, "shoulder_out", 8 + 158 * k, -8 - 158 * k); both(o, "hip_out", 3 + 24 * k, -3 - 24 * k); return o } },
  squats: { name: "Squats", at(t) {
    const k = up(t, .4), o = { lean: 28 * k, neck_nod: 14 * k }; both(o, "hip", 95 * k); both(o, "knee", 92 * k); both(o, "shoulder", 5 + 95 * k); both(o, "hip_out", 8 * k + 2, -8 * k - 2); both(o, "elbow", 10); return o } },
  march: { name: "March", at(t) {
    const a = up(t, .9), b = up(t, .9, .5), s = wave(t, .9, -.25); return { hip_r: 80 * a * a, knee_r: 85 * a * a, hip_l: 80 * b * b, knee_l: 85 * b * b, shoulder_r: -38 * s, shoulder_l: 38 * s, elbow_r: 70, elbow_l: 70, toes_r: -35 * a * a, toes_l: -35 * b * b, yaw: 5 * s, shoulder_out_r: 6, shoulder_out_l: -6 } } },
  reach: { name: "Arms overhead", at(t) {
    const a = up(t, .25), b = up(t, .25, .5), o = { side: 9 * wave(t, .25), neck_nod: 10 }; o.shoulder_r = 25 + 150 * a; o.shoulder_l = 25 + 150 * b; both(o, "shoulder_out", 10, -10); both(o, "elbow", 12); return o } },
  hands: { name: "Hands and feet", at(t) {
    const w = wave(t, .5), v = wave(t, .5, .25), k = up(t, .25), o = { wrist_r: 50 * w, wrist_l: 50 * w, wrist_sway_r: 20 * v, wrist_sway_l: 20 * v, hip_r: 45 * k, knee_r: 30 * k, toes_r: 32 * wave(t, 1) * k, neck_nod: -8 * k };
    both(o, "shoulder_out", 25, -25); both(o, "elbow", 80); return o } },
  flow: { name: "Stretch and twist", at(t) {
    const a = up(t, .125), w = wave(t, .125), k = up(t, .25), o = { twist: 32 * w, side: 10 * w, turn: 25 * w, neck_tilt: 10 * w, palm_r: 80 * w, palm_l: 80 * w, shoulder_out_r: 30 + 125 * a, shoulder_out_l: -30 - 125 * (1 - a), elbow_r: 35 + 30 * k, elbow_l: 35 + 30 * k, wrist_sway_r: 18 * wave(t, .25), wrist_sway_l: 18 * wave(t, .25), hip_out_r: 28 * k * a, hip_out_l: -28 * k * (1 - a), toes_r: -30 * k * a, toes_l: -30 * k * (1 - a) }; return o } },
  turn: { name: "Turn around", at(t) {
    const o = { yaw: (t * 45) % 360, hip_r: 14 * up(t, 1), hip_l: 14 * up(t, 1, .5), knee_r: 28 * up(t, 1), knee_l: 28 * up(t, 1, .5) }; both(o, "shoulder_out", 62, -62); both(o, "elbow_sway", 25, -25); return o } }
};
