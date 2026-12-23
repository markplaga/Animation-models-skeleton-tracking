// The dancer for the tests. Pictures are left out, since node cannot decode them.
import { readFileSync } from "node:fs";
import * as T from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { loadDancer } from "../src/dancer.js";

globalThis.self ??= globalThis;
const read = f => readFileSync(new URL(f, import.meta.url));
class Bare { async loadAsync() {
  const b = read("../data/dancer.glb"), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)); delete g.images; delete g.textures;
  for (const m of g.materials) { delete m.normalTexture; delete m.pbrMetallicRoughness?.baseColorTexture; delete m.pbrMetallicRoughness?.metallicRoughnessTexture; delete m.occlusionTexture; delete m.emissiveTexture }
  let j = Buffer.from(JSON.stringify(g)); j = Buffer.concat([j, Buffer.alloc(-j.length & 3, 32)]); const out = Buffer.concat([b.subarray(0, 20), j, b.subarray(20 + n)]); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(j.length, 12);
  return new GLTFLoader().parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), "");
} }
export const fig = await loadDancer({ T, GLTFLoader: Bare, url: "", height: 340 });
