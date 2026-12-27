// same p value from the browser code as from the training code
// usage: node check.mjs <dump.json from dump.py> <weights.json>
import fs from 'node:fs'
import { commandTest } from '../src/stats.js'
import { tinyFields } from '../src/tiny.js'
const W = JSON.parse(fs.readFileSync(process.argv[3]))
for (const d of JSON.parse(fs.readFileSync(process.argv[2]))) {
  const v = new Float32Array(new Uint8Array(Buffer.from(d.v, 'base64')).buffer), nb = d.gx * d.gy
  const mf = { gx: d.gx, gy: d.gy, ts: Array.from({ length: d.n }, (_, i) => d.t0 + i / 10), vx: [], vy: [] }
  for (let f = 0; f < d.n; f++) { mf.vx.push(v.slice(f * 2 * nb, (f * 2 + 1) * nb)); mf.vy.push(v.slice((f * 2 + 1) * nb, (f * 2 + 2) * nb)) }
  const t = performance.now(), fields = tinyFields(mf, d.mask, W)
  const p = commandTest(mf, d.ends, { mask: d.mask, kernel: W.kernel, fields }).p
  console.log(d.amp, 'training code', d.p.toFixed(4), 'browser code', p.toFixed(4), 'app now', commandTest(mf, d.ends, { mask: d.mask, kernel: JSON.parse(fs.readFileSync(new URL('../src/kernel.json', import.meta.url))).kernel }).p.toFixed(4), Math.round(performance.now() - t) + ' ms')
}
