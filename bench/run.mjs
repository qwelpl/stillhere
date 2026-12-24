// False alarms and sensitivity on real video with nobody answering.
//
// AIR-400 is 275 one-minute clips of sleeping infants (breathing, twitching,
// startling, parents' hands in shot). Nobody in them is responding to
// anything, so any "yes" on a random command schedule is a false alarm.
// For sensitivity we warp a small patch of the frame on some of the
// commands (a lip twitch-sized bump) and see what each method catches.
//
// usage: node bench/run.mjs [subjects=S06,S07,S08,S09,S10] [schedules per clip=4]
import fs from 'node:fs'
import path from 'node:path'
import { motionOf } from '../src/motion.js'
import { commandTest, raterRule, blockTTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

const subj = (process.argv[2] || 'S06,S07,S08,S09,S10').split(',')
const REPS = +(process.argv[3] || 4)
const AMPS = (process.env.AMPS || '0,0.1,0.2,0.3,0.5,0.8').split(',').map(Number)
const LIMIT = +(process.env.LIMIT || 1e9)
const FULL = process.env.FULL !== '0', BLOCK = +(process.env.BLOCK || 12), LAG = +(process.env.LAG || 1)
const KER = process.env.KERNEL ? JSON.parse(fs.readFileSync('src/kernel.json')).kernel : null
const root = path.resolve('data/air400')
const ids = fs.readdirSync(root).filter(f => f.endsWith('.mp4') && subj.includes(f.split('_')[0]))
  .map(f => f.slice(0, -4)).sort().slice(0, LIMIT)

// one minute, so a shorter protocol than the app's: 12 s rest, 5 commands
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const REST_END = 12

function down2(f) {
  const w = W0 >> 1, h = H0 >> 1, o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 2 * y * W0 + 2 * x
    o[y * w + x] = (f[i] + f[i + 1] + f[i + W0] + f[i + W0 + 1]) * 0.25
  }
  return o
}

const rows = []
const t0 = Date.now()
for (const [ci, id] of ids.entries()) {
  const raw = await decode(path.join(root, id + '.mp4'))
  for (let r = 0; r < REPS; r++) {
    const rand = rng(hash(id + ':' + r))
    const cmds = schedule(rand, PROTO)
    const ends = cmds.map(c => c.end)
    for (const amp of AMPS) {
      const vid = amp ? inject(raw, cmds, amp, rng(hash(id + ':' + r + ':inj'))) : raw
      const mf = FULL ? motionOf(vid.map(f => Float32Array.from(f)), W0, H0, FPS, { block: BLOCK, lag: LAG })
        : motionOf(vid.map(down2), W0 >> 1, H0 >> 1, FPS, { block: BLOCK, lag: LAG })
      const ours = commandTest(mf, ends)
      const learned = KER ? commandTest(mf, ends, { kernel: KER })?.p ?? 1 : null
      const rater = raterRule(mf.ts, mf.mag, mf.gx, mf.gy, ends, REST_END)
      const tt = blockTTest(mf.ts, mf.mag, mf.gx, mf.gy, ends)
      // keep raw scores so thresholds can be matched afterwards
      const rs = [1.5, 2, 2.5, 3, 4, 5, 6].map(k => raterRule(mf.ts, mf.mag, mf.gx, mf.gy, ends, REST_END, { k }).responsive)
      rows.push({ id, r, amp, p: ours?.p ?? 1, learned, rater: rater?.responsive ?? false, raterK: rs, tmin: tt.pmin, tbonf: tt.pBonf })
    }
  }
  if (ci % 10 === 9) console.error(`${ci + 1}/${ids.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}

fs.mkdirSync('bench/out', { recursive: true })
const tag = subj.join('')
fs.writeFileSync(`bench/out/rows-${tag}.json`, JSON.stringify(rows))

const ks = [1.5, 2, 2.5, 3, 4, 5, 6]
const pct = x => (100 * x).toFixed(1).padStart(5) + '%'
console.log(`clips ${ids.length}, schedules per clip ${REPS}, ${PROTO.n} commands each\n`)
console.log('amp(px@320)  ours p<.05   rater k=2,>=30%   t-test best block   t-test bonferroni')
for (const amp of AMPS) {
  const R = rows.filter(x => x.amp === amp), n = R.length
  const f = fn => pct(R.filter(fn).length / n)
  console.log(`${String(amp).padEnd(12)} ${f(x => x.p < 0.05)}       ${f(x => x.rater)}            ${f(x => x.tmin < 0.05)}            ${f(x => x.tbonf < 0.05)}`)
}
if (KER) {
  console.log('\nlearned kernel p<.05:', AMPS.map(a => {
    const R = rows.filter(x => x.amp === a)
    return pct(R.filter(x => x.learned < 0.05).length / R.length)
  }).join(' '))
}
console.log('\nrater rule across k (false alarms at amp 0, then hits):')
for (const [j, k] of ks.entries()) {
  console.log(`k=${k}`.padEnd(6), AMPS.map(a => {
    const R = rows.filter(x => x.amp === a)
    return pct(R.filter(x => x.raterK[j]).length / R.length)
  }).join(' '))
}
