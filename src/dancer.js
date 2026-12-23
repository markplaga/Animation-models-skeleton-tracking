// The dancer: one smooth skinned body with doll-like joints, a face that moves and a swinging ponytail.
//   const dancer = await loadDancer({ T, GLTFLoader, url: "dancer.glb", height: 340 });
// She follows the same per-joint turns as the "life" robot (LifeSolver), so she drops into the same app.
// World: Z up, front facing -Y, +X is the "r" side. `height` is in whatever unit the scene uses.

export async function loadDancer({ T, GLTFLoader, url, height = 1.74, onProgress }) {
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) };
  const file = await new GLTFLoader().loadAsync(url, onProgress), model = file.scene, B = {}, M = {}; let skeleton;
  model.traverse(o => { if (o.isBone) B[o.name] = o; if (o.isSkinnedMesh) { M[o.name] = o; skeleton ??= o.skeleton; o.frustumCulled = false; o.castShadow = o.receiveShadow = true } });
  const box = new T.Box3().setFromBufferAttribute(M.Hair.geometry.attributes.position), unit = height / box.max.y;
  // root: Z up, as in the app. inner: the model's own Y up space.
  const root = new T.Group(), inner = new T.Group(); root.add(inner); inner.add(model); inner.rotation.x = Math.PI / 2; inner.scale.setScalar(unit);
  const FLIP = Q().setFromAxisAngle(V(1, 0, 0), Math.PI / 2), UNFLIP = FLIP.clone().invert(), toModel = q => UNFLIP.clone().multiply(q).multiply(FLIP);
  const time = { value: 0 }, root_ = { value: new T.Color(1, 1, 1) }; // root_: how the hair colour differs from the painted hairline

  // ---------------------------------------------------------------- surfaces
  const NOISE = `float dh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float dn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  const BUMP = `{vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);normal=normalize(abs(det)*normal-sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2));}`;
  const shade = (m, { bump = "", tone = "", light = "", over = 0 }) => { m.onBeforeCompile = s => { s.uniforms.uRoots = root_;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest=position*1000.;");
    // Cloth wins over the skin just beneath it, however far a joint is bent.
    if (over) s.vertexShader = s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>\n{vec4 q=mvPosition;q.xyz*=1.-${(over * unit).toFixed(5)}/length(q.xyz);q=projectionMatrix*q;gl_Position.z=q.z/q.w*gl_Position.w;}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest;uniform vec3 uRoots;\n" + NOISE).replace("#include <color_fragment>", "#include <color_fragment>\n" + tone);
    if (bump) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n{float near=1.-smoothstep(.25,1.1,length(fwidth(vRest)));float bump=0.;${bump} bump*=${unit.toFixed(5)}*.001*near;${BUMP}}`);
    // Light passes a little way through skin: it wraps around the form, red furthest.
    if (light) { const c = T.ShaderChunk.lights_physical_pars_fragment, was = "reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );"; if (c.includes(was)) s.fragmentShader = s.fragmentShader.replace("#include <lights_physical_pars_fragment>", c.replace(was, light)) }
  }; m.customProgramCacheKey = () => bump + tone + light; return m };
  const SOFT = `vec3 wrap=vec3(.34,.14,.08);float nl=dot(geometryNormal,directLight.direction);vec3 soft=max(vec3(0.),(vec3(nl)+wrap)/(1.+wrap));soft*=soft/(soft+vec3(.05,.03,.02));reflectedLight.directDiffuse+=directLight.color*mix(vec3(dotNL),soft,.85)*BRDF_Lambert(material.diffuseColor);`;
  const from = (m, o) => { const n = new T.MeshPhysicalMaterial({ map: m.map, normalMap: m.normalMap, normalScale: m.normalScale, roughnessMap: m.roughnessMap, roughness: m.roughness, metalness: 0, color: m.color, vertexColors: m.vertexColors, ...o }); n.name = m.name; return n };
  const skin = m => shade(from(m, { specularIntensity: .75, sheen: .18, sheenRoughness: .45, sheenColor: new T.Color("#ffb9a0"), envMapIntensity: .8 }), { light: SOFT, tone: `diffuseColor.rgb*=.965+.07*dn(vRest*.045);` + (m.roughnessMap ? `diffuseColor.rgb+=texture2D(roughnessMap,vRoughnessMapUv).r*vec3(.069,.031,.018)*(uRoots-1.);` : ""), bump: m.name === "skin_body" ? "bump=dn(vRest*1.9)*.09+dn(vRest*vec3(.8,2.6,.8))*.06;" : "bump=dn(vRest*2.6)*.045;" });
  M.Head.material = skin(M.Head.material); M.Body.material = skin(M.Body.material);
  const cloth = shade(from(M.Unitard.material, { sheen: .7, sheenRoughness: .38, sheenColor: new T.Color("#3b8f94"), specularIntensity: .5, envMapIntensity: .75, side: T.DoubleSide }), { tone: `{float n=1.-smoothstep(.2,.8,length(fwidth(vRest)));diffuseColor.rgb*=1.+n*.22*(sin(vRest.y*7.)*sin(atan(vRest.x,vRest.z)*900.));}`, bump: `bump=.035*sin(vRest.y*7.)+dn(vRest*vec3(.05,.025,.05))*.9;`, over: .007 });
  M.Unitard.material = cloth; M.Tie.material = cloth;
  M.Eyes.material = from(M.Eyes.material, { transparent: true, alphaTest: .02, roughness: .22, clearcoat: 1, clearcoatRoughness: .02, specularIntensity: .6, envMapIntensity: .9 });
  M.Teeth.material = from(M.Teeth.material, { roughness: .22, alphaTest: .3, envMapIntensity: .35 });
  M.Tongue.material = from(M.Tongue.material, { roughness: .35, envMapIntensity: .25, color: new T.Color("#a77") });
  Object.assign(M.Lashes.material, { transparent: true, depthWrite: false, side: T.DoubleSide, envMapIntensity: .1 }); M.Lashes.castShadow = false; M.Lashes.renderOrder = 3;
  const hair = shade(from(M.Hair.material, { side: T.DoubleSide, alphaTest: .42, alphaToCoverage: true, roughness: .46, specularIntensity: .42, envMapIntensity: .7, sheen: .35, sheenRoughness: .4, sheenColor: new T.Color("#b06a44") }), {}), wisps = hair.clone();
  Object.assign(wisps, { alphaTest: .03, transparent: true, depthWrite: false, alphaToCoverage: false }); wisps.onBeforeCompile = hair.onBeforeCompile; wisps.customProgramCacheKey = () => "wisps"; M.Hair.material = hair;
  const soft = M.Hair.clone(); soft.material = wisps; soft.castShadow = false; soft.renderOrder = 2; soft.frustumCulled = false; soft.bind(skeleton, M.Hair.bindMatrix); M.Hair.parent.add(soft);
  M.Eyes.castShadow = M.Teeth.castShadow = M.Tongue.castShadow = false;

  // ---------------------------------------------------------------- skeleton: every bone rests unturned, so a bone's turn is its turn in the model
  const at = {}; for (const n in B) { at[n] = V(); for (let o = B[n]; o?.isBone; o = o.parent) at[n].add(o.position) }
  const frame = (down, front) => { const y = down.clone().normalize().negate(), z = front.clone().addScaledVector(y, -front.dot(y)).normalize(); return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(y.clone().cross(z), y, z)) };
  const to = (a, b) => at[b].clone().sub(at[a]), fromRest = (down, front) => frame(down, front).invert(); // the solver's rest: limb straight down, front forward
  const FIX = {}, SIDES = [["r", "L", 1], ["l", "R", -1]];
  for (const [s, S] of SIDES) {
    const up = to("upperarm01_" + S, "lowerarm01_" + S), fo = to("lowerarm01_" + S, "wrist_" + S), thumb = to("finger5_1_" + S, "finger2_1_" + S), hand = to("wrist_" + S, "finger3_1_" + S), th = to("upperleg01_" + S, "lowerleg01_" + S), sn = to("lowerleg01_" + S, "foot_" + S), ft = to("foot_" + S, "toes_" + S); ft.y = 0;
    FIX["upper_" + s] = fromRest(up, fo); FIX["fore_" + s] = fromRest(fo, thumb); FIX["hand_" + s] = fromRest(hand, thumb); FIX["thigh_" + s] = fromRest(th, V(0, 0, 1)); FIX["shin_" + s] = fromRest(sn, V(0, 0, 1)); FIX["foot_" + s] = fromRest(V(0, -1, 0), ft);
  }
  const PARENT = { pelvis: null, chest: "pelvis", neck: "chest", head: "neck" }; for (const [s] of SIDES) Object.assign(PARENT, { ["upper_" + s]: "chest", ["fore_" + s]: "upper_" + s, ["hand_" + s]: "fore_" + s, ["thigh_" + s]: "pelvis", ["shin_" + s]: "thigh_" + s, ["foot_" + s]: "shin_" + s });
  const NONE = Q(), now = Object.fromEntries(Object.keys(PARENT).map(n => [n, Q()])), hand0 = { curl: { r: .25, l: .25 } }; for (const [s, , k] of SIDES) now["upper_" + s].setFromAxisAngle(V(0, 1, 0), -k * .12);
  const world = {}, set = (n, w) => { const p = world[B[n].parent.name]; world[n] = w.clone(); B[n].quaternion.copy(p ? p.clone().invert().multiply(w) : w) };
  const part = (a, b, k) => a.clone().slerp(b, k);
  /** Split a turn into swing and twist about an axis. */
  const wound = {}, split = (q, axis, key) => {
    const d = q.x * axis.x + q.y * axis.y + q.z * axis.z; let a = 2 * Math.atan2(d, q.w); const was = wound[key] ?? 0; a += 2 * Math.PI * Math.round((was - a) / (2 * Math.PI)); if (Math.abs(a) > 3.9) a -= Math.sign(a) * 2 * Math.PI; wound[key] = a;
    return [q.clone().multiply(Q().setFromAxisAngle(axis, -a)), k => Q().setFromAxisAngle(axis, a * k)];
  };
  // fingers: each bends across its own length, toward the palm
  const FINGERS = []; for (const [s, S, k] of SIDES) {
    const across = to("finger5_1_" + S, "finger2_1_" + S).normalize(), along = to("wrist_" + S, "finger3_1_" + S).normalize(), palm = along.clone().cross(across).multiplyScalar(k).normalize();
    for (let f = 1; f <= 5; f++) for (let j = 1; j <= 3; j++) { const n = `finger${f}_${j}_${S}`, d = j < 3 ? to(n, `finger${f}_${j + 1}_${S}`).normalize() : to(`finger${f}_2_${S}`, n).normalize(), ax = f === 1 ? d.clone().cross(palm.clone().addScaledVector(across, -.9)).normalize() : d.clone().cross(palm).normalize(); FINGERS.push({ n, s, f, j, ax, side: palm.clone() }) }
  }
  const fingers = { r: { curl: .22, grace: 1 }, l: { curl: .22, grace: 1 } }; let breath = 0;

  function pose() {
    const W = {}; for (const n in PARENT) W[n] = PARENT[n] ? W[PARENT[n]].clone().multiply(toModel(now[n])) : toModel(now[n]);
    set("root", W.pelvis); const lean = Q().setFromAxisAngle(V(1, 0, 0), -.012 * breath);
    [["spine05", .12], ["spine04", .36], ["spine03", .64], ["spine02", .88], ["spine01", 1]].forEach(([n, k]) => set(n, part(W.pelvis, W.chest, k).multiply(n === "spine02" ? lean : NONE)));
    set("neck01", part(W.chest, W.neck, .45)); set("neck02", part(W.chest, W.neck, .85)); set("neck03", part(W.neck, W.head, .3)); set("head", W.head);
    for (const [s, S, k] of SIDES) {
      // Arm: the shoulder blade and collarbone lift with it, and twist is spread along the limb so it never wrings.
      const up = W["upper_" + s].clone().multiply(FIX["upper_" + s]), d0 = to("upperarm01_" + S, "lowerarm01_" + S).normalize(), d = d0.clone().applyQuaternion(up).applyQuaternion(W.chest.clone().invert());
      const lift = clamp(d.y + .55, 0, 1.5), fwd = clamp(d.z, -.6, 1), col = W.chest.clone().multiply(Q().setFromEuler(new T.Euler(0, -k * fwd * .2, k * (lift * .22 - .02) + k * breath * .008)));
      set("clavicle_" + S, col); set("shoulder_" + S, part(col, W.chest.clone().multiply(Q().setFromEuler(new T.Euler(0, -k * fwd * .2, k * lift * .28))), .8));
      let [sw, tw] = split(W.chest.clone().invert().multiply(up), d0, "u" + s); sw = W.chest.clone().multiply(sw); set("upperarm01_" + S, sw.clone().multiply(tw(.35))); set("upperarm02_" + S, sw.clone().multiply(tw(.8)));
      const fo = W["fore_" + s].clone().multiply(FIX["fore_" + s]), f0 = to("lowerarm01_" + S, "wrist_" + S).normalize(); [sw, tw] = split(up.clone().invert().multiply(fo), f0, "f" + s); sw = up.clone().multiply(sw);
      set("lowerarm01_" + S, sw.clone().multiply(tw(.2))); set("lowerarm02_" + S, sw.clone().multiply(tw(.68))); set("wrist_" + S, W["hand_" + s].clone().multiply(FIX["hand_" + s]));
      // Leg
      const th = W["thigh_" + s].clone().multiply(FIX["thigh_" + s]), t0 = to("upperleg01_" + S, "lowerleg01_" + S).normalize(); [sw, tw] = split(W.pelvis.clone().invert().multiply(th), t0, "t" + s); sw = W.pelvis.clone().multiply(sw); set("upperleg01_" + S, sw.clone().multiply(tw(.4))); set("upperleg02_" + S, sw.clone().multiply(tw(.9)));
      const sn = W["shin_" + s].clone().multiply(FIX["shin_" + s]), s0 = to("lowerleg01_" + S, "foot_" + S).normalize(), foot = W["foot_" + s].clone().multiply(FIX["foot_" + s]); set("lowerleg01_" + S, sn);
      [sw, tw] = split(sn.clone().invert().multiply(foot), s0, "a" + s); set("lowerleg02_" + S, sn.clone().multiply(tw(.5))); set("foot_" + S, foot); set("toes_" + S, foot);
    }
    for (const { n, s, f, j, ax, side } of FINGERS) { const g = fingers[s], c = g.curl, a = f === 1 ? c * .35 : (c * (.55 + .16 * (f - 2)) + g.grace * [0, 0, .02, .26, .2, .02][f] * (j === 1 ? 1 : .5)) * (j === 1 ? .8 : 1); B[n].quaternion.setFromAxisAngle(ax, a) }
  }

  // ---------------------------------------------------------------- feet on the floor
  const TIPS = []; { // a few outermost points of each part
    const near = {}, add = m => { const p = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; for (let i = 0; i < p.count; i += 1) { let b = 0, w = 0; for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > w) { w = x; b = si.getComponent(i, k) } } (near[b] ??= []).push(p.getX(i), p.getY(i), p.getZ(i)) } };
    add(M.Body); add(M.Unitard); add(M.Head);
    for (const b in near) { const P = near[b], keep = new Set(); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { if (!x && !y && !z) continue; let best = -1e9, k = 0; for (let i = 0; i < P.length; i += 3) { const d = P[i] * x + P[i + 1] * y + P[i + 2] * z; if (d > best) { best = d; k = i } } keep.add(k) } TIPS.push({ b: +b, p: [...keep].map(k => V(P[k], P[k + 1], P[k + 2])) }) }
  }
  const m4 = new T.Matrix4(), v = V(), lowest = () => { let low = 1e9; for (const { b, p } of TIPS) { m4.multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b]); for (const q of p) low = Math.min(low, v.copy(q).applyMatrix4(m4).z) } return low };

  // ---------------------------------------------------------------- ponytail: a hanging chain
  const TAIL = [1, 2, 3, 4, 5].map(i => "tail" + i), chain = TAIL.map(() => ({ p: V(), o: V() })); let tailOn = false;
  const LEN = TAIL.map((n, i) => i ? at[n].distanceTo(at[TAIL[i - 1]]) : 0).concat([.075]); chain.push({ p: V(), o: V() });
  const wq = Q(), wp = V(), tmp = V(), ball = [["head", V(0, 1.635, .03), .098], ["neck02", V(0, 1.50, .0), .068], ["spine01", V(0, 1.36, -.005), .105], ["spine02", V(0, 1.24, .0), .115]];
  function swing(dt) {
    const s = root.scale.x * unit, headM = B.head.matrixWorld, rest = i => tmp.copy(i < 5 ? at[TAIL[i]] : V(0, at.tail5.y - .075, at.tail5.z)).sub(at.head).applyMatrix4(headM);
    if (!tailOn || dt > .2) { chain.forEach((c, i) => { c.p.copy(rest(i)); c.o.copy(c.p) }); tailOn = true }
    const n = dt ? Math.max(1, Math.min(6, Math.round(dt * 120))) : 0, h = n ? dt / n : 0;
    for (let k = 0; k < n; k++) {
      const start = rest(0).clone(); if (start.distanceTo(chain[0].p) > s * .6) { tailOn = false; return swing(dt) } chain[0].p.lerp(start, 1 / (n - k));
      for (let i = 1; i < 6; i++) { const c = chain[i], vel = v.copy(c.p).sub(c.o).multiplyScalar(Math.exp(-h * 2.6)).clampLength(0, s * .06); c.o.copy(c.p); c.p.add(vel); c.p.z -= 9.8 * s * h * h; c.p.lerp(rest(i), (i === 1 ? .22 : .035) * h * 60) }
      for (let r = 0; r < 4; r++) {
        for (let i = 1; i < 6; i++) { const a = chain[i - 1].p, b = chain[i].p; v.copy(b).sub(a); const l = v.length() || 1, e = (l - LEN[i] * s) / l; if (i === 1) b.addScaledVector(v, -e); else { b.addScaledVector(v, -e * .55); a.addScaledVector(v, e * .45) } }
        for (const [n, c, R] of ball) { wp.copy(c).sub(at[n]).applyMatrix4(B[n].matrixWorld); for (let i = 1; i < 6; i++) { v.copy(chain[i].p).sub(wp); const l = v.length(), R_ = (R + .018) * s; if (l < R_) chain[i].p.addScaledVector(v, (R_ - l) / (l || 1)) } }
      }
    }
    let pq = B.head.getWorldQuaternion(Q()); const down = V(), side = V(1, 0, 0).applyQuaternion(pq);
    for (let i = 0; i < 5; i++) {
      const d0 = i < 4 ? to(TAIL[i], TAIL[i + 1]).normalize() : V(0, -1, 0), base = pq.clone(); down.copy(chain[i + 1].p).sub(chain[i].p).normalize(); const was = d0.applyQuaternion(base), q = Q().setFromUnitVectors(was, down).multiply(base);
      B[TAIL[i]].quaternion.copy(pq.clone().invert().multiply(q)); pq = q;
    }
  }

  // ---------------------------------------------------------------- face
  const morphs = [M.Head, M.Lashes, M.Teeth, M.Tongue], put = (n, x) => { for (const m of morphs) { const i = m.morphTargetDictionary?.[n]; if (i !== undefined) m.morphTargetInfluences[i] = x } };
  const NAMES = Object.keys(M.Head.morphTargetDictionary), REST = { smile: .16, brow_inner: .06 }, face = { alive: true, talking: false, look: [0, 0] }, shown = {}, want = {}, driven = {}; let shut = 1.4, talk = 0, glance = 0, gaze = [0, 0], eye = [0, 0];
  const SOUNDS = [{ open: .55 }, { open: .3, smile: .3 }, { pucker: .55, open: .16 }, { press: .5 }, { funnel: .45, open: .28 }, { part: .4 }, { open: .4, smile: .15 }]; let sound = {}, next = 0;
  /** Set parts of the face, 0 to 1: blink_L, blink_R, open, smile, pucker, funnel, brow_up and so on. null lets go. */
  function setFace(o) { for (const n in o) if (n === "blink") { setFace({ blink_L: o.blink, blink_R: o.blink }) } else if (o[n] == null) delete driven[n]; else driven[n] = o[n] }
  /** Copy a real face (relaxed brows already score about .35, so brow_down starts above that): the blendshape scores of MediaPipe's Face Landmarker. mirror: your left eye is her eye on the same side of the screen. */
  function copyFace(scores, { mirror = true } = {}) {
    if (!scores) { for (const n of Object.keys(driven)) delete driven[n]; face.look = [0, 0]; return }
    const g = Array.isArray(scores) ? Object.fromEntries(scores.map(c => [c.categoryName, c.score])) : scores, x = n => g[n] ?? 0, mid = n => (x(n + "Left") + x(n + "Right")) / 2, [a, b] = mirror ? ["Right", "Left"] : ["Left", "Right"], lid = s => ease((x("eyeBlink" + s) - .18) / .42);
    setFace({ blink_L: lid(a), blink_R: lid(b), wide: mid("eyeWide"), squint: mid("eyeSquint") * .5, open: clamp(x("jawOpen") * 1.35, 0, 1), smile: mid("mouthSmile"), pucker: x("mouthPucker") * .8, funnel: x("mouthFunnel"), press: mid("mouthPress") * .6, frown: mid("mouthFrown"), brow_up: mid("browOuterUp"), brow_inner: x("browInnerUp"), brow_down: clamp((mid("browDown") - .38) * 1.6, 0, 1) });
    const h = (x("eyeLookOutLeft") + x("eyeLookInRight") - x("eyeLookInLeft") - x("eyeLookOutRight")) / 2; face.look = [h * (mirror ? -1 : 1), mid("eyeLookUp") - mid("eyeLookDown")];
  }
  function live(dt) {
    for (const n of NAMES) want[n] = REST[n] ?? 0;
    if (face.alive && !("blink_L" in driven)) { shut -= dt; if (shut < -.17) shut = Math.random() < .14 ? .12 : 1.6 + Math.random() * 3.6; const k = shut < 0 ? Math.sin(Math.min(1, -shut / .17) * Math.PI) ** .7 : 0; want.blink_L = want.blink_R = k }
    if (face.alive) { glance -= dt; if (glance < 0) { glance = .7 + Math.random() * 2.4; gaze = Math.random() < .55 ? [0, 0] : [(Math.random() - .5) * .5, (Math.random() - .5) * .22] } }
    if (face.talking) { next -= dt; if (next < 0) { next = .08 + Math.random() * .1; sound = Math.random() < .12 ? {} : SOUNDS[Math.floor(Math.random() * SOUNDS.length)] } for (const n in sound) want[n] = Math.max(want[n], sound[n]); want.brow_up = .18 + .16 * Math.sin(time.value * 1.7) }
    Object.assign(want, driven); if (want.open > .1) want.press = 0;
    for (const n of NAMES) { const fast = n[2] === "i" && n[0] === "b" ? 60 : 20; shown[n] = dt ? (shown[n] ?? 0) + (want[n] - (shown[n] ?? 0)) * (1 - Math.exp(-dt * fast)) : want[n]; put(n, clamp(shown[n], 0, 1)) }
    const k = dt ? 1 - Math.exp(-dt * 28) : 1; for (const i of [0, 1]) eye[i] += (clamp(face.look[i] + (face.alive && !("open" in driven) ? gaze[i] : 0), -1, 1) - eye[i]) * k;
    for (const e of ["eye_L", "eye_R"]) B[e].quaternion.setFromEuler(new T.Euler(-eye[1] * .32, eye[0] * .5, 0));
  }

  // ---------------------------------------------------------------- what the app calls
  const wanted = Q(), basis = new T.Matrix4(), p3 = V(), dir = V();
  const fig = {
    root, bones: B, meshes: M, height, face, setFace, copyFace, fingers, turns: now, x: 0, y: 0, z: 0,
    colors: { suit: c => { cloth.color.set(c); cloth.sheenColor.set(c).lerp(new T.Color("#fff"), .25) }, hair: c => { const k = new T.Color(c), base = new T.Color("#50362a"); k.setRGB(k.r / base.r, k.g / base.g, k.b / base.b); root_.value.copy(k); hair.color.copy(k); wisps.color.copy(k); hair.sheenColor.set(c).lerp(new T.Color("#fff"), .3); wisps.sheenColor.copy(hair.sheenColor) } },
    /** Darken the skin where the lights are strong, or it washes out. */
    dim(k) { for (const m of [M.Head, M.Body]) m.material.color.setScalar(k) },
    /** Bend the toes when a heel lifts, then stand the lowest point on the floor with the hips over x, y. */
    plant() {
      root.position.set(0, 0, 0); root.updateMatrixWorld(true); let low = lowest();
      for (const [, S] of SIDES) { dir.copy(to("foot_" + S, "toes_" + S)); dir.y = 0; dir.normalize().transformDirection(B["foot_" + S].matrixWorld); const drop = Math.asin(clamp(-dir.z, -1, 1)), h = (p3.setFromMatrixPosition(B["toes_" + S].matrixWorld).z - low) / (unit * root.scale.x), near = 1 - ease((h - .05) / .06); B["toes_" + S].quaternion.setFromAxisAngle(V(1, 0, 0), drop > .06 ? -Math.min(drop, .95) * near + .25 * (1 - near) : 0) }
      root.updateMatrixWorld(true); low = lowest(); p3.setFromMatrixPosition(B.root.matrixWorld); root.position.set(fig.x - p3.x, fig.y - p3.y, fig.z - low); root.updateMatrixWorld(true);
    },
    /** q: LifeSolver's turns by joint name. body: BodyReader's result (for where the whole body faces). dt = 0 jumps there. */
    follow(q, body, dt, smoothing = .35) {
      const k = dt ? 1 - Math.exp(-dt * (45 - 30 * smoothing)) : 1, most = dt ? 15 * dt : 9, go = (a, b) => { const d = a.angleTo(b); a.slerp(b, d > 1e-4 ? Math.min(k, most / d) : 1) };
      if (body) { basis.makeBasis(V(...body.x), V(...body.y), V(...body.z)); go(root.quaternion, Q().slerp(wanted.setFromRotationMatrix(basis), body.seen ?? 1)) }
      for (const n in q) if (now[n]) go(now[n], q[n]); fig.update(dt);
    },
    /** Redraw the joints from `turns` and move whatever moves by itself. */
    update(dt = 0) { time.value += dt; breath = Math.sin(time.value * 1.5); pose(); fig.plant(); swing(dt); live(dt); root.updateMatrixWorld(true) }
  };
  fig.update(0); return fig;
}
