// Where the robots live: a photographed loft all round (blurred by tools/blur_room.py) with a real-size coffee table and desk in it,
// and a lively lounge (made by tools/render_lounge.py) with a dance floor standing on a table.
// Units are mm and Z is up. The top of whichever piece the robots stand on is at z = 0.
import * as T from "../vendor/three/three.module.min.js";
import { surface } from "./looks.js";
const V = (x, y, z) => new T.Vector3(x, y, z), EYE = 1500, FAR = 5200; // the photo was taken from about eye height

// high: table top above the floor. face: which part of the photo is behind the robots (0..1 across it).
export const PLACES = { table: { high: 430, face: .165 }, desk: { high: 740, face: .775 }, stage: { high: 764, face: .5, pic: "lounge" } };
const UP = 44; // the dance floor stands this far above its table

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

/** A dance floor of polished herringbone oak in a brass frame, lit from below, with drinks around it. */
function lounge(g, wood, steel, brass, live) {
  const table = top(wood, false), W = 1240, D = 760; put(g, slab(1580, 1040, 40, 60, 6), table, 0, 0, -UP - 40);
  { // the light under the platform spills onto the table, and the platform shades it
    const was = table.onBeforeCompile; table.customProgramCacheKey = () => "lounge";
    table.onBeforeCompile = s => { was(s); s.uniforms.glow = live.glow; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position.xy;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt; uniform vec3 glow;").replace("#include <emissivemap_fragment>", `float away=length(max(abs(vAt)-vec2(${W / 2 - 14}.,${D / 2 - 14}.),0.)); totalEmissiveRadiance+=diffuseColor.rgb*glow*(2.6*exp(-away/16.)+.5*exp(-away/70.));`) };
  }
  for (const x of [-1, 1]) { for (const y of [-1, 1]) put(g, slab(46, 46, 680, 6, 3), steel, x * 690, y * 420, -764); put(g, slab(40, 800, 40, 4, 2), steel, x * 690, 0, -124) }
  // platform: a lacquered box, the light strip in its shadow gap, a brass frame, and the floor
  const lacquer = surface(new T.MeshPhysicalMaterial({ color: "#120d0c", roughness: .25, clearcoat: 1, clearcoatRoughness: .08 })), strip = new T.MeshBasicMaterial({ color: "#fff", toneMapped: false }); live.strip = strip.color;
  const led = put(g, slab(W - 26, D - 26, 7, 34, 1), strip, 0, 0, -UP); led.castShadow = false; put(g, slab(W, D, 30, 40, 3), lacquer, 0, 0, -UP + 7);
  const ring = new T.Shape(), hole = new T.Path(), round = (p, x, y, r) => { p.moveTo(-x + r, -y); p.lineTo(x - r, -y); p.absarc(x - r, -y + r, r, -Math.PI / 2, 0); p.lineTo(x, y - r); p.absarc(x - r, y - r, r, 0, Math.PI / 2); p.lineTo(-x + r, y); p.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); p.lineTo(-x, -y + r); p.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5) };
  round(ring, W / 2, D / 2, 40); round(hole, W / 2 - 14, D / 2 - 14, 27); ring.holes.push(hole); put(g, new T.ExtrudeGeometry(ring, { depth: 6, bevelSize: 1.4, bevelThickness: 1.4, bevelSegments: 3, curveSegments: 10 }), brass, 0, 0, -7);
  const inner = new T.Shape(); round(inner, W / 2 - 14, D / 2 - 14, 27); const oak = put(g, new T.ShapeGeometry(inner, 10), parquet(wood, live)); oak.castShadow = false;

  // two brass posts at the back carry a string of bulbs and a pair of small spotlights
  const bulb = new T.MeshBasicMaterial({ color: new T.Color(2.3, 1.0, .3) }), halo = new T.SpriteMaterial({ map: soft(), color: "#ff9a45", blending: T.AdditiveBlending, transparent: true, opacity: .8, depthWrite: false }), black = paint("#141212", .5, { metalness: .4 });
  const swag = (a, b, sag, n) => { const at = u => a.clone().lerp(b, u).add(V(0, 0, -sag * 4 * u * (1 - u))), P = Array.from({ length: 33 }, (_, i) => at(i / 32)); put(g, new T.TubeGeometry(new T.CatmullRomCurve3(P), 64, 1.5, 6), black);
    for (let i = 0; i < n; i++) { const p = at((i + .5) / n); put(g, new T.CylinderGeometry(3.6, 3.6, 11, 12).rotateX(Math.PI / 2), brass, p.x, p.y, p.z - 6); const s = put(g, new T.SphereGeometry(7.6, 16, 12).scale(1, 1, 1.2), bulb, p.x, p.y, p.z - 19); s.castShadow = false; const h = new T.Sprite(halo); h.position.copy(s.position); h.scale.setScalar(74); g.add(h) } };
  for (const s of [-1, 1]) {
    const x = s * 715, y = 440; put(g, lathe([[0, 0], [38, 0], [40, 3], [38, 8], [9, 12], [0, 12]]), brass, x, y, -UP); rod(g, V(x, y, -UP), V(x, y, 640), 5.5, brass); put(g, new T.SphereGeometry(9, 20, 14), brass, x, y, 644);
    const aim = V(-s * .72, -.62, -.42).normalize(), c = V(x - s * 16, y - 16, 560), can = put(g, lathe([[0, -34], [19, -34], [22, -30], [22, 28], [25, 34], [22.500, 34], [20, 26], [0, 24]]), black); can.position.copy(c); can.quaternion.setFromUnitVectors(V(0, 0, 1), aim); const lens = put(can, new T.CircleGeometry(20, 28), new T.MeshBasicMaterial({ color: new T.Color(4, 2.7, 1.4) }), 0, 0, 27); lens.castShadow = false;
    const h = new T.Sprite(halo); h.position.copy(c).addScaledVector(aim, 36); h.scale.setScalar(150); g.add(h);
  }
  swag(V(-715, 440, 632), V(715, 440, 632), 84, 15);

  // drinks and candles on the table around it
  const clear = new T.MeshPhysicalMaterial({ color: "#ffffff", roughness: .04, transparent: true, opacity: .2, side: T.DoubleSide, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: .03, depthWrite: false }), fluid = c => surface(new T.MeshPhysicalMaterial({ color: c, roughness: .08, transparent: true, opacity: .86, emissive: c, emissiveIntensity: .22, clearcoat: 1 })), cork = paint("#8a5f3c", 1);
  const vessel = (shape, x, y) => { const m = put(g, lathe(shape), clear, x, y, -UP + 5); m.castShadow = false; m.renderOrder = 2; put(g, slab(94, 94, 4, 47, 1), cork, x, y, -UP) };
  const rocks = (x, y, c) => { vessel([[0, 0], [36, 0], [39, 4], [42, 92], [40, 92], [37, 11], [0, 10]], x, y); put(g, lathe([[0, 11], [36, 11], [38.4, 52], [0, 52]]), fluid(c), x, y, -UP + 5); for (const [a, b, z, t] of [[-9, 6, 30, .3], [12, -8, 34, 1]]) { const i = put(g, slab(25, 25, 25, 5, 2), clear, x + a, y + b, -UP + z, t); i.rotation.x = .3; i.castShadow = false } };
  const coupe = (x, y, c) => { vessel([[0, 0], [35, 0], [36, 2], [5, 6], [3.4, 14], [3.4, 84], [8, 92], [40, 112], [49, 140], [47.6, 140], [38, 114], [0, 97]], x, y); put(g, lathe([[0, 98], [37, 115], [43.500, 128], [0, 128]]), fluid(c), x, y, -UP + 5) };
  const candle = (x, y) => { const c = put(g, lathe([[0, 0], [28, 0], [34, 10], [35, 62], [32.500, 62], [31, 12], [0, 8]]), clear, x, y, -UP); c.castShadow = false; c.renderOrder = 2; put(g, lathe([[0, 9], [30, 9], [31, 34], [0, 32]]), paint("#c98a4a", .6, { emissive: "#ff7a1c", emissiveIntensity: .55 }), x, y, -UP); const f = put(g, new T.SphereGeometry(4.5, 14, 12).scale(1, 1, 2.3), new T.MeshBasicMaterial({ color: new T.Color(2.6, 1.15, .3) }), x, y, -UP + 45); f.castShadow = false; const h = new T.Sprite(halo); h.position.set(x, y, -UP + 46); h.scale.setScalar(110); g.add(h) };
  rocks(-705, -170, "#c8741c"); coupe(-700, 120, "#d8455e"); coupe(702, -60, "#e8b04a"); candle(700, -270); candle(-690, -330); candle(706, 170); candle(-300, 452); coupe(-395, 458, "#e8b04a"); candle(420, 455); coupe(330, 458, "#d8455e");
}
const soft = () => { const c = document.createElement("canvas"), x = c.getContext("2d"); c.width = c.height = 64; const q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, "#fff"); q.addColorStop(.18, "rgba(255,255,255,.42)"); q.addColorStop(.5, "rgba(255,255,255,.09)"); q.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = q; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t };

