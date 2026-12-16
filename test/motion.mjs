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
function sample(dx, dy, lx = 0, ly = 0) {
  const o = new Float32Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = Math.exp(-((i - 80) ** 2 + (j - 48) ** 2) / (2 * 8 * 8))
    let x = i - dx - lx * k, y = j - dy - ly * k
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
console.log('motion ok')
