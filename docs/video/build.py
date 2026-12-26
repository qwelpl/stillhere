# Rebuild the demo video: one still (or short clip) per line of the script,
# narration, captions burned in. Light on CPU (one ffmpeg thread, niced).
#
#   python3 build.py                                   original cut, macOS voice
#   FRAMES=frames-public OUT=stillhere-demo-public.mp4 python3 build.py
#   FRAMES=frames-public SCRIPT=script-natural.txt VOICE=kokoro KOKORO=<model dir> \
#     OUT=stillhere-demo-voice.mp4 python3 build.py
#
# Lines with no frame in FRAMES are skipped. The kokoro voice (Kokoro-82M,
# Apache 2.0, through sherpa-onnx) reads one sentence at a time with a short
# pause between, and the captions follow the sentence timings.
import os, re, subprocess, hashlib

FRAMES = os.environ.get('FRAMES', 'frames')
OUT = os.environ.get('OUT', 'stillhere-demo.mp4')
SCRIPT = os.environ.get('SCRIPT', 'script.txt')
VOICE = os.environ.get('VOICE', 'Samantha')
KOKORO = VOICE == 'kokoro'
PAD = 0.7
SEG = ('seg' if FRAMES == 'frames' else 'seg-' + FRAMES) + ('-kokoro' if KOKORO else '')
AUDIO = 'audio-kokoro' if KOKORO else 'audio'
os.makedirs(AUDIO, exist_ok=True)
os.makedirs(SEG, exist_ok=True)

# how the voice should say things that are written differently on screen
SPOKEN = [('Stillhere', 'Still Here'), ('2025', 'twenty twenty-five'), ('0.002', 'zero point zero zero two'), ('EEG', 'E E G'), ('MRI', 'M R I')]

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

def timed(spans):
    # spans: (start, end, text) per sentence; split long ones by characters
    cues = []
    for a, b, text in spans:
        parts = chunks(text)
        total = sum(len(p) for p in parts)
        t = a
        for p in parts:
            e = t + (b - a) * len(p) / total
            cues.append((t, e, p))
            t = e
    return '\n'.join(f'{i + 1}\n{stamp(a)} --> {stamp(b)}\n{p}\n' for i, (a, b, p) in enumerate(cues))

tts = None
def kokoro(text, wav):
    global tts
    import numpy as np, sherpa_onnx, soundfile as sf
    if tts is None:
        d = os.environ['KOKORO'].rstrip('/') + '/'
        tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
            kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(model=d + 'model.int8.onnx', voices=d + 'voices.bin', tokens=d + 'tokens.txt',
                data_dir=d + 'espeak-ng-data', dict_dir=d + 'dict', lexicon=os.environ.get('LEXICON', '') + d + 'lexicon-us-en.txt'), num_threads=2)))
    sents = re.split(r'(?<=[.?!])\s+', text.strip())
    out, spans, t, rate = [], [], 0.0, 24000
    for s in sents:
        say = s
        for a, b in SPOKEN: say = say.replace(a, b)
        g = tts.generate(say, sid=int(os.environ.get('SID', '0')), speed=float(os.environ.get('SPEED', '0.95')))
        rate = g.sample_rate
        x = np.asarray(g.samples)
        spans.append((t, t + len(x) / rate, s))
        gap = np.zeros(int(0.32 * rate))
        out += [x, gap]
        t += (len(x) + len(gap)) / rate
    sf.write(wav, np.concatenate(out), rate)
    return spans

names = []
for line in open(SCRIPT):
    if '|' not in line: continue
    n, text = line.strip().split('|', 1)
    clip = f'{FRAMES}/{n}.mp4'
    if not os.path.exists(f'{FRAMES}/{n}.png') and not os.path.exists(clip): continue
    if KOKORO:
        key = hashlib.sha1((text + os.environ.get('SID', '0') + os.environ.get('SPEED', '0.95')).encode()).hexdigest()[:8]
        a = f'{AUDIO}/{n}-{key}.wav'
        spans = kokoro(text, a)
    else:
        a = f'{AUDIO}/{n}.aiff'
        if not os.path.exists(a):
            subprocess.run(['say', '-v', VOICE, '-r', '175', '-o', a, text], check=True)
        spans = [(0.0, dur(a), text)]
    d = dur(a)
    open(f'{SEG}/{n}.srt', 'w').write(timed(spans))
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
