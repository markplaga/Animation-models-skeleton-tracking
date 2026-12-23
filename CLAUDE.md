# Project brief

Goal, in the owner's words: "a web app that will realistically display figures, like robots, and follow the pose as perceived by skeleton tracking of human."

The first version is built (see "The app"). Items under "Suggested design" that are not in it yet are proposals and can change.

## Working with the owner
- When the owner asks for a change, merge it into `main` and push once the tests pass. Don't ask first (standing instruction). `main` is the live site.

## The app
- Plain static files, no build step. `npm start` serves it on port 8000, `npm test` runs the pose tests.
- `src/pose.js`: all pose math, no dependencies. `src/human.js`: demo performer that emits MediaPipe-style landmarks. `src/figure.js`: robot loader, floor planting. `src/stage.js`: scene and camera. `src/tracker.js`: MediaPipe. `src/app.js`: sources and controls.
- `vendor/` holds three.js 0.160.1, tasks-vision 1.2.3 with its wasm, the full pose model and the fonts, so nothing loads from other sites. MediaPipe tries to send usage metrics to Google; the `connect-src` rule in `index.html` blocks that. Keep it.
- The tracker reads upright people as leaning about 8-10 degrees toward the camera and faces as sloping 16 degrees; `CAMERA_LEAN` and `FACE_SLOPE` correct this (measured on two photos only).
- The `wood` robot's wrists and ankles are not in the owner's original CAD. `tools/add_wrists_ankles.py` made them from his own sheet outlines and hinge (`check` reports collisions). `reference/robot-dance.html` still has the robot without them.
  - `wrist` / `ankle` swing about X (positive = hand forward, toes up), then `wrist_sway` / `ankle_sway` about Y. Limits: wrist 60 and 25 degrees, ankle 40 and 20.
  - Foot roll and forearm twist cannot be tracked: a foot on the ground stays level, a lifted one follows the shin.
- `src/life.js`: the lifelike woman (`life`) and man (`man`), `makeLife(kind)`: sizes in `SIZE`, shapes made in code (`woman()`, `man()`), ball joints, and `LifeSolver`, which gives each link a quaternion relative to its parent instead of joint angles. `RANGE` holds their human limits. Eyes must sit at z 16.5 in the head: the blink shader closes them there. Waist twist, forearm roll and foot heading are tracked for these two, the dancer and `curvy` only.
- `src/dancer.js` + `data/dancer.glb`: the dancer (`dancer`), one skinned mesh that uses `LifeSolver`'s turns. Loaded only when picked (13 MB). Every bone rests unturned; `FIX` turns the file's A-pose into the solver's rest pose. Weights and faces come from MakeHuman (CC0).
  - `figures.dancer.fig` also has `setFace({ open, smile, blink, ... })`, `copyFace(scores)` for MediaPipe Face Landmarker blendshapes, `face.talking`, `fingers`, and `colors.suit()` / `colors.hair()`.
- `src/face.js`: `FaceTracker` reads blendshapes from a 256-pixel crop around the head, placed by the body points, because a face is tiny in a full-body picture. Loaded only for the dancer with a camera or video (`vendor/mediapipe/face_landmarker.task`, 3.8 MB). It looks less often on slow devices. Extra cameras do not send faces. Tested on renders of the dancer and one photo, not on a live person.
  - Fake-camera tests must film at 640x480, the size the app asks for: Chromium's test camera gives the tracker a wrongly scaled picture otherwise.
- `data/curvy.json`: the curvy plywood robot (`curvy`), 511 mm tall at true size, from her own CAD (the "Hardware store robot" 3D Builds design, 32 hand-posed joints, no motors, never built). After a CAD change, export the meshes and rerun `tools/export_curvy.mjs`. Same layout as `robots.json`, plus `hip` and each part's `paint` groups `[triangles, color, kind]`.
  - `src/curvy.js`: `CurvySolver` takes `LifeSolver`'s turns and splits them over her single-axis joints. Her elbow is a hinge, so the arm must roll first; in the fast dance it trails for a few frames. `pelvis_*` joints are not in the CAD.
- `SPOTS` in `src/app.js` places each combination of robots; `around` adds the dancer and `placed` the man (two rows from four figures up).
- `src/room.js`: the living room. `assets/room/loft.webp` is the 360-degree loft photo from the owner's Vertbird-2 repo, blurred by `tools/blur_room.py`; it is backdrop, reflections and soft light. The coffee table and desk (`PLACES`) are modeled to scale; the top is always z = 0. `wood_table_001.webp` is Poly Haven, CC0.
  - The dance floor (`stage`, `lounge()` in `src/room.js`) is a lit oak platform on a table in a night lounge. `assets/room/lounge.webp` is not a photo: `tools/render_lounge.py` models the lounge and path-traces it with Blender (`pip install bpy`, about 10 minutes), guests being the dancer in other clothes. Each place's picture loads when first picked; if it fails, `stage.js` shows a plain floor.
  - `mirror()` draws the figures again from below for the floor's reflection: photoreal only, and off once the device has had to lower its sharpness. The target must stay `RGBA8`.
