// stdin: JSON header line + raw uint8 frames, repeated. stdout: JSON line + float32 vx,vy
import { MotionField } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { areaBox } from '../src/face.js'
import { boxMask } from '../src/person.js'
import fs from 'node:fs'
const kernel = JSON.parse(fs.readFileSync(new URL('../src/kernel.json', import.meta.url))).kernel
let buf = Buffer.alloc(0)
const it = process.stdin[Symbol.asyncIterator]()
async function need(n) { const a = [buf]; let l = buf.length; while (l < n) { const r = await it.next(); if (r.done) return false; a.push(r.value); l += r.value.length } buf = Buffer.concat(a); return true }
async function line() { for (;;) { const i = buf.indexOf(10); if (i >= 0) { const s = buf.subarray(0, i).toString(); buf = buf.subarray(i + 1); return s } if (!await need(buf.length + 1)) return null } }
for (;;) {
  const s = await line(); if (s == null) break
  const h = JSON.parse(s), sz = h.W * h.H
  await need(sz * h.T)
  const mf = new MotionField(h.W, h.H, { block: 8, lag: 1, rigid: true })
  for (let i = 0; i < h.T; i++) mf.push(Float32Array.from(buf.subarray(i * sz, (i + 1) * sz)), i / h.fps)
  buf = Buffer.from(buf.subarray(sz * h.T))
  const box = areaBox(h.pts, h.cmd), mask = boxMask(box, mf.gx, mf.gy)
  const p = commandTest(mf, h.ends, { mask, kernel })?.p ?? 1
  const n = mf.ts.length, nb = mf.nb, o = new Float32Array(n * nb * 2)
  for (let f = 0; f < n; f++) { o.set(mf.vx[f], f * nb * 2); o.set(mf.vy[f], f * nb * 2 + nb) }
  process.stdout.write(JSON.stringify({ n, gx: mf.gx, gy: mf.gy, t0: mf.ts[0], mask: [...mask], p }) + '\n')
  process.stdout.write(Buffer.from(o.buffer))
}
