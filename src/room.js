// The living room where the robots live: a photographed loft all round (blurred by tools/blur_room.py), with a real-size coffee table and desk in it.
// Units are mm and Z is up. The top of whichever piece the robots stand on is at z = 0.
import * as T from "../vendor/three/three.module.min.js";
import { surface } from "./looks.js";
const V = (x, y, z) => new T.Vector3(x, y, z), EYE = 1500, FAR = 5200; // the photo was taken from about eye height

// high: table top above the floor. face: which part of the photo is behind the robots (0..1 across it).
export const PLACES = { table: { high: 430, face: .165 }, desk: { high: 740, face: .775 } };

const PHOTO = (env) => new T.ShaderMaterial({
  side: T.DoubleSide, toneMapped: false, depthWrite: !env, uniforms: { map: { value: null }, eye: { value: V(0, 0, 0) }, face: { value: 0 }, foot: { value: new T.Vector3(600, 320, 0) } },
  vertexShader: "varying vec3 at; void main(){at=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `varying vec3 at; uniform sampler2D map; uniform vec3 eye,foot; uniform float face;
  vec3 look(vec2 a){vec3 c=texture2D(map,vec2(fract(a.x/6.28318+face),clamp(a.y/3.14159+.5,.002,.998))).rgb;return c;}
  void main(){ vec3 d=normalize(at-eye); vec2 a=vec2(atan(d.x,d.y),asin(d.z));
  ${env ? "vec3 c=look(a); float l=dot(c,vec3(.3,.6,.1)); gl_FragColor=vec4(c*(.26+2.6*l*l*l),1.);" : `
   vec3 c=look(a);
   vec2 e=max(abs(at.xy)-foot.xy,0.); if(at.z<foot.z+5.)c*=1.-.62*exp(-length(e)/170.); // the table's own shade on the rug
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>`}
  }`
});

/** A box with rounded edges, centered in x and y, from z = 0 up. */
function slab(w, d, h, r = 8, b = 2) {
  const s = new T.Shape(), x = w / 2 - b, y = d / 2 - b; r = Math.max(.1, r - b);
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return new T.ExtrudeGeometry(s, { depth: h - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 8 }).translate(0, 0, b);
}
const lathe = p => new T.LatheGeometry(p.map(q => new T.Vector2(...q)), 64).rotateX(Math.PI / 2);
const paint = (color, roughness = .6, more = {}) => surface(new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide, ...more }));
const put = (to, geo, mat, x = 0, y = 0, z = 0, turn = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = turn; m.castShadow = m.receiveShadow = true; to.add(m); return m };
const rod = (to, a, b, r, mat) => { const m = put(to, new T.CylinderGeometry(r, r, a.distanceTo(b), 20), mat); m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return m };

function top(wood, light) { // the photographed wood, with its grain along the table
  const tex = wood.clone(); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.setScalar(1 / 640); tex.rotation = Math.PI / 2; tex.anisotropy = 8; tex.colorSpace = T.SRGBColorSpace; tex.needsUpdate = true;
  const rel = tex.clone(); rel.colorSpace = T.NoColorSpace; rel.needsUpdate = true;
  const m = surface(new T.MeshPhysicalMaterial({ map: tex, bumpMap: rel, bumpScale: 2, roughness: .5, envMapIntensity: .8 }), { clearcoat: .25, clearcoatRoughness: .32 });
  // The photo is of dark wood: brighten it, and for the desk turn it into oak.
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
    ${light ? "float l=sqrt(dot(diffuseColor.rgb,vec3(.5,.35,.15)));diffuseColor.rgb=mix(vec3(.16,.075,.03),vec3(.62,.40,.215),smoothstep(.05,.36,l));" : "diffuseColor.rgb=pow(diffuseColor.rgb,vec3(.8))*vec3(1.55,1.75,1.9);"}`) }; m.customProgramCacheKey = () => "top" + light;
  return m;
}
function plant(to, x, y, k = 1) {
  const pot = paint("#d9d2c4", .85), soil = paint("#2a1c14", 1), leaf = [paint("#3c6b35", .5), paint("#4f8040", .5), paint("#2f5a33", .5)], g = new T.Group(); g.position.set(x, y, 0); g.scale.setScalar(k); to.add(g);
  put(g, lathe([[0, 0], [36, 0], [39, 3], [47, 78], [47, 82], [42, 82], [41, 70], [0, 70]]), pot); put(g, new T.CircleGeometry(41, 32), soil, 0, 0, 71);
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4, out = 30 + 52 * ((i * 7) % 10) / 10, up = 175 - out * .9 + (i % 4) * 14, wide = 15 + (i % 3) * 4, P = [], I = [];
    for (let s = 0; s <= 10; s++) { const u = s / 10, w = wide * Math.sin(Math.PI * Math.min(1, u * 1.02) ** .75) * (s < 10 ? 1 : 0), r = 6 + out * (.35 * u + .9 * u * u), h = 70 + up * Math.sin(u * 1.9) * .75; for (const c of [-1, 0, 1]) P.push(r * Math.cos(a) - c * w * Math.sin(a), r * Math.sin(a) + c * w * Math.cos(a), h + Math.abs(c) * w * .3); if (s < 10) for (const c of [0, 1]) { const q = s * 3 + c; I.push(q, q + 1, q + 4, q, q + 4, q + 3) } }
    const G = new T.BufferGeometry(); G.setAttribute("position", new T.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); put(g, G, leaf[i % 3]);
  }
}
function book(to, w, d, h, color, x, y, z, turn) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.z = turn; to.add(g); const cover = paint(color, .62), paper = paint("#e9dfc8", .95);
  put(g, slab(w, d, 2.6, 2, .8), cover); put(g, slab(w, d, 2.6, 2, .8), cover, 0, 0, h - 2.6); put(g, slab(w - 8, d - 8, h - 4, 1, .4), paper, 0, 3, 2); put(g, slab(w, 3, h, 1.2, 1), cover, 0, -d / 2 + 1.5, 0);
  put(g, new T.PlaneGeometry(w * .5, h * .22), paint("#e8c56a", .4, { metalness: .5 }), 0, -d / 2 - .15, h / 2).rotation.x = Math.PI / 2;
}
function mug(to, x, y, color, turn) {
  const g = new T.Group(); g.position.set(x, y, 0); g.rotation.z = turn; to.add(g); const glaze = surface(new T.MeshPhysicalMaterial({ color, roughness: .25, side: T.DoubleSide, clearcoat: .6, clearcoatRoughness: .1 }));
  put(g, slab(96, 96, 5, 48, 1), paint("#a87a4c", 1)); put(g, lathe([[0, 5], [33, 5], [38, 9], [40, 20], [40, 92], [39, 95], [36.5, 94], [36, 20], [32, 12], [0, 11]]), glaze); put(g, new T.CircleGeometry(36.4, 40), paint("#2b150b", .12), 0, 0, 80);
  const h = put(g, new T.TorusGeometry(22, 5, 16, 40, Math.PI * 1.15), glaze, 38, 0, 52); h.rotation.set(Math.PI / 2, 0, 0); h.rotation.z = -Math.PI * .575;
}

