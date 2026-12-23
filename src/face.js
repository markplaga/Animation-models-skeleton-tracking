// Reads the face (blink, smile, open mouth, gaze and so on) in a close crop of the video, on this device.
import { FilesetResolver, FaceLandmarker } from "../vendor/mediapipe/vision_bundle.mjs";

const HERE = new URL("../vendor/mediapipe/", import.meta.url).href.replace(/\/$/, "");

/** The square around the head, in pixels, from the body tracker's first 13 points. null when the face is turned away or too small to read. */
export function headBox(p, vw, vh) {
  const at = i => [p[i].x * vw, p[i].y * vh], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const eyes = mid(at(2), at(5)), mouth = mid(at(9), at(10)), size = 2 * Math.max(away(at(7), at(8)) * 1.1, away(eyes, mouth) * 2.4), c = [eyes[0] * .55 + mouth[0] * .45, eyes[1] * .55 + mouth[1] * .45];
  if (!(size > 36) || Math.min(p[2].visibility ?? 1, p[5].visibility ?? 1) < .5) return null;
  if (c[0] < 0 || c[1] < 0 || c[0] > vw || c[1] > vh) return null;
  return { x: c[0] - size / 2, y: c[1] - size / 2, size };
}

export class FaceTracker {
  constructor() { this.task = null; this.loading = null; this.where = ""; this.ts = 0; this.ms = 0; this.next = 0; this.box = null; this.pic = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }); this.g = this.pic.getContext("2d") }
  load() { return this.loading ??= this.#load().catch(e => { this.loading = null; throw e }) }
  async #load() {
    const res = await fetch(HERE + "/face_landmarker.task"); if (!res.ok) throw new Error("The face model did not download.");
    this.model = new Uint8Array(await res.arrayBuffer()); this.files = await FilesetResolver.forVisionTasks(HERE);
    if (new URLSearchParams(location.search).has("cpu")) return this.#start("CPU");
    try { await this.#start("GPU") } catch (e) { console.warn("No GPU face tracking, using the processor.", e); await this.#start("CPU") }
  }
  async #start(delegate) {
    this.task = await FaceLandmarker.createFromOptions(this.files, { baseOptions: { modelAssetBuffer: this.model.slice(), delegate }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
    this.where = delegate;
  }
  /** Returns the scores by name, null when no face shows, or undefined when it is not time to look: the body comes first, so a slow device looks less often. */
  find(video, points) {
    const t = performance.now(); if (!this.task || t < this.next) return;
    const b = headBox(points, video.videoWidth, video.videoHeight); if (!b) { this.box = null; this.next = t + 60; return null }
    // Follow the head smoothly, or the tracker sees the crop shaking.
    const o = this.box, k = o && Math.hypot(b.x - o.x, b.y - o.y) < b.size * .3 && Math.abs(b.size / o.size - 1) < .3 ? .5 : 1; if (k < 1) for (const n in b) b[n] = o[n] + (b[n] - o[n]) * k; this.box = b;
    this.g.fillRect(0, 0, 256, 256); this.g.drawImage(video, b.x, b.y, b.size, b.size, 0, 0, 256, 256); this.ts = Math.max(this.ts + 1, Math.round(t));
    try {
      const c = this.task.detectForVideo(this.pic, this.ts).faceBlendshapes[0]?.categories; this.ms += (performance.now() - t - this.ms) * .2; this.next = t + Math.min(400, Math.max(45, this.ms * 3));
      return c?.length && Number.isFinite(c[1].score) ? Object.fromEntries(c.map(c => [c.categoryName, c.score])) : null;
    } catch (e) {
      const was = this.where, old = this.task; this.task = null; try { old.close() } catch { /* already broken */ }
      if (was !== "GPU") { console.error(e); return null } // the body goes on without the face
      console.warn("GPU face tracking failed, using the processor.", e); this.where = "CPU"; this.#start("CPU").catch(console.error); return null;
    }
  }
}
