// The room, lights and camera, from reference/robot-dance.html, with soft room reflections added.
import * as T from "../vendor/three/three.module.min.js";
import { RoomEnvironment } from "../vendor/three/RoomEnvironment.js";
import { surface, setPhoto } from "./looks.js";
import { makeRoom } from "./room.js";

const rad = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z);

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

  // dance floor: a round plinth with plywood tiles
  const TILE = 74, floor = new T.Group(); scene.add(floor);
  const cyl = (r, h, z, c) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, h, 96), surface(new T.MeshStandardMaterial({ color: c, roughness: .8, envMapIntensity: .3 }))); m.rotation.x = Math.PI / 2; m.position.z = z; m.receiveShadow = true; floor.add(m) };
  cyl(486, 26, -24, "#e9b23c"); cyl(530, 30, -50, "#451513"); cyl(9000, 2, -66, "#8c3832");
  const geo = new T.BoxGeometry(TILE - 3, TILE - 3, 10), pal = ["#f2bd45", "#e2674a", "#2f918c", "#cfae78", "#8a5a36"], spots = pal.map(() => []);
  for (let i = -7; i < 7; i++) for (let j = -7; j < 7; j++) {
    const x = (i + .5) * TILE, y = (j + .5) * TILE; if (Math.hypot(Math.abs(x) + TILE / 2, Math.abs(y) + TILE / 2) > 480) continue;
    spots[(i * 7 + j * 5 + 70) % 4 === 0 ? ((i * 3 + j * 11) % 3 + 3) % 3 : (i + j) & 1 ? 3 : 4].push([x, y]);
  }
  spots.forEach((s, n) => { // one draw call for each color keeps phones cool
    const m = new T.InstancedMesh(geo, surface(new T.MeshStandardMaterial({ color: pal[n], roughness: .5, envMapIntensity: .45, emissive: n < 3 ? pal[n] : "#000", emissiveIntensity: .1 }), { roughness: .36, envMapIntensity: .28 }), s.length), at = new T.Matrix4();
    s.forEach(([x, y], k) => m.setMatrixAt(k, at.makeTranslation(x, y, -5.2))); m.receiveShadow = true; m.frustumCulled = false; floor.add(m);
  });

  // strings of bulbs all the way round, outside the camera's path
  const ring = new T.Group(); scene.add(ring);
  {
    const N = 10, g = new T.SphereGeometry(.0095, 12, 10), wire = [], bulbs = ["#ffcf6b", "#ff9a7a", "#8fe3d9"].map(c => [new T.MeshBasicMaterial({ color: c }), []]);
    const post = new T.MeshStandardMaterial({ color: "#451513", roughness: .9 });
    for (let k = 0; k < N; k++) {
      const a = k / N * 2 * Math.PI, b = (k + 1) / N * 2 * Math.PI, p = [Math.cos(a), Math.sin(a)], q = [Math.cos(b), Math.sin(b)];
      const m = new T.Mesh(new T.CylinderGeometry(.0045, .006, .4, 10), post); m.rotation.x = Math.PI / 2; m.position.set(p[0], p[1], .2); ring.add(m);
      const f = new T.Mesh(new T.CylinderGeometry(.03, .036, .02, 20), post); f.rotation.x = Math.PI / 2; f.position.set(p[0], p[1], .01); ring.add(f);
      for (let s = 0; s <= 10; s++) { const u = s / 10, x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u, z = .385 - .36 * u * (1 - u); if (s) wire.push(V(x, y, z)); if (s < 10) wire.push(V(x, y, z)); if (s % 2) bulbs[(k * 5 + (s >> 1)) % 3][1].push([x, y, z - .014]) }
    }
    for (const [mat, at] of bulbs) { const m = new T.InstancedMesh(g, mat, at.length), M = new T.Matrix4(); at.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(...p))); m.frustumCulled = false; ring.add(m) }
    ring.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(wire), new T.LineBasicMaterial({ color: "#451513" })));
  }

  // ---- where they live: the dance floor, or a table in the living room
  let room = null, loading = null, place = "stage", lift = 8;
  async function live(where, photo) {
    place = where; if (where !== "stage" && !room) { room = await (loading ??= makeRoom(gl).catch(e => { loading = null; throw e })); if (!room.root.parent) scene.add(room.root); if (place !== where) return }
    const env = room?.show(where) ?? null, home = !!env; floor.visible = ring.visible = !home; scene.environment = env ?? studio; cam.fov = home ? 36 : 30; lift = home ? 11 : 8; over.visible = home;
    sky.intensity = home ? .12 : photo ? .15 : .75; sky.groundColor.set(home ? "#5b3a26" : "#8a4038"); gl.toneMappingExposure = home ? 1 : 1.05;
    key.color.set(home ? "#ffe0b8" : "#fff0d4"); key.intensity = home ? 4.6 : photo ? 4.2 : 2.7; key.position.set(...(home ? [-720, -560, 800] : [-420, -760, 900])); over.intensity = 2; back.color.set(home ? (where === "table" ? "#8fb2ff" : "#ffc98f") : "#ffd9a0"); back.intensity = home ? 1.2 : photo ? .7 : 1.5;
    setPhoto(photo);
  }
  /** Where a point of the scene is on the page: [x, y]. */
  const flat = V(0, 0, 0), project = (x, y, z) => { flat.set(x, y, z).project(cam); return [(flat.x + 1) / 2 * W, (1 - flat.y) / 2 * H] };

  // camera: fits the figures into the space the controls leave free
  const look = { a: 0, e: 0, z: 1 }, view = { width: 320, tall: 400, top: 60, bottom: 60, right: 0, front: 0, moved: () => {}, tapped: () => {} };
  let W = 0, H = 0, wide = 320, tall = 400;
  let slow = 0, sharp = Math.min(devicePixelRatio, 2);
  function render(dt) {
    // If the device cannot keep up, draw a little less finely.
    slow = dt > .038 && dt <= .1 ? slow + 1 : Math.max(0, slow - 2); if (slow > 70 && sharp > 1.25) { sharp = Math.max(1.25, sharp - .35); gl.setPixelRatio(sharp); W = slow = 0 }
    const w = innerWidth, h = innerHeight; if (w !== W || h !== H) { W = w; H = h; gl.setSize(w, h, false) }
    { const k = dt ? 1 - Math.exp(-dt * 5) : 1; wide += (view.width - wide) * k; tall += (view.tall - tall) * k }
    const useW = Math.max(120, w - view.right), useH = Math.max(h * .35, h - view.top - view.bottom), tan = Math.tan(cam.fov / 2 * rad);
    const d = (Math.max(tall / 2 / tan * h / useH, wide / 2 / tan * h / useW) + 90 + view.front) * look.z, az = -9 * rad + look.a, el = lift * rad + look.e, m = V(0, 0, tall * .44);
    cam.position.set(m.x + Math.sin(az) * Math.cos(el) * d, m.y - Math.cos(az) * Math.cos(el) * d, m.z + Math.sin(el) * d); cam.lookAt(m);
    cam.aspect = w / h; cam.setViewOffset(w, h, view.right / 2, (view.bottom - view.top) / 2, w, h); cam.updateProjectionMatrix();
    ring.scale.setScalar(Math.max(1500, d * 1.45)); ring.position.z = -66; gl.render(scene, cam);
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
