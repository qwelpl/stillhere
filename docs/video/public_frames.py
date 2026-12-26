# Copies of the app screenshots with the AIR-400 infant footage removed, for a
# video that can be posted publicly. Heat map blocks are kept: over grey
# footage, green minus red depends only on the block's opacity.
from PIL import Image, ImageDraw, ImageFont
import numpy as np, shutil, os

src, out = 'frames', 'frames-public'
font = lambda s: ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', s)

def person(d, x0, y0, x1, y1, w=3):
    # a plain outline of someone lying in bed, head on the right
    W, H = x1 - x0, y1 - y0
    c = (92, 99, 108)
    d.rounded_rectangle([x0 + W * .08, y0 + H * .2, x1 - W * .08, y1 - H * .2], radius=H * .08, outline=(52, 57, 63), width=w)
    d.ellipse([x0 + W * .66, y0 + H * .34, x0 + W * .78, y0 + H * .62], outline=c, width=w)
    d.rounded_rectangle([x0 + W * .18, y0 + H * .36, x0 + W * .65, y0 + H * .6], radius=H * .1, outline=c, width=w)

def placeholder(img, box, note=True):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=(0, 0, 0))
    person(d, x0 + 40, y0 + 30, x1 - 40, y1 - 70)
    if note:
        t = 'Recording hidden here. The test footage is from a research dataset of infant videos that is not shared publicly.'
        d.text(((x0 + x1) / 2, y1 - 40), t, font=font(14), fill=(150, 156, 164), anchor='mm')

def thumb(img, box, dash):
    a = np.asarray(img).astype(float)
    x0, y0, x1, y1 = box
    p = a[y0:y1, x0:x1]
    alpha = np.clip((p[..., 1] - p[..., 0]) / 140, 0, 1)[..., None]
    bg, teal = np.array([30, 34, 39]), np.array([70, 200, 160])
    a[y0:y1, x0:x1] = bg * (1 - alpha) + teal * alpha
    img = Image.fromarray(a.astype('uint8'))
    d = ImageDraw.Draw(img)
    dx0, dy0, dx1, dy1 = dash
    for x in range(dx0, dx1, 8):
        d.line([x, dy0, min(x + 4, dx1), dy0], fill=(225, 225, 225)); d.line([x, dy1, min(x + 4, dx1), dy1], fill=(225, 225, 225))
    for y in range(dy0, dy1, 8):
        d.line([dx0, y, dx0, min(y + 4, dy1)], fill=(225, 225, 225)); d.line([dx1, y, dx1, min(y + 4, dy1)], fill=(225, 225, 225))
    d.text((x0 + 6, y1 - 6), 'footage hidden', font=font(11), fill=(130, 136, 144), anchor='ld')
    return img

for f in os.listdir(src):
    shutil.copy(f'{src}/{f}', f'{out}/{f}')

for n, box in [('04', (272, 67, 1008, 619)), ('05', (272, 55, 1008, 513))]:
    img = Image.open(f'{src}/{n}.png').convert('RGB')
    placeholder(img, box)
    img.save(f'{out}/{n}.png')

for n, dash in [('06', (287, 227, 620, 340)), ('07', (309, 227, 620, 340))]:
    img = Image.open(f'{src}/{n}.png').convert('RGB')
    thumb(img, (284, 226, 622, 341), dash).save(f'{out}/{n}.png')

os.remove(f'{out}/11.png')
