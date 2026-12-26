// builds samples/ for the public "Can you see it?" page: computer-drawn scenes
// (bench/scene.py, no real person), some with a small movement added after
// some commands, and what the app concludes on each. Unlike demo/ these can be
// posted, so the live site uses them.
import fs from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

// [scene seed, movement in px at 320 wide, where (mouth corner, eyelid)]
const PICK = [[1, 0.5, [235, 103]], [2, 0], [3, 0.35, [222, 75]], [4, 0]]
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const kernel = JSON.parse(fs.readFileSync('src/kernel.json')).kernel

function encode(frames, file) {
  return new Promise((res, rej) => {
    const ff = spawn('nice', ['ffmpeg', '-v', 'error', '-y', '-threads', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W0}x${H0}`, '-r', String(FPS), '-i', '-',
      '-vf', 'scale=640:360:flags=bicubic', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file])
    ff.on('close', c => c ? rej(new Error('ffmpeg ' + c)) : res())
    for (const f of frames) ff.stdin.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength))
    ff.stdin.end()
  })
}

fs.mkdirSync('samples', { recursive: true })
const tmp = fs.mkdtempSync('/tmp/stillhere-scene-')
const out = []
for (const [i, [seed, amp, at]] of PICK.entries()) {
  const base = `${tmp}/scene${seed}.mp4`
  execFileSync('python3', ['bench/scene.py', String(seed), base], { env: { ...process.env, OMP_NUM_THREADS: '1' } })
  const raw = await decode(base)
  const cmds = schedule(rng(hash('scene' + seed)), PROTO)
  const vid = amp ? inject(raw, cmds, amp, rng(hash('scene' + seed + ':inj')), W0, H0, at) : raw
  const mf = motionOf(vid.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
  const res = commandTest(mf, cmds.map(c => c.end), { kernel })
  const file = `sample${i + 1}.mp4`
  await encode(vid, `samples/${file}`)
  const bx = (res.best % mf.gx + 0.5) * mf.bs / W0, by = (Math.floor(res.best / mf.gx) + 0.5) * mf.bs / H0
  out.push({
    file, amp, cmds: cmds.map(c => [+c.start.toFixed(2), +c.end.toFixed(2)]), p: +res.p.toFixed(4),
    at: amp ? [at[0] / W0, at[1] / H0] : null, onsets: amp ? vid.onsets.map(t => +t.toFixed(2)) : [],
    best: [+bx.toFixed(3), +by.toFixed(3)],
  })
  console.log(file, seed, amp, res.p.toFixed(3), 'best', bx.toFixed(2), by.toFixed(2))
}
fs.rmSync(tmp, { recursive: true })
fs.writeFileSync('samples/clips.json', JSON.stringify({ kind: 'drawn', clips: out }, null, 1))
