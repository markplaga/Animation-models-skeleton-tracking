// How surfaces and shadows look: the quick look, and a photoreal one that can be switched on.
import * as T from "../vendor/three/three.module.min.js";

const all = []; let photo = false;
export const blink = { value: 0 }; // 1 = the lifelike robot's eyes are shut
const NOISE = `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

// Photoreal shadows: sharp where things touch, softer the further the shadow falls. A light's shadow.radius sets how large it is.
{
  const C = T.ShaderChunk, k = "shadowmap_pars_fragment", old = C[k];
  C[k] = old.replace("float getShadow(", `
#ifdef PHOTO
 float softShadow(sampler2D m,float size,vec3 c){
  float turn=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))),sum=0.,n=0.,lit=0.;
  for(int i=0;i<12;i++){float a=float(i)*2.4+turn;vec2 o=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.)*size*.12;float d=unpackRGBAToDepth(texture2D(m,c.xy+o));if(d<c.z-.0018){sum+=d;n+=1.;}}
  if(n<.5)return 1.;
  float r=clamp((c.z-sum/n)*size,.0009,.05);
  for(int i=0;i<24;i++){float a=float(i)*2.4+turn;vec2 o=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/24.)*r;lit+=step(c.z-r*.38-.0004,unpackRGBAToDepth(texture2D(m,c.xy+o)));}
  return lit/24.;
 }
#endif
float getShadow(`).replace("#if defined( SHADOWMAP_TYPE_PCF )", "#if defined( PHOTO )\nshadow=softShadow(shadowMap,shadowRadius,shadowCoord.xyz);\n#elif defined( SHADOWMAP_TYPE_PCF )");
  if (C[k].split("softShadow").length !== 3) console.warn("Soft shadows are not available.");
}

/** Register a material. real: what changes in the photoreal look. */
export function surface(mat, real = {}) {
  const plain = {}; for (const n in real) plain[n] = mat[n];
  const it = { mat, plain, real }; all.push(it); if (photo) apply(it); return mat;
}
function apply({ mat, plain, real }) { Object.assign(mat, photo ? real : plain); mat.defines ??= {}; if (photo) mat.defines.PHOTO = ""; else delete mat.defines.PHOTO; mat.needsUpdate = true }
export function setPhoto(on) { if (on !== photo) { photo = on; all.forEach(apply) } }

/**
 * The robots' wood and paint. `sheet` holds each point's place on its uncut part in mm, and in w what it is:
 * 1 wood, 0 paint, -1 a laser-cut plywood edge, 3 an eye. LONG: the grain runs along z instead of y.
 */
export const grain = mat => { mat.onBeforeCompile = s => {
  s.uniforms.blink = blink;
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 sheet; varying vec4 vS; uniform float blink;").replace("#include <begin_vertex>", `#include <begin_vertex>
  vS=sheet; if(sheet.w>2.5){transformed.z=mix(transformed.z,15.4,blink*.93);transformed.y+=blink*1.1;}`);
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vS;" + NOISE).replace("#include <color_fragment>", `#include <color_fragment>
  float bump=0.,rough=0.,wood=step(.5,vS.w)*step(vS.w,1.5),cut=step(vS.w,-.5);
#ifdef PHOTO
 #ifdef LONG
  vec3 q=vec3(vS.x,vS.y*.5,vS.z);
 #else
  vec3 q=vec3(vS.x,vS.z,vS.y);
 #endif
  float near=1.-smoothstep(.25,1.1,length(fwidth(q))); // fine detail fades before it can shimmer
  if(wood>.5){
   float warp=vn(vec3(q.xy*.05,q.z*.012))*9.,ring=.5+.5*sin((q.x+warp*2.4+q.y*.6)*.62),fib=vn(vec3(q.xy*3.2,q.z*.11)),pore=smoothstep(.72,.95,vn(vec3(q.xy*5.,q.z*.22)+7.)),cloud=vn(q*.035);
   diffuseColor.rgb*=mix(vec3(.9,.83,.72),vec3(1.05,1.04,1.01),mix(.5,fib,.35+.4*near)*.55+ring*.25+cloud*.3);
   diffuseColor.rgb*=1.-.2*pore*near; bump=(fib*.10-pore*.14)*near; rough=.12*(fib-.5)+.05;
  } else if(cut>.5){
   float ply=.5+.5*sin(vS.z*4.2),char_=vn(q*.9); diffuseColor.rgb*=mix(.5,1.05,ply*.55+char_*.45); rough=.15;
  } else if(vS.w<.5){
   float brush=vn(vec3(q.xy*1.6,q.z*.12)),wear=vn(q*.07); diffuseColor.rgb*=.93+.09*wear+.04*brush; bump=brush*.05*near; rough=.16*(wear-.4);
  } else rough=-.35;
#else
  float g=sin(vS.x*2.1+1.7*sin(vS.y*.06+vS.x*.21))*.5+sin(vS.x*5.3+2.*sin(vS.y*.045))*.3; diffuseColor.rgb*=1.+.06*g*wood;
#endif`).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+rough,.06,1.);").replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
#ifdef PHOTO
  { vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx); float det=dot(sx,r1);
    normal=normalize(abs(det)*normal-sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2)); }
#endif`);
}; return mat };
