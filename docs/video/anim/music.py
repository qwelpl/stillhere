# Background score for the animated video, synthesised here so there is no
# licence question. One through-composed piece: a slow chord walk that never
# repeats a cycle, pads that crossfade from chord to chord, a melody that
# wanders over the scale and arpeggios that build in the middle and thin out
# at the end. python3 music.py out.wav [seconds] [hit,times]
import sys, wave
import numpy as np

SR = 44100
LEN = float(sys.argv[2]) if len(sys.argv) > 2 else 145
rs = np.random.default_rng(7)

# 21 chords, about 7 s each, as MIDI notes (root first)
WALK = [
    [50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64], [43, 55, 58, 62],
    [46, 53, 57, 62], [45, 53, 57, 62], [45, 52, 57, 61], [50, 57, 62, 65], [41, 53, 57, 60],
    [48, 55, 60, 64], [46, 53, 57, 62], [43, 53, 58, 62], [45, 55, 57, 62], [45, 52, 57, 61],
    [50, 57, 62, 64], [46, 55, 58, 62], [43, 55, 58, 62], [48, 55, 60, 67], [41, 57, 60, 65],
    [50, 57, 64, 65],
]
STEP = LEN / len(WALK)
SCALE = [62, 64, 65, 67, 69, 70, 72, 74, 76, 77]   # D minor, upper octave
HITS = [float(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 else [13.4, 41.3, 88.2, 102.2, 119.6, 135.3]

hz = lambda m: 440 * 2 ** ((m - 69) / 12)
n = int(LEN * SR)
t = np.arange(n) / SR
out = np.zeros(n)

def energy(s):
    # how busy the music is over the piece: quiet open, builds to the results, settles
    pts = [(0, 0.3), (18, 0.45), (40, 0.35), (75, 0.55), (110, 0.75), (150, 1.0), (165, 0.6), (LEN, 0.25)]
    return np.interp(s, [p[0] for p in pts], [p[1] for p in pts])

def add(start, dur, f, amp, attack=0.02, release=0.5, kind='sine'):
    a, b = int(start * SR), min(n, int((start + dur + release) * SR))
    if a >= n or amp <= 0: return
    tt = np.arange(b - a) / SR
    if kind == 'pad':
        w = sum(np.sin(2 * np.pi * f * (1 + d) * tt + p) for d, p in ((-0.004, 0.3), (0, 0), (0.004, 1.1))) / 3
    elif kind == 'bell':
        w = np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(2 * np.pi * f * 3.01 * tt) * np.exp(-tt * 3)
    else:
        w = np.sin(2 * np.pi * f * tt) * (0.75 + 0.25 * np.sin(2 * np.pi * f * 2 * tt))
    e = np.minimum(1, tt / attack) * np.where(tt < dur, 1, np.exp(-(tt - dur) / max(1e-3, release / 4)))
    out[a:b] += amp * w * e

for i, ch in enumerate(WALK):
    s0 = i * STEP
    # pads overlap the next chord by a couple of seconds so there is never a gap
    for m in ch[1:]:
        add(s0, STEP + 0.5, hz(m), 0.045, attack=2.2, release=3.0, kind='pad')
    add(s0, STEP, hz(ch[0] - 12), 0.055 + 0.03 * energy(s0), attack=0.8, release=2.0)
    # arpeggio: a fresh random order of the chord's notes each chord, denser with energy
    e = energy(s0 + STEP / 2)
    if e > 0.35:
        sub = 0.25 if e > 0.75 else 0.5
        k = 0
        while k * sub * STEP / 7 < STEP:
            at = s0 + k * sub * STEP / 7
            m = ch[1:][rs.integers(0, 3)] + 12
            add(at, 0.12, hz(m), 0.012 + 0.014 * e, attack=0.005, release=0.45, kind='bell')
            k += 1

# a slow melody: a random walk over the scale, one or two notes per chord
pos = 4
s = 8.0
while s < LEN - 8:
    pos = int(np.clip(pos + rs.choice([-2, -1, -1, 0, 1, 1, 2]), 0, len(SCALE) - 1))
    d = rs.choice([2.6, 3.5, 4.4])
    add(s, d * 0.8, hz(SCALE[pos]), 0.02 + 0.012 * energy(s), attack=0.4, release=1.6)
    s += d

for h in HITS:
    add(h, 0.05, hz(38), 0.2, attack=0.004, release=1.8)
    add(h, 0.05, hz(74), 0.035, attack=0.004, release=1.4, kind='bell')

out *= np.minimum(1, t / 3) * np.minimum(1, (LEN - t) / 5)
out = np.tanh(out * 1.6)
out *= 0.5 / np.abs(out).max()
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype(np.int16).tobytes())
