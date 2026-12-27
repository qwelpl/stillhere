# Input and target for a learned tiny-movement model

Face mode is on branch `record`: `src/app.js` (start of a run, `grab`, `finish`), `src/face.js`, `src/motion.js`, `src/stats.js`.

## 1. What face mode sees

- At the start of a run the app finds the face once with MediaPipe Face Landmarker (`findFace`, `faceCrop` in `src/face.js`): the box around all 478 landmarks, padded 25% each side. That crop is fixed for the whole run.
- Each frame the crop is drawn at 160 px wide (height keeps the aspect, about 180 to 220 px), converted to grey (0.299 R + 0.587 G + 0.114 B), sampled at 10 fps (`grab` in `src/app.js`).
- `MotionField` (`src/motion.js`), block 8 px, lag 1 s, `rigid: true`. For every frame it gives one Lucas-Kanade displacement (vx, vy, in crop pixels) per 8x8 block, against the frame 1 s earlier. Removed first: the whole-picture shift (camera), the median block shift, then a robust affine fit over all blocks (head shift, turn, nod, leaning in). So the input is a motion field of about 20 x 26 blocks x 2 channels at 10 fps, in pixels, not raw pixels.
- The blocks tested are those inside the command's face area (`areaBox`): the lips box padded 50% across and 90% up and down for "Open your mouth", eyes or brows plus eyes for the others.

## 2. Windows and what one detection is

- One run: rest of 20 s (app) or 10 s (capture page), then N commands (8 in the app, 6 on the capture page) on an irregular schedule, 7 to 17 s apart (`schedule` in `src/protocol.js`). `ends` are the times each spoken command finished.
- Response window: by default the mean over 0.3 to 3.0 s after each command end minus the mean over 1.5 s before it. With the learned kernel (`src/kernel.json`, used in the app) one weight per 0.1 s lag from -1.5 s to +3.0 s.
- One detection is per run, not per command: the run says yes when p < 0.05.

## 3. Decision rule (`commandTest` in `src/stats.js`)

- For each block, average the displacement vectors across all commands at each lag, take the energy of that average, weight it by lag, and divide by the block's own motion variance over the whole recording.
- The null is the same recording with the whole command schedule slid to every other offset, with a guard of one window at each end. The statistic is the max over the tested blocks. p = (number of shifts whose max is at least the real max, plus 1) / (shifts + 1).
- Target: 5% false alarms per run, exact for any fixed scoring. A learned model is fine if it only changes the per-block score (a fixed function of the motion field and the command times, the same for real and shifted schedules), so the permutation test stays exact. It must not decide yes or no on its own.

## 4. Browser limits

- Runs on a phone, all on the device. Under about 2 MB of weights, and scoring one run (about 600 frames x 500 blocks, plus about 500 shifted schedules) in under about 2 s on a phone. Plain JavaScript (JSON weights and a hand-written forward pass) is preferred. No new runtime.

## 5. Baseline to beat

- Real adult (practice run 1, "open your mouth", Aarav, laptop camera at arm's length): app before p = 0.33 (whole picture) or 0.19 (person box). Face mode p = 0.027 bench, 0.029 in the browser. That is one practice run, not a result.
- Held-out test: runs 5 to 12 of Aarav's recordings, scored only after the method is frozen on runs 1 to 4. The model has to raise the hit rate on respond runs at the same 5% false-alarm rate on still runs (and on still runs with random schedules). Infant benchmark numbers for face mode are in `bench/out/facemode.json` once that run finishes.
- Recordings of Aarav stay on his Mac and never leave it. They cannot be sent to the cloud thread.

## Frozen method (2026-12-27, before runs 5 to 12 were opened)

Tuned on practice runs 1 to 4 only. Kept: face crop at 160 px, 8 px blocks, head movement removed (`rigid: true`), command area mask, learned kernel. Not kept: capping big movements (`clip`, no clear gain on runs 1 to 4), a brows-only area (no gain on run 3). Runs 5 to 12 are scored with this commit and nothing after it.
