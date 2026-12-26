# A computer-drawn bedside scene (no real person) for the public "Can you see
# it?" examples: a face on a pillow under a blanket, filmed like a night camera,
# with breathing, camera shake, sensor noise and a few twitches that are not
# tied to any command. bench/samples.mjs adds the "response" afterwards.
# python3 bench/scene.py <seed> <out.mp4>
import sys, subprocess
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

seed, out = int(sys.argv[1]), sys.argv[2]
W, H, FPS, SECS = 640, 360, 15, 60
rs = np.random.default_rng(seed)

def noise(scale, amp):
    n = gaussian_filter(rs.standard_normal((H, W)), scale)
    return n / n.std() * amp

yy, xx = np.mgrid[0:H, 0:W].astype(float)
img = 70 + noise(30, 6) + noise(2, 3)                       # sheet
pillow = ((xx - 470) / 170) ** 2 + ((yy - 150) / 105) ** 2 < 1
img[pillow] = (150 + noise(8, 8) + noise(1.5, 4))[pillow]
# blanket over the body, with folds
blanket = (xx < 430) & (yy > 60) & (yy < 330)
folds = 18 * np.sin(xx / 23 + 2 * np.sin(yy / 41)) + 10 * np.sin(yy / 13 + xx / 57)
img[blanket] = (120 + folds + noise(3, 6))[blanket]
# head, lying on its side, face to the camera
head = ((xx - 470) / 62) ** 2 + ((yy - 165) / 80) ** 2 < 1
img[head] = (175 + noise(6, 5) + noise(1, 2.5) - 0.15 * np.abs(xx - 470))[head]
hair = head & (yy < 120 + 0.25 * (xx - 470)) | (((xx - 470) / 70) ** 2 + ((yy - 120) / 50) ** 2 < 1) & (yy < 115)
img[hair] = (55 + noise(1, 12) + 10 * np.sin(xx / 3 + yy / 7))[hair]
def stroke(x0, y0, x1, y1, bend, val, w=1.6):
    for t in np.linspace(0, 1, 120):
        x = x0 + (x1 - x0) * t; y = y0 + (y1 - y0) * t + bend * 4 * t * (1 - t)
        d = (xx - x) ** 2 + (yy - y) ** 2 < w * w
        img[d] = val
for ex in (445, 497):
    stroke(ex - 13, 150, ex + 13, 150, 5, 70)                 # closed eyelids
    stroke(ex - 15, 134, ex + 14, 131, -4, 85, 2.2)          # brows
stroke(470, 155, 464, 185, 2, 120, 1.4)                      # nose
stroke(455, 207, 487, 207, 3, 95, 1.8)                       # mouth
img[(yy - 200) ** 2 / 9 + (xx - 471) ** 2 / 300 < 1] -= 12   # lip shadow
img = gaussian_filter(img, 0.8)
body = blanket.astype(float)

twitches = [(rs.uniform(3, SECS - 3), rs.uniform(60, 400), rs.uniform(90, 300)) for _ in range(4)]
ff = subprocess.Popen(['nice', 'ffmpeg', '-v', 'error', '-y', '-threads', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{H}',
    '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', out], stdin=subprocess.PIPE)
cam = np.zeros(2)
for i in range(SECS * FPS):
    t = i / FPS
    cam += rs.normal(0, 0.03, 2); cam *= 0.97                # slow camera drift
    breath = 0.9 * np.sin(2 * np.pi * t / 4.2) * body        # chest under the blanket
    dy = cam[1] + breath; dx = cam[0] + 0 * xx
    for (t0, tx, ty) in twitches:                            # a hand twitch, any time
        a = np.exp(-((t - t0) / 0.25) ** 2) * 2.0
        if a > 0.01:
            dx = dx + a * np.exp(-((xx - tx) ** 2 + (yy - ty) ** 2) / 800)
    f = map_coordinates(img, [yy - dy, xx - dx], order=1, mode='nearest')
    f = f * (1 + 0.01 * np.sin(t / 7)) + rs.normal(0, 2.2, f.shape)
    ff.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
ff.stdin.close(); ff.wait()
