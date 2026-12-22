// Joins the robots' screen (host) and extra cameras (remotes). They meet through the owner's relay, the same
// one VertBird uses, then talk directly over the local network when it lets them. No pictures are ever sent.
const RELAYS = ["wss://marktheartist-rubens-tube-relay.hf.space/ws", "wss://marktheartist-boxsmith-relay.hf.space/ws"];
const APP = "copycat", id = () => Math.random().toString(36).slice(2, 10);
export const newCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
/** For trying it without the relay: ?relay=/ws on this page's own server. */
const relays = () => { const r = new URLSearchParams(location.search).get("relay"); return r ? [new URL(r, location.href.replace(/^http/, "ws")).href] : RELAYS };

class Relay {
  // on: { message(m), state("connecting" | "ready" | "nohost"), code(newCode) }
  constructor(role, code, on) {
    Object.assign(this, { role, code, on, urls: relays(), at: 0, tries: 0, met: false, closed: false, ready: false });
    this.wake = () => { if (document.visibilityState === "visible" && !this.closed && !this.ws) { this.tries = 0; this.open() } };
    document.addEventListener("visibilitychange", this.wake); addEventListener("online", this.wake); this.open();
  }
  open() {
    clearTimeout(this.timer); if (this.closed) return; let ws, next = false, wait = 0;
    try { ws = this.ws = new WebSocket(this.urls[this.at]) } catch { this.ws = null; this.on.state("connecting"); return }
    const slow = setTimeout(() => { next = true; ws.close(); end() }, 12000); // a sleeping relay needs a while to wake
    const end = () => {
      clearTimeout(slow); if (this.ws !== ws) return; this.ws = null; if (this.closed) return;
      if (!this.ready || next) this.at = (this.at + 1) % this.urls.length; if (this.ready) { this.ready = false; this.on.state("connecting") }
      this.timer = setTimeout(() => this.open(), wait || Math.min(10000, 800 * 1.7 ** this.tries++));
    };
    ws.onopen = () => ws.send(JSON.stringify({ t: "join", room: this.code, role: this.role }));
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data) } catch { return } if (this.ws !== ws) return;
      if (m.t === "joined") { clearTimeout(slow); this.ready = this.met = true; this.tries = 0; this.taken = 0; this.on.state("ready") }
      else if (m.t === "nohost") { this.on.state("nohost"); wait = 1500 }
      else if (m.t === "hostgone") this.on.state("nohost"); else if (m.t === "hostback") this.on.state("ready");
      else if (m.t === "error" && !m.code && !this.ready && this.role === "host") {
        // The code is taken. After a dropped connection that is our own old one, which the relay lets go of within a minute.
        if (!this.met || (this.taken = (this.taken ?? 0) + 1) > 10) { this.code = newCode(); this.met = false; this.taken = 0; this.on.code?.(this.code) } this.at = (this.at || this.urls.length) - 1; wait = this.met ? 6000 : 300;
      }
      else if (m.app === APP && m.from !== this.role) this.on.message(m);
    };
    ws.onclose = end; ws.onerror = () => {};
  }
  send(m) { if (this.ready && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ ...m, app: APP, from: this.role })) }
  close() { this.closed = true; clearTimeout(this.timer); document.removeEventListener("visibilitychange", this.wake); removeEventListener("online", this.wake); this.ws?.close(); this.ws = null }
}
/** Waits for the addresses, so that one message each way is enough. Same network only: no outside address service is asked. */
const settled = pc => new Promise(ok => { if (pc.iceGatheringState === "complete") return ok(); pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && ok()); setTimeout(ok, 1500) });

const POINTS = 33, big = (v, m) => Math.round(Math.max(-m, Math.min(m, v)));
export const pack = world => world && world.flatMap(p => [big(p.x * 1000, 5000), big(p.y * 1000, 5000), big(p.z * 1000, 5000), big((p.visibility ?? 1) * 100, 100)]);
/** Null for "nobody in view", undefined for anything malformed. */
export function unpack(a) {
  if (a === null) return null; if (!Array.isArray(a) || a.length !== POINTS * 4 || !a.every(v => Number.isFinite(v) && Math.abs(v) <= 5000)) return;
  return Array.from({ length: POINTS }, (_, i) => ({ x: a[i * 4] / 1000, y: a[i * 4 + 1] / 1000, z: a[i * 4 + 2] / 1000, visibility: Math.max(0, Math.min(1, a[i * 4 + 3] / 100)) }));
}

