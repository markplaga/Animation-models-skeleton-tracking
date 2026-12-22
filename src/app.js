import { BodyReader, CAMERA_LEAN, WoodSolver, BoltSolver } from "./pose.js";
import { person, MOVES } from "./human.js";
import { loadFigure } from "./figure.js";
import { LifeSolver, makeLife } from "./life.js";
import { makeStage } from "./stage.js";
import { Fusion } from "./fuse.js";
import { Host, newCode } from "./link.js";
import { drawSkeleton } from "./skeleton.js";
import { qrcode } from "../vendor/qrcode/qrcode.mjs";

const $ = i => document.getElementById(i), video = $("video");
const set = { source: "demo", who: ["life"], limits: "real", mirror: true, smooth: 35, move: "dance", sound: true };
let stage, dance, figures = {}, tracker = null, stream = null, fileUrl = null, pick = 0;
let t = 0, last = 0, playing = true, lastTime = -1, lastFound = 0, fresh = 0, seen = null, body = null, alone = 0, dirty = false;
const reader = new BodyReader(), fusion = new Fusion(CAMERA_LEAN);
let host = null, news = false; // extra cameras, and whether one sent something since the last look

// ---- messages
let sayTimer = 0;
function say(text, secs = 0) { clearTimeout(sayTimer); const m = $("msg"); if (m.textContent !== text) m.textContent = text; m.hidden = !text; if (secs) sayTimer = setTimeout(() => say(""), secs * 1000) }

// ---- sources
function stopVideo() {
  stream?.getTracks().forEach(k => { k.onended = null; k.stop() }); stream = null;
  video.pause(); video.srcObject = null; video.removeAttribute("src"); video.load(); if (fileUrl) URL.revokeObjectURL(fileUrl); fileUrl = null;
}
function use(source) {
  set.source = source; playing = true; seen = null; lastTime = -1; lastFound = performance.now(); alone = 0; reader.reset(); fusion.reset(); reader.clearLevel(source === "demo" ? 0 : CAMERA_LEAN); show();
}
async function getTracker(mine) {
  if (!tracker) { const m = await import("./tracker.js"); tracker = new m.Tracker() }
  if (tracker.task) return;
  say("Getting the body tracker (about 25 MB)…");
  await tracker.load(p => { if (mine === pick) say(`Getting the body tracker… ${Math.round(p * 100)}%`) });
}
function toDemo(why) { pick++; stopVideo(); use("demo"); say(why ?? "", why ? 8 : 0) }

async function toCamera() {
  const mine = ++pick;
  if (!navigator.mediaDevices?.getUserMedia) return say("This browser only opens the camera on a secure (https) page.", 8);
  say("Allow the camera to start");
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } }) }
  catch (e) {
    if (mine !== pick) return;
    return say(e.name === "NotAllowedError" ? "The camera is blocked. Allow it for this site in your browser's settings, then tap Camera again." : e.name === "NotFoundError" ? host?.cams.size ? "This device has no camera. The extra ones keep working." : "No camera was found. You can add another device's camera in Settings." : "The camera did not start. Close other apps that use it and try again.", 9);
  }
  if (mine !== pick) return s.getTracks().forEach(k => k.stop());
  stopVideo(); stream = s; video.loop = false; video.srcObject = s; use("camera"); keepAwake();
  s.getVideoTracks()[0].onended = () => { if (host?.cams.size) { stopVideo(); fusion.drop("me"); say("This camera stopped. The extra ones keep working.", 6) } else toDemo("The camera stopped.") };
  await begin(mine);
}
async function toFile(f) {
  const mine = ++pick; stopVideo(); refused = false; fileUrl = URL.createObjectURL(f); video.loop = true; video.src = fileUrl; use("video"); await begin(mine);
}
let refused = false; // the browser would not play this video with sound
/** Plays with sound if wanted. The camera is always silent. */
async function playVideo() {
  video.muted = set.source !== "video" || !set.sound || refused;
  try { await video.play() }
  catch (e) { // some browsers only allow sound straight after a tap: play silently and let the sound button turn it on
    if (e.name === "AbortError") return; // paused or replaced meanwhile
    if (e.name !== "NotAllowedError" || video.muted) throw e;
    refused = video.muted = true; show(); await video.play();
  }
}
async function begin(mine) {
  try {
    const wait = set.source === "video" && !tracker?.task; await playVideo(); if (mine !== pick) return;
    if (wait) video.pause(); // so the sound does not run ahead of the robots while the tracker loads
    await getTracker(mine); if (mine !== pick) return;
    if (wait) { video.currentTime = 0; if (playing) await playVideo() }
    if (mine === pick) { lastFound = performance.now(); say(refused ? "Tap the speaker button for sound" : set.source === "video" ? "" : "Stand back so your whole body shows", refused ? 6 : 4) }
  }
  catch (e) {
    if (mine !== pick) return; console.error(e);
    toDemo(video.error || e.name === "NotSupportedError" ? "This video cannot be played here. Try an MP4 or MOV." : "The body tracker did not start. Check your connection and try again.");
  }
}
async function keepAwake() { try { await navigator.wakeLock?.request("screen") } catch { /* the screen may dim; nothing else changes */ } }
document.addEventListener("visibilitychange", () => { if (document.hidden) return; last = 0; if (set.source !== "demo") { if (playing && (stream || (fileUrl && tracker?.task))) playVideo().catch(() => {}); if (stream) keepAwake() } });

