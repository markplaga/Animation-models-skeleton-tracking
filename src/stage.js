// The room, lights and camera, from reference/robot-dance.html, with soft room reflections added.
import * as T from "../vendor/three/three.module.min.js";
import { RoomEnvironment } from "../vendor/three/RoomEnvironment.js";

const rad = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z);

export function makeStage(canvas) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new T.Scene(); scene.background = new T.Color("#7d2f2b");
  const cam = new T.PerspectiveCamera(30, 1, 20, 12000); cam.up.set(0, 0, 1);
  { const room = new RoomEnvironment(gl), pm = new T.PMREMGenerator(gl); room.rotation.x = Math.PI / 2; scene.environment = pm.fromScene(room, .04).texture; pm.dispose(); room.dispose?.() }
  scene.add(new T.HemisphereLight("#fff1dc", "#8a4038", .75));
  const key = new T.DirectionalLight("#fff0d4", 2.7); key.position.set(-420, -760, 900); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -480, right: 480, top: 480, bottom: -480, near: 200, far: 2400 }); key.shadow.normalBias = .8; key.shadow.bias = -.0004; key.shadow.radius = 3; scene.add(key);
  const back = new T.DirectionalLight("#ffd9a0", 1.5); back.position.set(500, 800, 620); scene.add(back);

  // dance floor: a round plinth with plywood tiles
  const TILE = 74, floor = new T.Group(); scene.add(floor);
  const cyl = (r, h, z, c) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, h, 96), new T.MeshStandardMaterial({ color: c, roughness: .8, envMapIntensity: .3 })); m.rotation.x = Math.PI / 2; m.position.z = z; m.receiveShadow = true; floor.add(m) };
  cyl(486, 26, -24, "#e9b23c"); cyl(530, 30, -50, "#451513"); cyl(9000, 2, -66, "#8c3832");
  const geo = new T.BoxGeometry(TILE - 3, TILE - 3, 10), pal = ["#f2bd45", "#e2674a", "#2f918c", "#cfae78", "#8a5a36"], spots = pal.map(() => []);
  for (let i = -7; i < 7; i++) for (let j = -7; j < 7; j++) {
    const x = (i + .5) * TILE, y = (j + .5) * TILE; if (Math.hypot(Math.abs(x) + TILE / 2, Math.abs(y) + TILE / 2) > 480) continue;
    spots[(i * 7 + j * 5 + 70) % 4 === 0 ? ((i * 3 + j * 11) % 3 + 3) % 3 : (i + j) & 1 ? 3 : 4].push([x, y]);
  }
  spots.forEach((s, n) => { // one draw call for each color keeps phones cool
    const m = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ color: pal[n], roughness: .5, envMapIntensity: .45, emissive: n < 3 ? pal[n] : "#000", emissiveIntensity: .1 }), s.length), at = new T.Matrix4();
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

  // camera: fits the figures into the space the controls leave free
  const look = { a: 0, e: 0, z: 1 }, view = { width: 320, top: 60, bottom: 60, right: 0, moved: () => {} };
  let W = 0, H = 0, wide = 320;
  function render(dt) {
    const w = innerWidth, h = innerHeight; if (w !== W || h !== H) { W = w; H = h; gl.setSize(w, h, false) }
    wide += (view.width - wide) * (dt ? 1 - Math.exp(-dt * 5) : 1);
    const useW = Math.max(120, w - view.right), useH = Math.max(h * .35, h - view.top - view.bottom), tan = Math.tan(cam.fov / 2 * rad), tall = 400;
    const d = (Math.max(tall / 2 / tan * h / useH, wide / 2 / tan * h / useW) + 90) * look.z, az = -9 * rad + look.a, el = 8 * rad + look.e, m = V(0, 0, 176);
    cam.position.set(m.x + Math.sin(az) * Math.cos(el) * d, m.y - Math.cos(az) * Math.cos(el) * d, m.z + Math.sin(el) * d); cam.lookAt(m);
    cam.aspect = w / h; cam.setViewOffset(w, h, view.right / 2, (view.bottom - view.top) / 2, w, h); cam.updateProjectionMatrix();
    ring.scale.setScalar(Math.max(1500, d * 1.45)); ring.position.z = -66; gl.render(scene, cam);
  }
  { // drag to look around, pinch or scroll to zoom
    const pt = new Map(); let gap = 0;
    const zoom = k => { look.z = Math.min(1.8, Math.max(.45, look.z * k)) };
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); gap = 0 };
    canvas.onpointermove = e => {
      const p = pt.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
      if (pt.size === 2) { const [a, b] = [...pt.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(gap / g); gap = g } else { look.a -= dx * .008; look.e = Math.min(1.1, Math.max(-.12, look.e + dy * .006)) } view.moved();
    };
    canvas.onpointerup = canvas.onpointercancel = e => { pt.delete(e.pointerId); gap = 0 };
    canvas.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(e.deltaY * .001)); view.moved() }, { passive: false });
    canvas.addEventListener("gesturestart", e => e.preventDefault());
  }
  return { scene, view, render, resetView() { Object.assign(look, { a: 0, e: 0, z: 1 }) } };
}
