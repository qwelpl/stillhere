// builds demo/ for the "Can you see it?" page: held-out clips, some with a
// small movement after some commands, plus what the app concludes on each
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

const PICK = [
  ['S06_3', 0], ['S07_12', 1.0], ['S08_5', 0.6], ['S09_2', 0],
  ['S10_8', 1.5], ['S06_20', 0.4], ['S07_02', 0], ['S09_15', 2.5],
]
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }

function encode(frames, file) {
  return new Promise((res, rej) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W0}x${H0}`, '-r', String(FPS), '-i', '-',
      '-vf', 'scale=640:360:flags=bicubic', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file])
    ff.on('close', c => c ? rej(new Error('ffmpeg ' + c)) : res())
    for (const f of frames) ff.stdin.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength))
    ff.stdin.end()
  })
}

fs.mkdirSync('demo', { recursive: true })
const out = []
for (const [i, [id, amp]] of PICK.entries()) {
  const src = path.resolve('data/air400', id + '.mp4')
  if (!fs.existsSync(src)) { console.error('missing', id); continue }
  const raw = await decode(src)
  const cmds = schedule(rng(hash(id + ':demo')), PROTO)
  const vid = amp ? inject(raw, cmds, amp, rng(hash(id + ':demo:inj'))) : raw
  const mf = motionOf(vid.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
  const res = commandTest(mf, cmds.map(c => c.end))
  const file = `clip${i + 1}.mp4`
  await encode(vid, path.join('demo', file))
  out.push({ file, amp, cmds: cmds.map(c => [+c.start.toFixed(2), +c.end.toFixed(2)]), p: +res.p.toFixed(4) })
  console.log(file, id, amp, res.p.toFixed(3))
}
fs.writeFileSync('demo/clips.json', JSON.stringify(out, null, 1))
