// Finds a person's 33 body landmarks in each video frame, on this device.
import { FilesetResolver, PoseLandmarker } from "../vendor/mediapipe/vision_bundle.mjs";

const HERE = new URL("../vendor/mediapipe/", import.meta.url).href.replace(/\/$/, "");
export const BONES = PoseLandmarker.POSE_CONNECTIONS.map(c => [c.start, c.end]);

export class Tracker {
  constructor() { this.task = null; this.where = ""; this.ts = 0; this.ms = 0; this.loading = null }

  load(progress) { return this.loading ??= this.#load(progress).catch(e => { this.loading = null; throw e }) }
  async #load(progress) {
    const res = await fetch(HERE + "/pose_landmarker_full.task"); if (!res.ok) throw new Error("The tracking model did not download.");
    const all = +res.headers.get("content-length") || 9.4e6, parts = []; let got = 0;
    for (const r = res.body.getReader(); ;) { const { done, value } = await r.read(); if (done) break; parts.push(value); got += value.length; progress?.(Math.min(1, got / all)) }
    this.model = new Uint8Array(await new Blob(parts).arrayBuffer());
    this.files = await FilesetResolver.forVisionTasks(HERE);
    if (new URLSearchParams(location.search).has("cpu")) return this.#start("CPU");
    try { await this.#start("GPU") } catch (e) { console.warn("No GPU tracking, using the processor.", e); await this.#start("CPU") }
  }
  async #start(delegate) {
    this.task?.close(); this.task = null;
    this.task = await PoseLandmarker.createFromOptions(this.files, { baseOptions: { modelAssetBuffer: this.model.slice(), delegate }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
    this.where = delegate;
  }
  /** Returns { world, image }, or null when nobody is in view, or undefined while not ready. */
  find(video) {
    if (!this.task) return;
    const t = performance.now(); this.ts = Math.max(this.ts + 1, Math.round(t));
    try {
      const r = this.task.detectForVideo(video, this.ts); this.ms += (performance.now() - t - this.ms) * .1;
      const world = r.worldLandmarks[0], image = r.landmarks[0]; if (!world) return null;
      if (!Number.isFinite(world[11].x)) throw new Error("The tracker returned empty numbers.");
      return { world, image };
    } catch (e) {
      if (this.where !== "GPU") throw e;
      console.warn("GPU tracking failed, using the processor.", e); this.where = "CPU"; this.task = null; this.#start("CPU").catch(console.error);
    }
  }
}
