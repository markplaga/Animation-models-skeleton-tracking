// An extra camera: tracks the skeleton on this device and sends only the body points to the robots' screen.
import { Remote } from "./link.js";
import { drawSkeleton } from "./skeleton.js";
const $ = i => document.getElementById(i), video = $("video"), view = $("view"), g = view.getContext("2d");
let link = null, tracker = null, stream = null, facing = "environment", state = "connecting", how = null, last = -1, seen = null, error = "", busy = false, loading = 0;

const TOLD = { main: "In use as the front view", good: "Lined up and helping", "lining up": "Lining up. Move around a little.", empty: "I can't see you. Aim this camera at your whole body.", quiet: "Starting…" };
function show() {
  const on = !!stream; $("join").hidden = !!link; $("start").hidden = !link || on; $("tools").hidden = $("view").hidden = !on; $("start").disabled = busy;
  $("name").textContent = how?.n ? "Camera " + how.n : "Extra camera";
  $("msg").textContent = error || (!link ? "Type the code shown on the robots' screen." : state === "nohost" ? "No robots found with this code. Is their screen open?" : state !== "ready" && !link.isDirect ? "Connecting to the robots… The first time can take a minute."
    : !on ? "Connected. Stand this device to your side, then start its camera." : !tracker?.task ? `Getting the body tracker… ${loading}%` : !seen ? TOLD.empty : TOLD[how?.how] ?? "Starting…");
}
function join(code) { if (!/^\d{6}$/.test(code)) { error = "The code has 6 digits."; return show() } error = ""; history.replaceState(null, "", "#" + code); link = new Remote(code, { state: s => { state = s; show() }, how: m => { how = m; show() } }); show() }
$("join").onsubmit = e => { e.preventDefault(); join($("code").value.replace(/\D/g, "")) };
$("leave").onclick = () => { stop(); link?.close(); link = null; how = null; history.replaceState(null, "", location.pathname + location.search); show() };

async function start() {
  if (busy) return; busy = true; error = ""; show();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { say: "This browser only opens the camera on a secure (https) page." });
    stop(); stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    stream.getVideoTracks()[0].onended = () => { stop(); error = "The camera stopped."; show() }; video.srcObject = stream; show(); await video.play(); awake();
    tracker ??= new (await import("./tracker.js")).Tracker(); await tracker.load(p => { loading = Math.round(p * 100); show() });
  } catch (e) {
    console.error(e); const cam = !stream; stop();
    error = e.say ?? (e.name === "NotAllowedError" ? "The camera is blocked. Allow it for this site in your browser's settings, then try again." : cam ? "The camera did not start. Close other apps that use it and try again." : "The body tracker did not start. Check your connection and try again.");
  }
  busy = false; show();
}
function stop() { stream?.getTracks().forEach(t => { t.onended = null; t.stop() }); stream = null; video.srcObject = null; seen = null; last = -1; g.clearRect(0, 0, view.width, view.height) }
$("start").onclick = start; $("flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; start() }; $("stop").onclick = () => { stop(); show() };
async function awake() { try { await navigator.wakeLock?.request("screen") } catch { /* the screen may dim */ } }
document.addEventListener("visibilitychange", () => { if (!document.hidden && stream) { video.play().catch(() => {}); awake() } });

function frame() {
  requestAnimationFrame(frame); if (!stream || video.readyState < 2) return;
  if (video.currentTime !== last) {
    last = video.currentTime;
    try { const at = performance.now(), found = tracker?.task ? tracker.find(video) : undefined; if (found !== undefined) { if (!found !== !seen) queueMicrotask(show); seen = found; link?.pose(at, found?.world ?? null) } }
    catch (e) { console.error(e); stop(); error = "Body tracking stopped working. Start the camera again."; return show() }
    const w = video.videoWidth, h = video.videoHeight; if (view.width !== w || view.height !== h) { view.width = w; view.height = h }
    const flip = facing === "user"; g.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? w : 0, 0); g.drawImage(video, 0, 0, w, h); if (seen) drawSkeleton(g, seen.image, w, h, w / 320);
  }
}
const code = location.hash.slice(1); if (/^\d{6}$/.test(code)) join(code); else show();
addEventListener("hashchange", () => location.reload()); requestAnimationFrame(frame);
window.helper = { get link() { return link }, get how() { return how }, get seen() { return seen } }; // for tests and the console