// ---- one step: landmarks -> body -> joints
function advance(dt) {
  if (set.source === "demo") { if (playing) t += dt; seen = person(MOVES[set.move].at(t, dance)); fresh = dt; return true }
  const now = performance.now(), extra = set.source === "camera" && host?.cams.size > 0; let found, mine = false;
  if (tracker?.task && video.readyState >= 2 && video.currentTime !== lastTime) { lastTime = video.currentTime; found = tracker.find(video); mine = found !== undefined; if (mine && set.source === "camera") { const first = found && !fusion.views.get("me")?.frames.length; fusion.add("me", now, found?.world ?? null); if (first) fusion.lead("me") } }
  if (extra) {
    if (!mine && !news && now - (advance.at ?? 0) < 100) return false; news = false;
    const world = fusion.read(now); found = world && { world, image: stream ? (mine ? found?.image : seen?.image) : null };
  } else if (!tracker?.task) { seen = null; return true } // stand at ease while the tracker loads
  else if (!mine) return false;
  fresh = Math.min(.2, (now - (advance.at ?? now - 33)) / 1000); advance.at = now;
  if (found) { lastFound = now; if (alone) { alone = 0; say("") } }
  else if (now - lastFound > 1500 && !alone) { alone = 1; say("I can't see you. Step into view.") }
  // Keep the last pose through a short dropout, then relax to standing.
  seen = found ?? (now - lastFound > 500 ? null : seen); return !!found || now - lastFound > 500;
}
const active = () => set.who;
function move(dt) {
  const smoothing = set.smooth / 100, limits = set.limits === "real";
  if (advance(dt) || dirty) { // settings also apply while a video is paused
    dirty = false;
    body = reader.read(seen?.world ?? null, { mirror: set.mirror, smoothing, dt: fresh || 1 / 60 });
    if (body) for (const n of active()) figures[n].q = figures[n].solver.solve(body, limits);
  }
  if (body) for (const n of active()) if (figures[n].q) figures[n].fig.follow(figures[n].q, body, dt, smoothing);
}

// ---- small preview
const pv = $("preview"), g = pv.getContext("2d");
function preview() {
  const demo = set.source === "demo", bare = demo || (set.source === "camera" && !stream), vw = bare ? 3 : video.videoWidth, vh = bare ? 4 : video.videoHeight; if (!vw || !vh) return;
  const k = 320 / Math.max(vw, vh), w = Math.round(vw * k), h = Math.round(vh * k); if (pv.width !== w || pv.height !== h) { pv.width = w; pv.height = h }
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#451513"; g.fillRect(0, 0, w, h);
  if (set.mirror) g.setTransform(-1, 0, 0, 1, w, 0);
  if (!bare && video.readyState >= 2) g.drawImage(video, 0, 0, w, h);
  // With only extra cameras there is no picture here, so draw the body points alone.
  const L = seen?.image ?? (stream || demo ? null : seen?.world.map(p => ({ x: .5 + p.x * .42 * h / w, y: .52 + p.y * .42, visibility: p.visibility })));
  if (L) drawSkeleton(g, L, w, h);
}

// ---- controls
// Where they stand, and how wide the view must be. Staggered front to back so that stretched arms pass each other.
const SPOTS = { life: [390, { life: [0, 0] }], wood: [390, { wood: [0, 0] }], bolt: [390, { bolt: [0, 0] }], "wood,bolt": [640, { wood: [128, 0], bolt: [-190, 0] }],
  "life,wood": [660, { life: [-140, -70], wood: [140, 70] }], "life,bolt": [620, { life: [118, 0], bolt: [-185, 0] }], "life,wood,bolt": [740, { life: [-5, -150], wood: [185, 70], bolt: [-195, 70] }] };
