# Training the small motion network

`src/tiny.js` runs a 2,006-weight network on the face motion field before the permutation test. It never sees the command times and never decides yes or no.

It was trained on real facial movement, scaled down. Not on patients, and not on recordings of micro-movements. RAVDESS clips of actors speaking were turned into dense motion fields, shrunk to a fraction of a pixel and replayed on a still frame of the same actor after each command. Head sway, blinks, fidgets, lighting and camera noise around them are simulated.

Actors 1-14 train, 15-18 tune, 19-24 are only for the final check.

```
for a in $(seq -w 1 24); do ./download.sh $a; python prep.py $a; done
AMPS=.25,.4,.6,1 python synth.py 01 144 data/sess/train       # and so on per actor
AMPS=0,.25,.4,.6,1,1.5 python synth.py 15 48 data/sess/val
python train.py --name net --mins 60
python export.py data/net.pt
python evaluate.py data/net.pt 16 3 data/kernel-only.pt       # train.py --net 0 makes the second file
```

Needs Python with torch, numpy, opencv and mediapipe, plus node.

## Data and licence

- RAVDESS: Livingstone SR, Russo FA (2018), PLoS ONE 13(5) e0196391, https://zenodo.org/records/1188976, CC BY-NC-SA 4.0. No video or frame from it is in this repo.
- Face landmarks for cropping come from MediaPipe Face Landmarker.
- Because of the data's terms, the weights in `src/tiny.json` are CC BY-NC-SA 4.0, for non-commercial use only.
- Claude, an AI assistant from Anthropic, wrote most of this training code.
