// the test has to keep its promise: about 5% "yes" when nothing responds
import assert from 'node:assert'
import { commandTest, tTail } from '../src/stats.js'
import { rng, schedule } from '../src/protocol.js'

assert(Math.abs(tTail(2.776, 4) - 0.025) < 1e-3)
assert(Math.abs(tTail(0, 7) - 0.5) < 1e-9)

function fake(seed, effect = 0) {
  const gx = 8, gy = 5, nb = gx * gy, n = 700
  const R = rng(seed)
  const g = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(2 * Math.PI * R())
  const cmds = schedule(R, { rest: 10, n: 6, isi: [6, 9], speech: 1 }).map(c => c.end)
  const vx = [], vy = []
  for (let i = 0; i < n; i++) { vx.push(Float32Array.from({ length: nb }, g)); vy.push(Float32Array.from({ length: nb }, g)) }
  // a response around block (1, 2): pushes right for a second, 0.5 s after
  // each command, over a 3x3 patch like a real movement would
  const patch = [8, 9, 10, 16, 17, 18, 24, 25, 26]
  if (effect) for (const c of cmds) for (let j = 5; j < 15; j++) for (const b of patch) vx[Math.round(c * 10) + j][b] += effect
  const ts = Array.from({ length: n }, (_, i) => i / 10)
  return commandTest({ ts, vx, vy, gx, gy }, cmds)
}

let fa = 0
const N = 200
for (let s = 0; s < N; s++) if (fake(s + 1).p < 0.05) fa++
console.log('false alarms', fa / N)
assert(fa / N > 0.01 && fa / N < 0.1)

let hit = 0
for (let s = 0; s < 40; s++) { const r = fake(1000 + s, 0.6); if (r.p < 0.05 && [8, 9, 10, 16, 17, 18, 24, 25, 26].includes(r.best)) hit++ }
console.log('hits', hit / 40)
assert(hit / 40 > 0.8)
console.log('stats ok')