/** Herringbone oak: every plank shows its own piece of the photographed wood. live.mirror is the picture of the dancers seen in it. */
function parquet(wood, live) {
  const tex = wood.clone(); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.anisotropy = 8; tex.colorSpace = T.SRGBColorSpace; tex.needsUpdate = true;
  const m = surface(new T.MeshPhysicalMaterial({ roughness: .42, envMapIntensity: .75 }), { roughness: .3, clearcoat: .5, clearcoatRoughness: .16 });
  m.customProgramCacheKey = () => "parquet"; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { oak: { value: tex }, mirror: live.mirror, toMirror: live.toMirror, shine: live.shine });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt; varying vec4 vMir; uniform mat4 toMirror;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position.xy; vMir=toMirror*modelMatrix*vec4(position,1.);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec2 vAt; varying vec4 vMir; uniform sampler2D oak,mirror; uniform float shine; vec2 tilt; float seam;
float h21(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4375.85);}`).replace("#include <map_fragment>", `
{ const float w=19.,n=5.; vec2 p=vec2(vAt.x+vAt.y,vAt.y-vAt.x)*.70711/w,c=floor(p),f=p-c; float k=mod(c.x-c.y,2.*n); vec2 id,q; // q: along and across the plank, in planks' widths
  if(k<n){id=vec2(c.x-k,c.y);q=vec2(f.x+k,f.y);}else{float u=2.*n-1.-k;id=vec2(c.x,c.y-u)+.5;q=vec2(f.y+u,f.x);}
  float a=h21(id),b=h21(id+7.7); vec2 uv=(q*w+vec2(a,b)*900.)/300.,gx=dFdx(p)*w/300.,gy=dFdy(p)*w/300.; if(k>=n){gx=gx.yx;gy=gy.yx;}
  float l=sqrt(dot(textureGrad(oak,uv.yx,gx.yx,gy.yx).rgb,vec3(.5,.35,.15)));
  vec3 col=mix(vec3(.15,.062,.022),vec3(.56,.31,.135),smoothstep(.05,.38,l))*(.5+.36*a);
  float px=length(fwidth(p)),e=min(min(q.y,1.-q.y),min(q.x,n-q.x)); seam=1.-smoothstep(.012,.03+px,e); col*=1.-.65*seam*(1.-smoothstep(.15,.6,px));
  diffuseColor.rgb*=col; tilt=(vec2(a,b)-.5)*.012; }`).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+seam*.3+tilt.x*8.,.05,1.);")
      .replace("#include <dithering_fragment>", `#include <dithering_fragment>
