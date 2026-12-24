// Learn what a response looks like over time, on the tuning subjects only.
//
// The test statistic is a weighted sum of evoked energy at each lag after
// the command. By default the weights are flat (post window minus pre
// window). Here they are fitted by logistic regression: positives are the
// block where a movement was injected, negatives are blocks from the same
// clip with nobody moving, including the one that looked most like a
// response. Fitted on S01-S05; bench/run.mjs KERNEL=1 tests it on S06-S10.
//
// usage: nice node bench/learn.mjs [clips=70]
import fs from 'node:fs'
import path from 'node:path'
import { motionOf } from '../src/motion.js'
import { curves, KERNEL_T0, KERNEL_DT } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

const N = +(process.argv[2] || 70)
const SUBJ = ['S01', 'S02', 'S03', 'S04', 'S05']
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const root = path.resolve('data/air400')
const all = JSON.parse(fs.readFileSync('bench/ids.json')).filter(id => SUBJ.includes(id.split('_')[0]))
// spread over subjects, fixed order
const ids = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / N)) === 0).slice(0, N)

const CACHE = 'bench/out/learn-curves.json'
let pos = [], neg = []
const cached = fs.existsSync(CACHE)
if (cached) ({ pos, neg } = JSON.parse(fs.readFileSync(CACHE)))
const mfOf = v => motionOf(v.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
const t0 = Date.now()
for (const [ci, id] of (cached ? [] : ids).entries()) {
  const raw = await decode(path.join(root, id + '.mp4'))
  const cmds = schedule(rng(hash(id + ':learn')), PROTO)
  const ends = cmds.map(c => c.end)
  const cn = curves(mfOf(raw), ends)
  if (!cn) continue
  const { E, nb } = cn
  const col = b => E.map(e => e[b])
  // hardest negative: biggest flat-window score with nobody moving
  let hb = 0, hs = -Infinity
  for (let b = 0; b < nb; b++) {
    let s = 0
    for (let q = 18; q < 45; q++) s += E[q][b] / 27
    for (let q = 0; q < 15; q++) s -= E[q][b] / 15
    if (s > hs) { hs = s; hb = b }
  }
  neg.push(col(hb))
  const rand = rng(hash(id + ':neg'))
  for (let k = 0; k < 10; k++) neg.push(col(Math.floor(rand() * nb)))
  for (const amp of [0.3, 0.5]) {
    const v = inject(raw, cmds, amp, rng(hash(id + ':learn:' + amp)))
    const c2 = curves(mfOf(v), ends)
    const [cx, cy] = v.center
    const b = Math.floor(cy / c2.bs) * c2.gx + Math.floor(cx / c2.bs)
    pos.push(c2.E.map(e => e[b]))
  }
  if (ci % 10 === 9) console.error(`${ci + 1}/${ids.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}

if (!cached) fs.writeFileSync(CACHE, JSON.stringify({ pos, neg }))

// A kernel with one free weight per 0.1 s overfits 140 examples, so the
// weights live on 10 smooth bumps 0.5 s apart and the fit is ridge-penalised.
const nk = pos[0].length
const basis = Array.from({ length: 10 }, (_, j) => Array.from({ length: nk }, (_, q) => {
  const d = (q - j * 5) / 5
  return Math.abs(d) < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * d) : 0
}))
const proj = r => basis.map(bv => bv.reduce((s, v, q) => s + v * r[q], 0))
const data = [...pos.map(r => [proj(r), 1]), ...neg.map(r => [proj(r), 0])]
const nf = basis.length
const sd = Array.from({ length: nf }, (_, j) => {
  const v = data.map(([r]) => r[j]), m = v.reduce((x, y) => x + y) / v.length
  return Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length) || 1
})
const cw = [pos.length / data.length, neg.length / data.length]
const w = new Float64Array(nf)
let b0 = 0
const lam = 0.05, lr = 0.5
for (let it = 0; it < 4000; it++) {
  const g = new Float64Array(nf)
  let gb = 0
  for (const [r, y] of data) {
    let z = b0
    for (let j = 0; j < nf; j++) z += w[j] * r[j] / sd[j]
    const e = (1 / (1 + Math.exp(-z)) - y) / (y ? cw[0] : cw[1]) / data.length / 2
    for (let j = 0; j < nf; j++) g[j] += e * r[j] / sd[j]
    gb += e
  }
  for (let j = 0; j < nf; j++) w[j] -= lr * (g[j] + lam * w[j])
  b0 -= lr * gb
}
const kernel = Array.from({ length: nk }, (_, q) => basis.reduce((s, bv, j) => s + bv[q] * w[j] / sd[j], 0))
const top = Math.max(...kernel.map(Math.abs))
const out = { t0: KERNEL_T0, dt: KERNEL_DT, fitted: 'S01-S05', clips: ids.length, pos: pos.length, neg: neg.length, kernel: kernel.map(v => +(v / top).toFixed(4)) }
fs.writeFileSync('src/kernel.json', JSON.stringify(out, null, 1))
console.log(out.kernel.map((v, q) => `${(KERNEL_T0 + q * KERNEL_DT).toFixed(1)}s ${v}`).join('\n'))
