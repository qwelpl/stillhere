# Background score for the animated video, synthesised here so there is no
# licence question. python3 music.py out.wav [seconds]
import sys, wave
import numpy as np

SR = 44100
LEN = float(sys.argv[2]) if len(sys.argv) > 2 else 140
BPM = 76
BEAT = 60 / BPM
# soft hits where something lands on screen
HITS = [13.4, 41.3, 88.2, 102.2, 114.6, 130.3]
# D minor, Bb, F, C; four beats each
CHORDS = [[50, 53, 57, 62], [46, 50, 53, 58], [53, 57, 60, 65], [48, 52, 55, 60]]

hz = lambda m: 440 * 2 ** ((m - 69) / 12)
n = int(LEN * SR)
t = np.arange(n) / SR
out = np.zeros(n)

def add(start, dur, f, amp, attack=0.02, release=0.5, kind='sine'):
    a, b = int(start * SR), min(n, int((start + dur + release) * SR))
    if a >= n: return
    tt = np.arange(b - a) / SR
    if kind == 'pad':
        w = sum(np.sin(2 * np.pi * f * (1 + d) * tt) for d in (-0.003, 0, 0.003)) / 3
    else:
        w = np.sin(2 * np.pi * f * tt) * (0.7 + 0.3 * np.sin(2 * np.pi * f * 2 * tt))
    e = np.minimum(1, tt / attack) * np.where(tt < dur, 1, np.exp(-(tt - dur) / (release / 4)))
    out[a:b] += amp * w * e

bar = 4 * BEAT
for i in range(int(LEN / bar) + 1):
    ch = CHORDS[i % 4]
    for m in ch[:3]:
        add(i * bar, bar, hz(m), 0.05, attack=1.2, release=1.5, kind='pad')
    add(i * bar, bar, hz(ch[0] - 12), 0.06, attack=0.3, release=1.0)
    # a quiet arpeggio from the chord on eighths, left out at the start and the end
    if 6 < i * bar < LEN - 12:
        for k in range(8):
            add(i * bar + k * BEAT / 2, BEAT / 2, hz(ch[[0, 2, 1, 3, 2, 1, 3, 2][k]] + 12), 0.018, attack=0.005, release=0.35)
for h in HITS:
    add(h, 0.05, hz(38), 0.22, attack=0.004, release=1.6)
    add(h, 0.05, hz(74), 0.04, attack=0.004, release=1.2)

# fade in and out, then normalise
out *= np.minimum(1, t / 3) * np.minimum(1, (LEN - t) / 4)
out = np.tanh(out * 1.5)
out *= 0.5 / np.abs(out).max()
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype(np.int16).tobytes())