/** The robots' screen. on: { state, code, skeleton(cam, time, world), joined(cam), left(cam) } */
export class Host {
  constructor(code, on) { this.on = on; this.cams = new Map(); this.relay = new Relay("host", code, { message: m => this.#take(m), state: on.state, code: on.code }); this.beat = setInterval(() => this.#tidy(), 1000) }
  get code() { return this.relay.code }
  #take(m) {
    const cam = m.cam; if (typeof cam !== "string" || !/^[a-z0-9]{4,12}$/.test(cam)) return;
    if (m.t === "bye") return this.drop(cam);
    let c = this.cams.get(cam);
    if (!c) { if (this.cams.size >= 4) return; let n = 2; while ([...this.cams.values()].some(o => o.n === n)) n++; this.cams.set(cam, c = { n, pc: null, direct: null }); this.on.joined(cam) }
    const now = performance.now(); c.heard = now;
    if (m.t === "ping") this.#to(c, { t: "pong", to: cam, a: m.a, b: now });
    else if (m.t === "pose") { const w = unpack(m.w); if (w !== undefined && Number.isFinite(m.at) && now - m.at < 1500) this.on.skeleton(cam, Math.min(m.at, now), w) }
    else if (m.t === "offer" && globalThis.RTCPeerConnection) this.#answer(c, cam, m).catch(e => console.warn("No direct link, using the relay.", e));
  }
  #to(c, m) { if (c.direct?.readyState === "open") c.direct.send(JSON.stringify(m)); else this.relay.send(m) }
  async #answer(c, cam, m) {
    c.pc?.close(); const pc = c.pc = new RTCPeerConnection({ iceServers: [] });
    pc.ondatachannel = e => { c.direct = e.channel; c.direct.onmessage = k => { try { this.#take({ ...JSON.parse(k.data), cam }) } catch { /* not ours */ } } };
    await pc.setRemoteDescription({ type: "offer", sdp: m.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await settled(pc);
    this.relay.send({ t: "answer", to: cam, n: m.n, sdp: pc.localDescription.sdp });
  }
  /** Tell every camera how it is doing. */
  tell(how) { for (const [cam, c] of this.cams) this.#to(c, { t: "how", to: cam, n: c.n, how: how(cam) }) }
  #tidy() { const now = performance.now(); for (const [cam, c] of this.cams) if (now - c.heard > 12000) this.drop(cam) }
  drop(cam) { const c = this.cams.get(cam); if (!c) return; c.pc?.close(); this.cams.delete(cam); this.on.left(cam) }
  close() { clearInterval(this.beat); for (const c of this.cams.values()) c.pc?.close(); this.relay.close() }
}

/** An extra camera. on: { state, how({ n, how }) } */
export class Remote {
  constructor(code, on) {
    this.cam = id(); this.on = on; this.trips = []; this.shift = null; this.pc = this.direct = null; this.n = 0;
    this.relay = new Relay("remote", code, { message: m => this.#take(m), state: s => { on.state(s); if (s === "ready") { this.#ping(); this.#dial() } } });
    this.beat = setInterval(() => { this.#ping(); if (++this.beats % 10 === 0) this.#dial() }, 1000); this.beats = 0;
    this.bye = () => this.relay.send({ t: "bye", cam: this.cam }); addEventListener("pagehide", this.bye);
  }
  get isDirect() { return this.direct?.readyState === "open" }
  #send(m) { m.cam = this.cam; if (this.isDirect) this.direct.send(JSON.stringify(m)); else this.relay.send(m) }
  #ping() { this.#send({ t: "ping", a: performance.now() }) }
  #take(m) {
    if (m.to !== this.cam) return;
    if (m.t === "pong") { // The quickest recent round trip tells best how far apart the two clocks are.
      const now = performance.now(), trip = now - m.a; if (!(trip >= 0)) return; this.trips.push({ trip, shift: m.b - (m.a + now) / 2 }); if (this.trips.length > 30) this.trips.shift();
      const best = this.trips.reduce((a, b) => b.trip < a.trip ? b : a); this.shift = best.shift; this.trip = trip;
    }
    else if (m.t === "how") this.on.how(m); else if (m.t === "answer" && m.n === this.n && this.pc?.signalingState === "have-local-offer") this.pc.setRemoteDescription({ type: "answer", sdp: m.sdp }).catch(() => {});
  }
  async #dial() {
    if (this.isDirect || !this.relay.ready || !globalThis.RTCPeerConnection || this.fails > 4) return; this.fails = (this.fails ?? 0) + 1;
    try {
      this.pc?.close(); const n = ++this.n, pc = this.pc = new RTCPeerConnection({ iceServers: [] }), ch = pc.createDataChannel("pose", { ordered: false, maxRetransmits: 0 });
      ch.onopen = () => { this.direct = ch; this.fails = 0 }; ch.onclose = () => { if (this.direct === ch) this.direct = null }; ch.onmessage = e => { try { this.#take(JSON.parse(e.data)) } catch { /* not ours */ } };
      await pc.setLocalDescription(await pc.createOffer()); await settled(pc); if (this.pc === pc) this.relay.send({ t: "offer", cam: this.cam, n, sdp: pc.localDescription.sdp });
    } catch (e) { console.warn("No direct link, using the relay.", e) }
  }
  /** at: when the picture was taken, on this device's clock. */
  pose(at, world) { if (this.shift === null) return; const now = performance.now(); if (now - (this.sent ?? 0) < 30) return; this.sent = now; this.#send({ t: "pose", at: Math.round((at + this.shift) * 10) / 10, w: pack(world) }) }
  close() { this.bye(); removeEventListener("pagehide", this.bye); clearInterval(this.beat); this.pc?.close(); this.relay.close() }
}
