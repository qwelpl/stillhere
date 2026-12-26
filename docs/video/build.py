# Rebuild the demo video: narration with macOS `say`, one still per line of
# script.txt, captions burned in. Light on CPU (one ffmpeg thread, niced).
import os, re, subprocess

VOICE, RATE, PAD = 'Samantha', '175', 0.7
# FRAMES=frames-public OUT=stillhere-demo-public.mp4 builds the cut without
# dataset footage; lines with no frame in FRAMES are skipped.
FRAMES = os.environ.get('FRAMES', 'frames')
OUT = os.environ.get('OUT', 'stillhere-demo.mp4')
SEG = 'seg' if FRAMES == 'frames' else 'seg-' + FRAMES
os.makedirs('audio', exist_ok=True)
os.makedirs(SEG, exist_ok=True)

def dur(f):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]))

def stamp(t):
    h, m, s = int(t // 3600), int(t % 3600 // 60), t % 60
    return f'{h:02}:{m:02}:{s:06.3f}'.replace('.', ',')

def chunks(text, n=11):
    words = text.split()
    out, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) >= n or (len(cur) >= 6 and re.search(r'[.,?]$', w)):
            out.append(' '.join(cur)); cur = []
    if cur: out.append(' '.join(cur))
    return out

names = []
for line in open('script.txt'):
    if '|' not in line: continue
    n, text = line.strip().split('|', 1)
    clip = f'{FRAMES}/{n}.mp4'
    if not os.path.exists(f'{FRAMES}/{n}.png') and not os.path.exists(clip): continue
    a = f'audio/{n}.aiff'
    if not os.path.exists(a):
        subprocess.run(['say', '-v', VOICE, '-r', RATE, '-o', a, text], check=True)
    d = dur(a)
    parts = chunks(text)
    total = sum(len(p) for p in parts)
    t, srt = 0.0, []
    for i, p in enumerate(parts):
        e = t + d * len(p) / total
        srt.append(f'{i + 1}\n{stamp(t)} --> {stamp(e)}\n{p}\n')
        t = e
    open(f'{SEG}/{n}.srt', 'w').write('\n'.join(srt))
    style = "FontName=Helvetica,FontSize=20,PrimaryColour=&H00E7E4DC,OutlineColour=&H00101316,BorderStyle=3,Outline=6,Shadow=0,MarginV=24"
    src = ['-stream_loop', '-1', '-i', clip] if os.path.exists(clip) else ['-loop', '1', '-framerate', '30', '-i', f'{FRAMES}/{n}.png']
    subprocess.run(['nice', '-n', '15', 'ffmpeg', '-v', 'error', '-y', '-threads', '1', *src, '-i', a, '-filter_complex',
        f"[1:a]apad=pad_dur={PAD},aresample=48000[a];[0:v]fps=30,scale=1280:720,subtitles={SEG}/{n}.srt:force_style='{style}',format=yuv420p[v]",
        '-map', '[v]', '-map', '[a]', '-t', f'{d + PAD:.3f}', '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '1', f'{SEG}/{n}.mp4'], check=True)
    names.append(n)

open(f'{SEG}/list.txt', 'w').write(''.join(f"file '{n}.mp4'\n" for n in names))
subprocess.run(['nice', 'ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{SEG}/list.txt', '-c', 'copy', OUT], check=True)
print(f"{dur(OUT):.1f} s")
