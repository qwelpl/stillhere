// a known local warp shows up where it was made and nowhere else, and a
// whole-picture shift (moved phone) doesn't show up at all
import assert from 'node:assert'
import { MotionField } from '../src/motion.js'
import { rng } from '../src/protocol.js'

const w = 160, h = 96
const R = rng(5)
// smooth random texture
const base = new Float32Array(w * h)
for (let k = 0; k < 300; k++) {
  const x = R() * w, y = R() * h, s = 2 + R() * 5, a = (R() - 0.5) * 120
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) base[j * w + i] += a * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (2 * s * s))
}
// rot: small turn of the whole picture about its centre (a head turning)
function sample(dx, dy, lx = 0, ly = 0, rot = 0) {
  const o = new Float32Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = Math.exp(-((i - 80) ** 2 + (j - 48) ** 2) / (2 * 8 * 8))
    const rx = -rot * (j - h / 2), ry = rot * (i - w / 2)
    let x = i - dx - lx * k - rx, y = j - dy - ly * k - ry
    x = Math.min(w - 2, Math.max(0, x)); y = Math.min(h - 2, Math.max(0, y))
    const x0 = x | 0, y0 = y | 0, ax = x - x0, ay = y - y0, q = y0 * w + x0
    o[j * w + i] = 128 + (base[q] * (1 - ax) + base[q + 1] * ax) * (1 - ay) + (base[q + w] * (1 - ax) + base[q + w + 1] * ax) * ay
  }
  return o
}

const mf = new MotionField(w, h, { block: 8, lag: 1 })
mf.push(sample(0, 0), 0)
// one second later: whole picture moved 2.3 px, and a patch moved 0.6 px more
mf.push(sample(2.3, -1.1, 0.6, 0), 1)
const m = mf.mag[0]
const centre = (48 / 8 | 0) * mf.gx + (80 / 8 | 0)
const others = [...m].filter((_, b) => b !== centre).sort((a, b) => a - b)
console.log('centre', m[centre].toFixed(3), 'median elsewhere', others[others.length >> 1].toFixed(3), 'camera', mf.cam[0].toFixed(2))
assert(m[centre] > 0.35 && m[centre] < 0.8)
assert(others[others.length >> 1] < 0.05)
assert(Math.abs(mf.cam[0] - Math.hypot(2.3, 1.1)) < 0.2)

// a head turn is not a shift, so without the rigid fit it shows up all over;
// with it, only the patch that moved on its own is left
const turn = (rigid) => {
  const f = new MotionField(w, h, { block: 8, lag: 1, rigid })
  f.push(sample(0, 0), 0)
  f.push(sample(0, 0, 0.6, 0, 0.02), 1)
  const mm = f.mag[0]
  const rest = [...mm].filter((_, b) => b !== centre).sort((a, b) => a - b)
  return [mm[centre], rest[Math.floor(rest.length * 0.9)]]
}
const [c0, r0] = turn(false), [c1, r1] = turn(true)
console.log('turn, no rigid fit: centre', c0.toFixed(3), '90th pct elsewhere', r0.toFixed(3), '| rigid fit: centre', c1.toFixed(3), 'elsewhere', r1.toFixed(3))
assert(r0 > 0.3)
assert(r1 < r0 / 5)
assert(c1 > 0.35)
console.log('motion ok')