if(shine>0.){ vec2 at=vMir.xy/vMir.w+tilt; vec4 r=vec4(0.); for(int i=0;i<8;i++){float t=float(i)*2.4,d=sqrt((float(i)+.5)/8.)*.0035; r+=texture2D(mirror,at+vec2(cos(t),sin(t))*d);} r/=8.;
  float f=.1+.95*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.); if(r.a>.01)gl_FragColor.rgb=mix(gl_FragColor.rgb,r.rgb/r.a,min(.62,f)*r.a*shine*(1.-seam*.5)); }`);
  };
  return m;
}

export async function makeRoom(gl) {
  const load = new T.TextureLoader(), get = n => load.loadAsync(new URL("../assets/room/" + n, import.meta.url).href), wood = await get("wood_table_001.webp"), pics = {}; // each picture is fetched when it is first needed
  const picture = n => pics[n] ??= get(n + ".webp").then(p => { p.colorSpace = T.SRGBColorSpace; p.generateMipmaps = false; p.minFilter = T.LinearFilter; p.wrapS = T.RepeatWrapping; return p }).catch(e => { delete pics[n]; throw e });
  const root = new T.Group(), sets = {}, envs = {}, live = { glow: { value: new T.Color() }, strip: null, mirror: { value: null }, toMirror: { value: new T.Matrix4() }, shine: { value: 0 } };

  // The room: a dome whose lower half is flattened onto the floor, so tables stand in it instead of floating.
  const shell = new T.Mesh(new T.SphereGeometry(FAR, 96, 64).rotateX(Math.PI / 2), PHOTO(false)); shell.frustumCulled = false; root.add(shell);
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
  lounge(sets.stage = new T.Group(), wood, steel, brass, live);
  for (const n in sets) root.add(sets[n]);

  // Reflections and soft light come from the same photo.
  const reflect = (n, pic) => { const pm = new T.PMREMGenerator(gl), s = new T.Scene(), m = new T.Mesh(new T.SphereGeometry(50, 48, 32), PHOTO(true)); m.material.uniforms.map.value = pic; m.material.uniforms.face.value = PLACES[n].face; s.add(m); const e = pm.fromScene(s, .01, 1, 100).texture; m.geometry.dispose(); m.material.dispose(); pm.dispose(); return e };

  // The polished floor needs a picture of the dancers from below it. It uses the screen's own colors, so no material has to be built twice.
  const seen = new T.WebGLRenderTarget(16, 16, { samples: 2 }), under = new T.PerspectiveCamera(), dir = V(0, 0, 0); seen.isXRRenderTarget = true; seen.texture.colorSpace = T.SRGBColorSpace; seen.texture.internalFormat = "RGBA8"; live.mirror.value = seen.texture;
  function mirror(scene, cam, on) {
    live.shine.value = on ? 1 : 0; if (!on) return; const w = Math.min(900, Math.round(gl.domElement.width / 2)), h = Math.round(w * gl.domElement.height / gl.domElement.width); if (seen.width !== w || seen.height !== h) seen.setSize(w, h);
    cam.updateMatrixWorld(); cam.getWorldDirection(dir); under.position.set(cam.position.x, cam.position.y, -cam.position.z); under.up.set(0, 0, -1); under.lookAt(under.position.x + dir.x, under.position.y + dir.y, under.position.z - dir.z); under.projectionMatrix.copy(cam.projectionMatrix); under.projectionMatrixInverse.copy(cam.projectionMatrixInverse); under.updateMatrixWorld();
    live.toMirror.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
    const back = scene.background, auto = gl.shadowMap.autoUpdate; root.visible = false; scene.background = null; gl.shadowMap.autoUpdate = false; gl.setRenderTarget(seen); gl.setClearColor(0, 0); gl.clear(); gl.render(scene, under); gl.setRenderTarget(null); gl.shadowMap.autoUpdate = auto; scene.background = back; root.visible = true;
  }
  const amber = new T.Color("#ff9a3c"), rose = new T.Color("#ff3f86");

  return { root, mirror, async ready(n) { const pic = await picture(PLACES[n].pic ?? "loft"); envs[n] ??= reflect(n, pic); PLACES[n].map = pic },
  /** The light under the dance floor drifts between amber and rose. */
  tick(t) { const c = live.glow.value.copy(amber).lerp(rose, .5 - .5 * Math.cos(t * .35)); live.strip.copy(c).lerp(amber, .2).multiplyScalar(1.6); return c },
  show(n) {
    root.visible = !!PLACES[n]; if (!root.visible) return null; const p = PLACES[n], u = shell.material.uniforms; u.map.value = p.map; for (const k in sets) sets[k].visible = k === n;
    shell.position.z = EYE - p.high; u.eye.value.set(0, 0, EYE - p.high); u.face.value = p.face; u.foot.value.set(...{ table: [560, 280], desk: [640, 310], stage: [730, 460] }[n], -p.high); return envs[n];
  } };
}
