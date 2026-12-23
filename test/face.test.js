// Face copying: the crop around the head, and whose left is whose.
import test from "node:test";
import assert from "node:assert/strict";
import { headBox } from "../src/face.js";
import { person, MOVES } from "../src/human.js";
import { fig } from "./dancer-figure.js";

test("the crop holds the whole face, near or far, and skips a face that is hidden or tiny", () => {
  const p = person(MOVES.home.at(0)).image;
  for (const [w, h] of [[720, 1280], [1280, 720]]) { const b = headBox(p, w, h); assert.ok(b, `${w}x${h}`); for (let i = 0; i < 11; i++) { const x = (p[i].x * w - b.x) / b.size, y = (p[i].y * h - b.y) / b.size; assert.ok(x > .1 && x < .9 && y > .1 && y < .9, `${i}: ${x} ${y}`) } }
  assert.equal(headBox(p, 60, 100), null); assert.equal(headBox(p.map(q => ({ ...q, visibility: .1 })), 720, 1280), null); assert.equal(headBox(p.map(q => ({ ...q, x: q.x + 2 })), 720, 1280), null);
});
test("her face copies yours like a mirror, or as if you were her, and lets go again", () => {
  const head = fig.meshes.Head, val = n => head.morphTargetInfluences[head.morphTargetDictionary[n]], settle = () => { for (let i = 0; i < 40; i++) fig.update(1 / 30) };
  const you = { eyeBlinkRight: .8, jawOpen: .6, mouthSmileLeft: .7, mouthSmileRight: .7, browDownLeft: .35, browDownRight: .35, eyeLookOutLeft: .8, eyeLookInRight: .8 };
  fig.copyFace(you, { mirror: true }); settle(); assert.ok(val("blink_L") > .9 && val("blink_R") < .1, "mirror wink"); assert.ok(val("open") > .7 && val("smile") > .6 && val("brow_down") < .05); assert.ok(fig.bones.eye_L.quaternion.y < -.1, "mirror gaze");
  fig.copyFace(you, { mirror: false }); settle(); assert.ok(val("blink_R") > .9 && val("blink_L") < .1, "own wink"); assert.ok(fig.bones.eye_L.quaternion.y > .1, "own gaze");
  fig.copyFace(null); settle(); assert.ok(val("open") < .05, "lets go");
});
