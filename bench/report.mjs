// tables for the README from bench/out/rows-*.json
// thresholds for the other methods are matched to 5% false alarms on the
// tuning subjects, then applied unchanged to the held-out ones
import fs from 'node:fs'

const tune = JSON.parse(fs.readFileSync('bench/out/rows-S01S02S03S04S05.json'))
const test = JSON.parse(fs.readFileSync('bench/out/rows-S06S07S08S09S10.json'))
const KS = [1.5, 2, 2.5, 3, 4, 5, 6]
const amps = [...new Set(test.map(r => r.amp))].sort((a, b) => a - b)
const rate = (R, f) => R.filter(f).length / R.length
const pct = x => (100 * x).toFixed(1) + '%'

// rater rule: smallest k whose tuning false-alarm rate is <= 5%
const null0 = tune.filter(r => r.amp === 0)
const kj = KS.findIndex((_, j) => rate(null0, r => r.raterK[j]) <= 0.05)
// t-test: the alpha that gives 5% on tuning nulls
const tq = null0.map(r => r.tmin).sort((a, b) => a - b)
const tAlpha = tq[Math.floor(0.05 * tq.length)]

const cols = [
  ['Stillhere (p < 0.05)', r => r.p < 0.05],
  ['Rater rule (k=2, 30%)', r => r.rater],
  ['t-test best block (p < 0.05)', r => r.tmin < 0.05],
  ['t-test Bonferroni', r => r.tbonf < 0.05],
  [`Rater rule, tuned (k=${KS[kj]})`, r => r.raterK[kj]],
  [`t-test, tuned (p < ${tAlpha.toExponential(1)})`, r => r.tmin < tAlpha],
]

for (const [name, R] of [['held out (S06-S10)', test], ['tuning (S01-S05)', tune]]) {
  const n0 = R.filter(r => r.amp === 0).length
  console.log(`\n${name}: ${n0} null runs\n`)
  console.log('| method | ' + amps.map(a => a ? `${a} px (${(a / 320 * 100).toFixed(2)}%)` : 'no movement').join(' | ') + ' |')
  console.log('|---|' + amps.map(() => '---').join('|') + '|')
  for (const [label, f] of cols) {
    console.log(`| ${label} | ` + amps.map(a => pct(rate(R.filter(r => r.amp === a), f))).join(' | ') + ' |')
  }
}