export async function makeRoom(gl) {
  const load = new T.TextureLoader(), get = n => load.loadAsync(new URL("../assets/room/" + n, import.meta.url).href), [pic, wood] = await Promise.all([get("loft.webp"), get("wood_table_001.webp")]);
  pic.colorSpace = T.SRGBColorSpace; pic.generateMipmaps = false; pic.minFilter = T.LinearFilter; pic.wrapS = T.RepeatWrapping;
  const root = new T.Group(), sets = {}, envs = {};

  // The room: a dome whose lower half is flattened onto the floor, so tables stand in it instead of floating.
  const shell = new T.Mesh(new T.SphereGeometry(FAR, 96, 64).rotateX(Math.PI / 2), PHOTO(false)); shell.material.uniforms.map.value = pic; shell.frustumCulled = false; root.add(shell);
  { const P = shell.geometry.attributes.position, edge = -EYE * 1.5; for (let i = 0; i < P.count; i++) { const z = P.getZ(i); if (z < 0) { const f = z < edge ? -EYE / z : 1 - z * z / (3 * edge * edge); P.setXYZ(i, P.getX(i) * f, P.getY(i) * f, z * f) } } }

  const steel = paint("#1b1b1d", .45, { metalness: .7 }), brass = paint("#b98b45", .28, { metalness: 1 });
  { // coffee table
    const g = sets.table = new T.Group(), H = PLACES.table.high, w = 1200, d = 640; put(g, slab(w, d, 34, 26, 5), top(wood, false), 0, 0, -34);
    for (const x of [-1, 1]) { for (const y of [-1, 1]) put(g, slab(26, 26, H - 34, 3, 2), steel, x * (w / 2 - 90), y * (d / 2 - 60), -H); put(g, slab(26, d - 120, 26, 3, 2), steel, x * (w / 2 - 90), 0, -H); put(g, slab(26, d - 120, 20, 3, 2), steel, x * (w / 2 - 90), 0, -54) }
    put(g, slab(w - 200, d - 170, 16, 10, 3), top(wood, false), 0, 0, -H + 120); book(g, 300, 220, 32, "#6d7f86", -210, 0, -H + 136, .1);
    book(g, 240, 165, 30, "#2d4a58", -222, 236, 0, .10); book(g, 215, 150, 24, "#b5523b", -226, 234, 30, -.07); book(g, 190, 135, 20, "#d8cbb0", -218, 236, 54, .2);
    mug(g, 212, 226, "#e9e2d3", -.5); plant(g, 395, 215, 1.15);
    // a brass tray with a candle
    put(g, lathe([[0, 0], [92, 0], [96, 3], [98, 14], [96, 14], [93, 5], [0, 4]]), brass, -455, 70); put(g, lathe([[0, 4], [30, 4], [31, 62], [0, 60]]), paint("#efe6d2", .7), -455, 70); put(g, new T.SphereGeometry(5, 16, 12).scale(1, 1, 2.2), new T.MeshBasicMaterial({ color: "#ffd58a" }), -455, 70, 74);
  }
  { // desk
    const g = sets.desk = new T.Group(), H = PLACES.desk.high, w = 1400, d = 700; put(g, slab(w, d, 30, 14, 4), top(wood, true), 0, 0, -30);
    for (const x of [-1, 1]) { for (const y of [-1, 1]) put(g, slab(34, 34, H - 30, 3, 2), steel, x * (w / 2 - 60), y * (d / 2 - 50), -H); put(g, slab(30, d - 130, 30, 3, 2), steel, x * (w / 2 - 60), 0, -H + 90) } put(g, slab(w - 150, 24, 60, 3, 2), steel, 0, d / 2 - 50, -92);
    // lamp
    const lx = 262, ly = 250; put(g, lathe([[0, 0], [72, 0], [74, 4], [72, 13], [12, 17], [0, 17]]), steel, lx, ly); const a = V(lx, ly, 14), b = V(lx + 74, ly + 40, 265), c = V(lx - 58, ly - 10, 452); rod(g, a, b, 5, brass); rod(g, b, c, 5, brass); for (const p of [b, c]) put(g, new T.SphereGeometry(10, 24, 16), steel, p.x, p.y, p.z);
    const head = put(g, lathe([[16, 40], [20, 38], [34, 14], [66, -42], [64, -42], [32, 12], [16, 34]]), steel, c.x - 14, c.y - 12, c.z - 14); head.rotation.set(-.35, .42, 0); const bulb = put(head, new T.SphereGeometry(17, 24, 16), new T.MeshBasicMaterial({ color: "#ffe2ad" }), 0, 0, -12); bulb.castShadow = false;
    const glow = new T.PointLight("#ffbf75", 9e4, 900, 2); glow.position.set(c.x - 32, c.y - 40, c.z - 75); g.add(glow);
    // pencil cup, notebook, pencil
    put(g, lathe([[0, 0], [36, 0], [38, 3], [38, 98], [35, 98], [35, 5], [0, 5]]), paint("#2f6f6b", .4), -232, 250);
    [["#e2b23c", .16, .1], ["#c9573f", -.14, .12], ["#3d3a38", .05, -.17], ["#e2b23c", -.1, -.1]].forEach(([k, x, y], i) => { const p = V(-232 - x * 60, 250 - y * 60, 6), q = V(-232 + x * 150, 250 + y * 150, 168 + i * 8), t = p.clone().lerp(q, 1.075); rod(g, p, q, 3.6, paint(k, .45)); const cone = rod(g, q, t, 3.5, paint("#dcb98a", .8)); cone.geometry = new T.CylinderGeometry(.6, 3.6, q.distanceTo(t), 16) });
    book(g, 230, 160, 16, "#3a3430", -420, 60, 0, .35); rod(g, V(-470, -60, 4), V(-330, -120, 4), 3.8, paint("#e2b23c", .45)); plant(g, -455, 255, 1);
    book(g, 45, 170, 220, "#7a2f2a", 505, 225, 0, .02); book(g, 38, 160, 205, "#d9cfb8", 550, 225, 0, 0); book(g, 50, 170, 235, "#2c4b45", 597, 225, 0, -.02);
  }
  for (const n in sets) root.add(sets[n]);

  // Reflections and soft light come from the same photo.
  const pm = new T.PMREMGenerator(gl); for (const n in PLACES) { const s = new T.Scene(), m = new T.Mesh(new T.SphereGeometry(50, 48, 32), PHOTO(true)); m.material.uniforms.map.value = pic; m.material.uniforms.face.value = PLACES[n].face; s.add(m); envs[n] = pm.fromScene(s, .01, 1, 100).texture; m.geometry.dispose(); m.material.dispose() } pm.dispose();

  return { root, far: FAR, show(n) {
    root.visible = !!PLACES[n]; if (!root.visible) return null; const p = PLACES[n], u = shell.material.uniforms; for (const k in sets) sets[k].visible = k === n;
    shell.position.z = EYE - p.high; u.eye.value.set(0, 0, EYE - p.high); u.face.value = p.face; u.foot.value.set(n === "table" ? 560 : 640, n === "table" ? 280 : 310, -p.high); return envs[n];
  } };
}
