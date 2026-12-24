// Does pointing the test at the person help when someone else is in shot?
//
// A bedside recording often has a nurse or a parent in it, and they react to
// the spoken command too. Their movement is locked to the commands, so a
// test over the whole frame would call it a response. Here each frame is a
// held-out AIR-400 clip (the patient) with a 160 px strip from a different
// clip beside it (the bystander), moved on 70% of commands. The patient box
// comes from EfficientDet-Lite0 run on the patient clip (bench/detect.html).
//
// usage: nice node bench/bystander.mjs [schedules per clip=1]
import fs from 'node:fs'
import path from 'node:path'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { boxMask } from '../src/person.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

const REPS = +(process.argv[2] || 1)
const SUBJ = ['S06', 'S07', 'S08', 'S09', 'S10']
const AMP = +(process.env.AMP || 0.5), BY = +(process.env.BY || 1.0)
const SW = 160, W = W0 + SW, PAD = +(process.env.PAD ?? 0.1)
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const root = path.resolve('data/air400')
const boxes = JSON.parse(fs.readFileSync('bench/boxes.json'))
const ids = JSON.parse(fs.readFileSync('bench/ids.json')).filter(id => SUBJ.includes(id.split('_')[0])).slice(0, +(process.env.LIMIT || 1e9))

function compose(a, b) {
  const n = Math.min(a.length, b.length), out = []
  for (let i = 0; i < n; i++) {
    const f = new Uint8Array(W * H0)
    for (let y = 0; y < H0; y++) {
      f.set(a[i].subarray(y * W0, (y + 1) * W0), y * W)
      f.set(b[i].subarray(y * SW, (y + 1) * SW), y * W + W0)
    }
    out.push(f)
  }
  return out
}

function strip(frames) {
  const x0 = (W0 - SW) >> 1
  return frames.map(f => {
    const g = new Uint8Array(SW * H0)
    for (let y = 0; y < H0; y++) g.set(f.subarray(y * W0 + x0, y * W0 + x0 + SW), y * SW)
    return g
  })
}

const rows = []
const t0 = Date.now()
for (const [ci, id] of ids.entries()) {
  // bystander from another subject so nothing is shared with the patient
  const other = ids[(ci + 47) % ids.length]
  const [pa, by] = await Promise.all([decode(path.join(root, id + '.mp4')), decode(path.join(root, other + '.mp4'))])
  const bs = strip(by)
  const [, x, y, w, h] = boxes[id]
  const box = { x: x * W0 / W, y, w: w * W0 / W, h }
  for (let r = 0; r < REPS; r++) {
    const cmds = schedule(rng(hash(id + ':' + r)), PROTO)
    const ends = cmds.map(c => c.end)
    const moved = inject(bs, cmds, BY, rng(hash(id + ':' + r + ':by')), SW, H0)
    for (const amp of [0, AMP]) {
      const p = amp ? inject(pa, cmds, amp, rng(hash(id + ':' + r + ':inj'))) : pa
      for (const bystander of [false, true]) {
        const vid = compose(p, bystander ? moved : bs)
        const mf = motionOf(vid.map(f => Float32Array.from(f)), W, H0, FPS, { block: 12, lag: 1 })
        const mask = boxMask(box, mf.gx, mf.gy, PAD)
        const whole = commandTest(mf, ends)
        const person = commandTest(mf, ends, { mask })
        rows.push({ id, r, amp, bystander, whole: whole?.p ?? 1, person: person?.p ?? 1 })
      }
    }
  }
  if (ci % 10 === 9) console.error(`${ci + 1}/${ids.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}

fs.mkdirSync('bench/out', { recursive: true })
fs.writeFileSync('bench/out/bystander.json', JSON.stringify(rows))
const pct = x => (100 * x).toFixed(1) + '%'
console.log(`clips ${ids.length}, schedules per clip ${REPS}, patient amp ${AMP} px, bystander ${BY} px, box pad ${PAD}\n`)
console.log('patient     bystander   whole frame   person only')
for (const amp of [0, AMP]) for (const b of [false, true]) {
  const R = rows.filter(x => x.amp === amp && x.bystander === b)
  const f = k => pct(R.filter(x => x[k] < 0.05).length / R.length)
  console.log(`${(amp ? 'responds' : 'still').padEnd(12)}${(b ? 'moves' : 'still').padEnd(12)}${f('whole').padEnd(14)}${f('person')}`)
}
