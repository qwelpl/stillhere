# Stillhere

A phone test for whether someone who looks unresponsive is following commands.

About one in four people who appear completely unresponsive after a brain injury can follow commands in their head [1]. Many of them also make tiny movements when asked, too small to see at the bedside. Stony Brook's SeeMe study filmed 37 comatose patients with a lab camera and found eye opening to command 4.1 days before clinicians did, and mouth movements in 16 of 17 patients without a tube in the way; two blinded raters watching the same videos agreed with each other at kappa 0.44 [2]. Their video isn't public and their setup is a zoom camera on a tripod at the end of the bed.

Stillhere runs the same kind of test in a browser on any phone, and its "yes" comes with a stated false-alarm rate.

Try it: https://stillhere-eta.vercel.app (open on a phone, prop it up facing someone, press Start).

## How it works

1. **Protocol.** 20 s of quiet baseline, then one command ("Open your mouth", "Squeeze your hand", ...) spoken eight times on an irregular schedule, 11 to 17 s apart. The phone voice or a recorded familiar voice.
2. **Motion.** Frames are shrunk to 320 px on the long side and cut into 12 px blocks. Each block gets a Lucas-Kanade displacement against the frame one second earlier, after the whole-picture shift (phone, bed, head drift) is found coarse to fine and removed, and the median block motion is subtracted. What's left is local deformation.
3. **Evoked response.** For every block, the displacement vectors after each command are averaged across commands at each moment 0.3 to 3 s after the command ended (minus the same for 1.5 s before it). A movement repeated on cue survives the averaging; twitching that isn't tied to the command mostly cancels.
4. **Decision.** The whole command schedule is slid circularly to every other position in the recording and the same score is computed. Breathing and startles are all still there in those shifted copies, just not lined up with the commands (a ventilator should behave the same way, but no ventilator footage has been tested). The best block's score with the real schedule is ranked against the best block's score for every shift (a max statistic, so looking at hundreds of blocks doesn't raise the false-alarm rate). Each block is scaled by its own motion variance over the whole recording, which is the same for every shift, so the test stays exact.

Two small trained models feed into this, both on the phone. A person detector (EfficientDet-Lite0 on COCO, through MediaPipe, `src/person.js`) finds the patient, and the max is taken only over blocks inside that box. And instead of a flat post-minus-pre window, each lag from -1.5 to 3 s is weighted by a kernel learned with logistic regression on the tuning subjects (`bench/learn.mjs`, `src/kernel.json`). Both are fixed before the test runs, so the permutation test stays exact whatever they do.

**Face mode.** For face commands (mouth, eyes, eyebrows), MediaPipe Face Landmarker (478 points, `src/face.js`) finds the face at Start. The face is cropped and measured at 160 px wide in 8 px blocks, and a robust affine fit of the whole head's motion (shift, turn, tilt, zoom) is removed from every frame pair (`rigid` in `src/motion.js`), so an awake person's head drift doesn't swamp a lip movement. Only blocks in the area the command names are tested, and the result names the nearest landmark spot ("lower lip", "left eyelid"). Without a face it falls back to the person box.

The result screen shows where the movement was, each command's trace at that spot, and the real score against the shifted ones.

A control run mutes the commands: the same procedure, where a "yes" can only be a false alarm.

**Bedside record.** After one or more runs, a one-page summary to print or save as PDF: the result in plain words, what the p value means, whether a control run was done, a suggested next step for the care team, and a table of every run. It never says someone is not aware, and no video is stored.

## Benchmark

There is no public video of patients responding to commands. What can be measured on real video:

- **False alarms:** AIR-400 [3] is 275 one-minute clips of sleeping infants from baby monitors: breathing, twitches, startles, blankets, parents' hands. Nobody in them responds to anything, so any "yes" on a random command schedule is a false alarm.
- **Sensitivity:** the same clips with a small patch of the picture (a gaussian, sigma 9 px at 320 px wide, placed on a textured spot like a lip or lid edge) warped by a set amount for about 1.5 s after a command, on a random 70% of the commands (patients don't answer every time).

The clips are one minute long, so the bench uses a shorter protocol than the app: 12 s rest, 5 commands 7.5 to 10.5 s apart. Settings (12 px blocks, 1 s lag) were chosen on subjects S01-S05; S06-S10 were not used to pick anything.

Compared against three ways the decision gets made without this test, each run on the same motion signal:

- **Rater rule:** SeeMe's blinded-rater criteria, automated: a trial counts if the best block's post-minus-pre motion beats the resting baseline's mean + 2 SD, and the session counts if at least 30% of trials do.
- **t-test at the best block:** a one-sample t-test per block, smallest p wins.
- **t-test, Bonferroni:** the same, divided by the number of blocks.

Held out, subjects S06-S10: 135 clips, 4 random schedules each (540 runs per column). Columns are how far the patch moved, in pixels at 320 px wide and as a share of the picture width. On a phone with the face filling the frame, 0.25% of the width is roughly half a millimetre.

| method | no movement (false alarms) | 0.1 px | 0.2 px | 0.3 px | 0.5 px | 0.8 px |
|---|---|---|---|---|---|---|
| **Stillhere** (p < 0.05) | **5.0%** | 14.8% | 38.3% | **52.0%** | **66.7%** | **76.1%** |
| Rater rule (k = 2, 30% of trials) | 11.9% | 12.0% | 12.0% | 13.7% | 27.8% | 55.0% |
| t-test, best block (p < 0.05) | 78.0% | 80.4% | 84.3% | 86.7% | 89.1% | 91.1% |
| t-test, Bonferroni | 6.3% | 7.2% | 9.3% | 11.1% | 14.3% | 16.1% |
| Rater rule, k tuned to 5% on S01-S05 (k = 3) | 6.3% | 6.3% | 6.5% | 6.7% | 17.0% | 36.3% |
| t-test, alpha tuned to 5% on S01-S05 | 3.9% | 4.3% | 6.5% | 7.4% | 10.7% | 12.2% |

- The false-alarm rate is what it says it is: 5.0% on real footage, without tuning, because it comes from the shifted schedules of the same recording.
- The obvious per-region test says "responded" 78% of the time when nobody did. Looking at a couple of hundred regions and keeping the best one does that.
- At the same false-alarm rate (rater rule with k tuned on the other subjects), Stillhere catches the 0.5 px movement 3.9 times as often (66.7% vs 17.0%) and the 0.3 px one 7.8 times as often (52.0% vs 6.7%).

Learned kernel, held out (270 runs per column, separate run): flat window 5.2% / 53.0% / 68.1% at 0 / 0.3 / 0.5 px, learned kernel 3.0% / 56.3% / 68.5%.

Bystander in shot (`bench/bystander.mjs`): each held-out clip with a 160 px strip from another subject beside it, moving 1 px after 70% of commands. Whole-frame test: 80.4% false alarms. Only blocks in the detector's box: 6.7%. The patient's own 0.5 px movement is still caught 68.5% of the time with the bystander moving (270 runs each).

Tuning-subject numbers are in `bench/results.md` and look the same (Stillhere 6.1% false alarms there).

Run it: `node bench/run.mjs S06,S07,S08,S09,S10 4` (needs the AIR-400 clips in `data/air400`, about 25 minutes).

What this doesn't show: these are infants under blankets on a fixed monitor, not adults in an ICU bed, and the "responses" are a synthetic warp, not a real lip or lid. The false-alarm numbers are on real footage; the sensitivity numbers are on real footage with a fake movement. Nothing here has been tested on a patient.

## Can you see it?

The second tab plays short clips with commands and asks whether anyone responded, then shows what the app said. It's a quick way to feel the difference between watching and counting.

On the live site the clips are a computer-drawn face (`bench/scene.py`), not a real person, with breathing, camera shake, sensor noise and random twitches. `node bench/samples.mjs` adds a small movement after some commands and runs the same test the app uses. Results as built:

| Clip | Added movement | p | App says |
|---|---|---|---|
| 1 | 0.5 px by the mouth (0.16% of width) | 0.172 | no (missed) |
| 2 | none | 0.787 | no |
| 3 | 0.35 px at the eyelid (0.11% of width) | 0.002 | yes (15 of 16 random schedules) |
| 4 | none | 0.834 | no |

After each answer the tab circles where the movement was added and where the app found it, and can replay it four times bigger at half speed.

With the AIR-400 dataset in `data/air400`, `node bench/clips.mjs` builds `demo/` from real held-out infant clips instead, and the tab uses those locally. AIR-400 is shared for non-commercial research only and shows real infants, so none of that footage is in the current files of this repo or on the live site. One early app screenshot with an AIR-400 frame (docs/result-replay.jpg) is still in an old commit, from before it was removed.

## Run

```
node serve.mjs
```

Open `http://localhost:8743` on the laptop. A phone needs HTTPS for the camera (any tunnel, or serve with a certificate). `?replay=clip8` runs the whole live pipeline on a demo clip instead of the camera, with that clip's command times (needs the rebuilt `demo/`).

```
npm test                    # false-alarm calibration on noise, motion field checks
node bench/run.mjs          # AIR-400 benchmark
node bench/clips.mjs        # rebuild demo/ for the "Can you see it?" tab
```

No dependencies. Everything runs on the phone; no video leaves it, and the saved report has numbers only.

## Limits

- Not a medical device, not tested on patients.
- A "no" doesn't mean the person can't hear: sedation, a tube over the mouth, fatigue or a moved camera hide responses.
- The phone has to stay still and the room quiet. Someone touching the bed on cue would be detected as a response; so would a phone speaker shaking a loose stand. The control run catches the second.
- Circular shifting assumes the patient's spontaneous movement doesn't change systematically over a few minutes; a patient who becomes more restless toward the end of a session breaks that.

## References

1. Bodien YG et al. Cognitive motor dissociation in disorders of consciousness. N Engl J Med 2024;391:598-608.
2. Cheng X et al. Computer vision detects covert voluntary facial movements in unresponsive brain injury patients. Commun Med 2025. https://doi.org/10.1038/s43856-025-01042-y
3. Song L et al. Overcoming small data limitations in video-based infant respiration estimation (AIR-400). WACV 2026. https://arxiv.org/abs/2512.06888, dataset https://coe.northeastern.edu/Research/AClab/AIR-400/

## Credits

- I used Claude Code to help write the code, mainly the user interface and parts of the backend. The core idea, the approach, and the design decisions were mine.

The git history was rewritten on 2026-12-26 to remove most AIR-400 frames and the demo videos made from them before the repo went public, so most commit times shown are from that day. Work started on 2026-12-16.
- Person detection: MediaPipe Tasks Vision and EfficientDet-Lite0 (Google, Apache 2.0), in `vendor/`.