- `src/looks.js`: every material goes through `surface()`, which holds its plain and photoreal values; `setPhoto` switches them by a `PHOTO` define (wood detail, contact-hardening shadows patched into three's shadow chunk). `stage.live(place, photo)` sets the lights. Keep the key light well above the environment light or the shadows wash out.
- `manners` in `src/app.js`: waving at people who step into view, reactions to a tap (`GREETINGS` in `src/human.js`), and idling when nobody is in view.
- Extra cameras: `camera.html` + `src/helper.js` track on a second or third device and send body points only. Pairing is a 6-digit code or QR (`vendor/qrcode`).
  - `src/link.js`: the devices meet through the owner's own relay (Hugging Face Space `MarkTheArtist/rubens-tube-relay`, then `boxsmith-relay`; the same ones VertBird uses, 60 messages a second per device), then switch to a direct WebRTC channel on the same network (no STUN server). `?relay=/ws` uses a relay on the page's own server, for tests. Both pages' `connect-src` must list the relays.
  - `src/fuse.js`: lines the cameras up from the skeletons alone, learns how much each one squashes depth, carries late skeletons to now, and blends each joint by which camera sees it best. Only tested with simulated side views (`test/fuse.test.js`).
- A video file plays with its sound (`playVideo` in `src/app.js`); if the browser refuses, it plays silently and the speaker button turns sound on. The camera is always muted.
- `?cpu` in the address forces tracking on the processor.
- Not built yet: recording to video, extra figures, two people, jumps (the lowest point always stays on the floor).

## What is here
- `data/robots.json`: both plywood robots' real CAD parts and joints, in mm, Z up, front facing -Y. Keys `wood` (his own cross-piece hinges, two-way joints) and `bolt` (bolted pivots).
  - `parts[]`: `v` = base64 int16 vertices x 50, `i` = base64 uint16 indices, `face` = number of face triangles (the rest are charred cut edges), `c` = color.
  - `bodies[]`: `part`, `m` = 3x4 placement, `j` = joint chain from the root outward.
  - `joints{}`: `axis`, `at` (pivot), `limit` in degrees.
- `reference/robot-dance.html`: working three.js 0.160.1 page. Reuse its `robot()` loader and `pose()`, wood-grain shader, lighting, camera fitting and drag/pinch controls.
- `reference/export-robots.py`: how `robots.json` was made. It needs CAD files that are not in this repo.

## Joint facts
- Suffix `_r` is the robot's +X side, which is on the viewer's right when it faces the camera (anatomically its left).
- Shoulders, hips and elbows: the first joint swings about X (positive = forward), then `_out` / `_sway` swings about Y. For a limb direction d in the parent's frame: out = asin(d.x), swing = atan2(-d.y, -d.z). Knees swing the other way.
- There are always two solutions, (a, b) and (a+180, 180-b). Pick the one nearest the last frame, and damp the swing when the limb is almost straight out sideways, or it will flip.
- The `bolt` shoulders, elbows, hips and knees have one axis only. Its neck only turns; the `wood` neck only nods and tilts.
- Real limits stop the `wood` arms at about 85-90 degrees, so arms overhead need a mode that ignores limits.
- `stand.*` bodies are the wood robot's stand. Leave them out when it moves freely.

## Suggested design
- Tracking: MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`, pin a version), VIDEO mode, GPU with a CPU fallback. Use `worldLandmarks` (meters, hip-centered); map to robot axes as X = x (or -x when mirrored), Y = z, Z = -y. Check the signs on a real person.
- Pipeline: landmarks -> One Euro filter -> torso frame from shoulders and hips -> limb directions -> joint angles -> plant the lowest point on the floor. Relax limbs whose visibility is low, so upper-body-only views work.
- Sources: live camera, a video file, and built-in demo moves that go through the same pipeline, so it works and can be tested with no camera.
- Controls: choose one or more figures, mirror on/off, real joint limits vs free, smoothing, small camera preview with the skeleton drawn on it, full screen (exit button in the lower left), record to video.
- Later: more figures (artist's mannequin, metal robot), load your own rigged GLB, two people driving two figures.
- Realism: environment lighting, soft shadows, wood grain and charred edges.

## Hosting
- GitHub Pages, plain static files with relative paths. Camera access needs HTTPS, which Pages has. Main phone: iPhone 14 Pro Max in Safari, so request the camera from a tap.
- On the first deploy, give the owner this link to turn Pages on: https://github.com/markplaga/Animation-models-skeleton-tracking/settings/pages
- Camera video should stay on the device.