const press = (id, v) => { for (const b of $(id).querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.v === v) };
function show() {
  dirty = true;
  press("source", set.source); for (const b of $("who").children) b.setAttribute("aria-pressed", set.who.includes(b.dataset.v)); press("limits", set.limits);
  $("mirror").checked = set.mirror; $("smooth").value = set.smooth; $("smoothv").textContent = set.smooth + "%"; $("move").value = set.move;
  $("move").hidden = set.source !== "demo"; $("sound").hidden = set.source !== "video"; $("sound").setAttribute("aria-pressed", set.sound && !refused); $("play").hidden = set.source === "camera"; $("play").dataset.on = playing; $("play").setAttribute("aria-label", playing ? "Pause" : "Play");
  if (figures.wood) {
    const [wide, spots] = SPOTS[["life", "wood", "bolt"].filter(n => set.who.includes(n)).join()]; stage.view.width = wide;
    for (const n in figures) { const f = figures[n].fig, at = spots[n]; f.root.visible = !!at; if (at) [f.x, f.y] = at }
  }
  try { localStorage.setItem("copycat2", JSON.stringify({ ...set, source: "demo" })) } catch { /* private browsing */ }
  layout();
}
function layout() {
  const full = document.body.classList.contains("immersive"), dock = $("dock").getBoundingClientRect(), open = !$("panel").hidden && !full;
  if (!full) document.documentElement.style.setProperty("--dock", innerHeight - dock.top + "px");
  if (!stage) return; const v = stage.view, side = open && innerWidth > 800, p = $("panel").getBoundingClientRect();
  v.top = full ? 24 : Math.min(76, innerHeight * .15); v.right = side ? p.width + 20 : 0; v.bottom = full ? 24 : (open && !side && innerHeight > 480 ? innerHeight - p.top : innerHeight - dock.top) + 8;
}
const on = (id, fn) => $(id).addEventListener("click", e => { const v = e.target.closest("button")?.dataset.v; if (v) fn(v) });
on("source", v => { if (v === "demo") toDemo(); else if (v === "camera") toCamera(); else $("file").click() });
on("who", v => { const w = set.who.includes(v) ? set.who.filter(n => n !== v) : [...set.who, v]; if (w.length) set.who = w; show() }); // at least one stays
on("limits", v => { set.limits = v; show() });
$("file").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) toFile(f) };
$("move").onchange = e => { set.move = e.target.value; t = 0; playing = true; show() };
$("mirror").onchange = e => { set.mirror = e.target.checked; reader.reset(); show() };
$("smooth").oninput = e => { set.smooth = +e.target.value; show() };
$("play").onclick = () => { playing = !playing; if (set.source === "video") { if (!playing) video.pause(); else if (tracker?.task) playVideo().catch(() => {}) } show() };
$("sound").onclick = () => { set.sound = refused || !set.sound; refused = false; video.muted = !set.sound; show(); if (playing && tracker?.task && video.paused) playVideo().catch(() => {}) };
$("level").onclick = () => { if (set.source === "demo") return say("This is for the camera and videos", 3); say(reader.level() ? "Set. This stance now counts as upright." : "Step into view first", 3) };
$("gear").onclick = () => { const p = $("panel"); p.hidden = !p.hidden; $("gear").setAttribute("aria-expanded", !p.hidden); document.body.classList.toggle("panel-open", !p.hidden); layout() };
$("look").onclick = () => { stage.resetView(); $("look").hidden = true };

