// Reruns the third "Can you see it?" sample (drawn scene, 0.35 px added by the
// eye) and saves what the animated video plots: the motion at the spot the
// test picked, each command's trace and the shifted-schedule scores.
// node docs/video/anim/data.mjs
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { motionOf } from '../../../src/motion.js'
import { commandTest } from '../../../src/stats.js'
import { rng, hash, schedule } from '../../../src/protocol.js'
import { decode, inject, W0, H0, FPS } from '../../../bench/video.mjs'

const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const kernel = JSON.parse(fs.readFileSync('src/kernel.json')).kernel
const seed = 3, base = '/tmp/stillhere-anim-scene3.mp4'
execFileSync('python3', ['bench/scene.py', String(seed), base])
const raw = await decode(base)
const cmds = schedule(rng(hash('scene' + seed)), PROTO)
const vid = inject(raw, cmds, 0.35, rng(hash('scene' + seed + ':inj')), W0, H0, [222, 75])
const mf = motionOf(vid.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
const res = commandTest(mf, cmds.map(c => c.end), { kernel })
const r = x => +x.toFixed(3)
const out = {
  p: res.p, shifts: res.shifts, zmax: r(res.zmax), crit: r(res.crit),
  nullMax: res.nullMax.map(r),
  cmds: cmds.map(c => [r(c.start), r(c.end)]), onsets: vid.onsets.map(r),
  ts: mf.ts.map(r), mag: mf.mag.map(m => r(m[res.best])),
  traces: res.traces.map(t => t.map(r)), span: res.span, fps: res.fps,
}
fs.writeFileSync('docs/video/anim/data.js', 'export default ' + JSON.stringify(out))
fs.rmSync(base)
console.log('p', res.p.toFixed(4), 'shifts', res.shifts, 'frames', mf.ts.length)
