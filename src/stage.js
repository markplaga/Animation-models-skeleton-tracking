// The room, lights and camera, from reference/robot-dance.html, with soft room reflections added.
import * as T from "../vendor/three/three.module.min.js";
import { RoomEnvironment } from "../vendor/three/RoomEnvironment.js";
import { surface, setPhoto } from "./looks.js";
import { makeRoom } from "./room.js";

const pink = new T.Color("#ff5f9e"), rad = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z);

export function makeStage(canvas) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new T.Scene(); scene.background = new T.Color("#7d2f2b");
  const cam = new T.PerspectiveCamera(30, 1, 20, 12000); cam.up.set(0, 0, 1);
  { const room = new RoomEnvironment(gl), pm = new T.PMREMGenerator(gl); room.rotation.x = Math.PI / 2; scene.environment = pm.fromScene(room, .04).texture; pm.dispose(); room.dispose?.() }
  const sky = new T.HemisphereLight("#fff1dc", "#8a4038", .75), studio = scene.environment; scene.add(sky);
  const key = new T.DirectionalLight("#fff0d4", 2.7); key.position.set(-420, -760, 900); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -640, right: 640, top: 640, bottom: -640, near: 200, far: 2400 }); key.shadow.normalBias = .8; key.shadow.bias = -.0004; key.shadow.radius = .13; scene.add(key);
  // In the room a second, wide light from the ceiling grounds everything it touches.
  const over = new T.DirectionalLight("#ffe6c8", 0); over.position.set(140, -120, 1100); over.castShadow = true; over.shadow.mapSize.set(1024, 1024); Object.assign(over.shadow.camera, { left: -640, right: 640, top: 640, bottom: -640, near: 300, far: 1500 }); over.shadow.normalBias = 1.2; over.shadow.bias = -.0006; over.shadow.radius = .4; over.visible = false; scene.add(over);
  const back = new T.DirectionalLight("#ffd9a0", 1.5); back.position.set(500, 800, 620); scene.add(back);

  // a plain floor, only seen when the pictures of the rooms cannot be fetched
  const floor = new T.Group(); scene.add(floor);
  for (const [r, h, z, c] of [[530, 30, -15, "#451513"], [9000, 2, -31, "#8c3832"]]) { const m = new T.Mesh(new T.CylinderGeometry(r, r, h, 96), surface(new T.MeshStandardMaterial({ color: c, roughness: .8, envMapIntensity: .3 }))); m.rotation.x = Math.PI / 2; m.position.z = z; m.receiveShadow = true; floor.add(m) }
  const rim = new T.DirectionalLight("#4fc3e0", 0); rim.position.set(-700, 620, 420); scene.add(rim); // the lounge's second color

  // ---- where they live: a table or desk in the living room, or the dance floor in the lounge
  let room = null, loading = null, place = "", lift = 8, fine = false, clock = 0;
  const LIGHT = { // key, over, back, rim: [color, strength]
    table: { key: ["#ffe0b8", 4.6], over: 2, back: ["#8fb2ff", 1.2], rim: 0, at: [-720, -560, 800] }, desk: { key: ["#ffe0b8", 4.6], over: 2, back: ["#ffc98f", 1.2], rim: 0, at: [-720, -560, 800] },
    stage: { key: ["#ffe3c2", 4.4], over: 1.5, back: ["#ff5f9e", 1.1], rim: 1.1, at: [-460, -760, 860] }, plain: { key: ["#fff0d4", 2.7], over: 0, back: ["#ffd9a0", 1.5], rim: 0, at: [-420, -760, 900] } };
  async function live(where, photo) {
    place = where; let ok = true;
    try { room ??= await (loading ??= makeRoom(gl).catch(e => { loading = null; throw e })); if (!room.root.parent) { room.root.visible = false; scene.add(room.root) } await room.ready(where) } catch (e) { ok = e }
    if (place !== where) return; if (ok !== true) place = "plain"; const env = room?.show(place) ?? null, home = !!env, L = LIGHT[place];
    floor.visible = !home; scene.environment = env ?? studio; cam.fov = home ? 36 : 30; lift = home ? 11 : 8; over.visible = L.over > 0; gl.toneMappingExposure = home ? 1 : 1.05; fine = photo;
    sky.intensity = home ? .12 : .75; sky.groundColor.set(home ? "#5b3a26" : "#8a4038"); key.color.set(L.key[0]); key.intensity = L.key[1]; key.position.set(...L.at); over.intensity = L.over; back.color.set(L.back[0]); back.intensity = L.back[1]; rim.intensity = L.rim;
    setPhoto(photo); if (ok !== true) throw ok;
  }
  /** Where a point of the scene is on the page: [x, y]. */
  const flat = V(0, 0, 0), project = (x, y, z) => { flat.set(x, y, z).project(cam); return [(flat.x + 1) / 2 * W, (1 - flat.y) / 2 * H] };

  // camera: fits the figures into the space the controls leave free
  const look = { a: 0, e: 0, z: 1 }, view = { width: 320, tall: 400, top: 60, bottom: 60, right: 0, front: 0, moved: () => {}, tapped: () => {} };
  let W = 0, H = 0, wide = 320, tall = 400;
  let tired = false, slow = 0, sharp = Math.min(devicePixelRatio, 2);
  function render(dt) {
    // If the device cannot keep up, draw a little less finely.
    slow = dt > .038 && dt <= .1 ? slow + 1 : Math.max(0, slow - 2); if (slow > 70 && sharp > 1.25) { sharp = Math.max(1.25, sharp - .35); tired = sharp < 1.3; gl.setPixelRatio(sharp); W = slow = 0 }
    const w = innerWidth, h = innerHeight; if (w !== W || h !== H) { W = w; H = h; gl.setSize(w, h, false) }
    { const k = dt ? 1 - Math.exp(-dt * 5) : 1; wide += (view.width - wide) * k; tall += (view.tall - tall) * k }
    const useW = Math.max(120, w - view.right), useH = Math.max(h * .35, h - view.top - view.bottom), tan = Math.tan(cam.fov / 2 * rad);
    const d = (Math.max(tall / 2 / tan * h / useH, wide / 2 / tan * h / useW) + 90 + view.front) * look.z, az = -9 * rad + look.a, el = lift * rad + look.e, m = V(0, 0, tall * .44);
    cam.position.set(m.x + Math.sin(az) * Math.cos(el) * d, m.y - Math.cos(az) * Math.cos(el) * d, m.z + Math.sin(el) * d); cam.lookAt(m);
    cam.aspect = w / h; cam.setViewOffset(w, h, view.right / 2, (view.bottom - view.top) / 2, w, h); cam.updateProjectionMatrix();
    if (place === "stage" && room?.root.visible) { back.color.copy(room.tick(clock += dt)).lerp(pink, .55); room.mirror(scene, cam, fine && !tired) } gl.render(scene, cam);
  }
  { // drag to look around, pinch or scroll to zoom
    const pt = new Map(); let gap = 0;
    const zoom = k => { look.z = Math.min(1.8, Math.max(.45, look.z * k)) };
    let tap = null;
    canvas.onpointerdown = e => { tap = pt.size ? null : [e.clientX, e.clientY, e.timeStamp]; canvas.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); gap = 0 };
    canvas.onpointermove = e => {
      const p = pt.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (tap) { if (Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 9) return; tap = null }
      if (pt.size === 2) { const [a, b] = [...pt.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(gap / g); gap = g } else { look.a -= dx * .008; look.e = Math.min(1.1, Math.max(-.12, look.e + dy * .006)) } view.moved();
    };
    canvas.onpointerup = canvas.onpointercancel = e => { pt.delete(e.pointerId); gap = 0; if (tap && e.type === "pointerup" && e.timeStamp - tap[2] < 500) view.tapped(e.clientX, e.clientY); tap = null };
    canvas.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(e.deltaY * .001)); view.moved() }, { passive: false });
    canvas.addEventListener("gesturestart", e => e.preventDefault());
  }
  return { scene, view, render, live, project, gl, get azimuth() { return -9 + look.a / rad }, resetView() { Object.assign(look, { a: 0, e: 0, z: 1 }) } };
}