// ---- extra cameras
const HOW = { main: "Front view", good: "Lined up", "lining up": "Lining up. Move around a little.", empty: "Can't see you", quiet: "No picture yet" };
let linked = "connecting";
function connect(code) {
  host = new Host(code, {
    state: s => { linked = s; cameras() }, code: c => { try { sessionStorage.setItem("copycat-code", c) } catch { /* no reload memory */ } drawCode() },
    joined: () => cameras(), left: cam => { fusion.drop(cam); cameras(); if (!host.cams.size && set.source === "camera" && !stream) toDemo("The extra cameras left.") },
    skeleton: (cam, at, world) => {
      if (set.source === "demo" && world) { pick++; use("camera"); say("Following the extra camera. Tap Camera to add this device's.", 6) } // a screen with no camera of its own
      if (set.source !== "camera") return; fusion.add(cam, at, world); news = true;
    },
  });
  try { sessionStorage.setItem("copycat-code", code) } catch { /* private browsing */ }
}
function drawCode() {
  const url = new URL("camera.html" + location.search, location.href); url.hash = host.code; const q = qrcode(0, "M"); q.addData(url.href); q.make();
  const n = q.getModuleCount(), c = $("qr"), k = 6, m = 3, x = c.getContext("2d"); c.width = c.height = (n + 2 * m) * k; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#2c0f0d";
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + m) * k, (i + m) * k, k, k);
  $("where").textContent = (url.host + url.pathname).replace(/\/camera\.html$/, "/camera.html"); $("paircode").textContent = host.code.replace(/(...)/, "$1 ");
}
function cameras() {
  if (!host) return; const now = performance.now(), n = host.cams.size; $("extra").textContent = n ? `${n} connected` : "See you from more sides"; $("cams").textContent = n ? "Manage" : "Add";
  if (!$("pair").open) return;
  const all = [...(stream && set.source === "camera" ? [["me", "This device"]] : []), ...[...host.cams].map(([cam, c]) => [cam, "Camera " + c.n])].map(([cam, name]) => [cam, name, fusion.status(cam, now)]);
  $("linkstate").textContent = linked === "ready" ? (n ? "" : "Ready. Waiting for a camera…") : n ? "" : "Connecting… The first time can take a minute."; $("linkstate").hidden = !$("linkstate").textContent;
  const key = JSON.stringify(all); if (cameras.key === key) return; cameras.key = key;
  $("camlist").replaceChildren(...all.map(([cam, name, how]) => {
    const li = document.createElement("li"), s = document.createElement("span"), small = document.createElement("small"); s.textContent = name; small.textContent = HOW[how]; s.append(small); li.append(s);
    if (how === "good") { const b = document.createElement("button"); b.className = "btn"; b.textContent = "Make front"; b.onclick = () => { fusion.lead(cam); reader.reset(); cameras() }; li.append(b) } return li;
  }));
}
setInterval(() => { if (!host) return; const now = performance.now(); host.tell(cam => fusion.status(cam, now)); cameras() }, 1000);
$("cams").onclick = () => { if (!host) connect(newCode()); drawCode(); cameras.key = ""; $("pair").showModal(); cameras() };
$("paired").onclick = () => $("pair").close();

// Full screen. iPhone Safari cannot make a page full screen, so there it hides every control instead.
function immersive(v) {
  document.body.classList.toggle("immersive", v); $("exit").hidden = !v; layout();
  if (v) { keepAwake(); $("exit").focus({ preventScroll: true }); document.documentElement.requestFullscreen?.().catch(() => {}) }
  else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $("full").focus({ preventScroll: true }) }
}
$("full").onclick = () => immersive(true); $("exit").onclick = () => immersive(false);
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.body.classList.contains("immersive")) immersive(false) });
addEventListener("keydown", e => {
  if (e.key === "Escape" && document.body.classList.contains("immersive")) immersive(false);
  if (e.code === "Space" && !/BUTTON|SELECT|INPUT/.test(e.target.tagName) && set.source !== "camera") { e.preventDefault(); $("play").click() }
});
addEventListener("resize", layout);

// ---- start
function frame(now) {
  requestAnimationFrame(frame); const dt = last ? Math.min(.1, (now - last) / 1000) : 1 / 60; last = now;
  try { move(dt) } catch (e) { console.error(e); if (set.source !== "demo") toDemo("Body tracking stopped working. Tap the source again to retry.") }
  preview(); stage.render(dt);
}
try {
  const get = f => fetch(new URL(f, import.meta.url)).then(r => { if (!r.ok) throw new Error(f); return r.json() });
  const [robots, moves] = await Promise.all([get("../data/robots.json"), get("../data/dance.json")]); dance = moves;
  try { const s = JSON.parse(localStorage.getItem("copycat2") ?? "{}"); for (const k in set) if (typeof s[k] === typeof set[k]) set[k] = s[k] } catch { /* start fresh */ }
  if (!MOVES[set.move]) set.move = "dance"; set.who = Array.isArray(set.who) ? ["life", "wood", "bolt"].filter(n => set.who.includes(n)) : []; if (!set.who.length) set.who = ["life"];
  for (const [k, m] of Object.entries(MOVES)) $("move").add(new Option(m.name, k));
  stage = makeStage($("stage")); stage.view.moved = () => { $("look").hidden = false };
  for (const [n, S] of [["wood", WoodSolver], ["bolt", BoltSolver]]) { const fig = loadFigure(robots[n]); stage.scene.add(fig.root); figures[n] = { fig, solver: new S(robots[n].joints), q: null } }
  { const fig = makeLife(); stage.scene.add(fig.root); figures.life = { fig, solver: new LifeSolver(), q: null } }
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) playing = false;
  try { const c = sessionStorage.getItem("copycat-code"); if (/^\d{6}$/.test(c)) connect(c) } catch { /* no memory of a code */ } // after a reload, the extra cameras find this page again
  show(); say(""); requestAnimationFrame(frame); document.fonts?.ready.then(layout);
  window.app = { set, figures, reader, get tracker() { return tracker }, get body() { return body }, get seen() { return seen }, fusion, get host() { return host }, get t() { return t }, set t(v) { t = v } }; // for tests and the console
} catch (e) { console.error(e); say("The robots did not load. This page needs WebGL and a web address (not a file on disk).") }
