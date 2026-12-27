// Real-person runs recorded with bench/capture/ (data/capture, never
// uploaded). "respond" runs: the person made the smallest movement they could
// after each command. "still" runs: they heard the same commands and did not
// respond, so any "yes" is a false alarm. Still runs are also re-tested on
// many random schedules, and given a small added movement, to get rates.
// Needs OUT=bench/out/faces-people.json node bench/faces.mjs data/capture/*.webm
//
// usage: node bench/people.mjs [random schedules per still run=40]
import fs from 'node:fs'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { boxMask } from '../src/person.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

const NS = +(process.argv[2] || 40)
const dir = 'data/capture'
const faces = JSON.parse(fs.readFileSync(process.env.FACES || 'bench/out/faces-people.json'))
const kernel = JSON.parse(fs.readFileSync('src/kernel.json')).kernel
const PROTO = { rest: 10, n: 6, isi: [7, 11], speech: 1.5 }
const runs = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()

const pct = (a, n) => `${(100 * a / n).toFixed(1)}% (${a}/${n})`
const out = { runs: [], nulls: [], injected: [] }

function tests(mf, ends, face, cmd) {
  const masks = {
    whole: null,
    person: face?.person ? boxMask(face.person, mf.gx, mf.gy) : null,
    area: face?.areas?.[cmd] ? boxMask(face.areas[cmd], mf.gx, mf.gy) : null,
  }
  const o = {}
  for (const [k, m] of Object.entries(masks)) {
    if (k !== 'whole' && !m) { o[k] = null; continue }
    const r = commandTest(mf, ends, { mask: m || undefined, kernel })
    o[k] = r ? r.p : 1
    if (k === 'area' && r) {
      // size of the response: the averaged trace's peak at the best block
      const peak = Math.max(...r.traces[0].map((_, j) => r.traces.reduce((s, t) => s + t[j], 0) / r.traces.length))
      o.peak = peak
    }
  }
  return o
}

for (const j of runs) {
  const meta = JSON.parse(fs.readFileSync(`${dir}/${j}`))
  const file = `${dir}/${j.replace('.json', '.webm')}`
  const face = faces[file]
  const raw = await decode(file)
  const mf = motionOf(raw.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
  const real = tests(mf, meta.ends, face, meta.cmd)
  out.runs.push({ run: j, cmd: meta.cmd, kind: meta.kind, faceFound: !!face?.pts, ...real })
  console.error(j, meta.kind, JSON.stringify(real))
  if (meta.kind !== 'S') continue
  const dur = raw.length / FPS
  for (let s = 0; s < NS; s++) {
    const rand = rng(hash(j + ':' + s))
    let cmds
    do cmds = schedule(rand, PROTO); while (cmds[cmds.length - 1].end + 5 > dur)
    const ends = cmds.map(c => c.end)
    out.nulls.push({ run: j, cmd: meta.cmd, ...tests(mf, ends, face, meta.cmd) })
    if (s < NS / 4 && face?.pts) {
      const pts = face.pts
      const at = meta.cmd === 'mouth'
        ? [Math.round((pts[13][0] + pts[14][0]) / 2 * W0), Math.round((pts[13][1] + pts[14][1]) / 2 * H0)]
        : [Math.round(pts[105][0] * W0), Math.round(pts[105][1] * H0)]
      for (const amp of [0.3, 0.5]) {
        const vid = inject(raw, cmds, amp, rng(hash(j + ':' + s + ':inj')), W0, H0, at)
        const m2 = motionOf(vid.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
        out.injected.push({ run: j, amp, ...tests(m2, ends, face, meta.cmd) })
      }
    }
  }
}

fs.mkdirSync('bench/out', { recursive: true })
fs.writeFileSync('bench/out/people.json', JSON.stringify(out))
const yes = (R, k) => R.filter(x => x[k] != null && x[k] < 0.05).length
const has = (R, k) => R.filter(x => x[k] != null).length
const line = (name, R) => console.log(name.padEnd(34) + ['whole', 'person', 'area'].map(k => pct(yes(R, k), has(R, k)).padEnd(20)).join(''))
console.log(`runs ${out.runs.length}, face found in ${out.runs.filter(r => r.faceFound).length}\n`)
console.log(''.padEnd(34) + 'whole frame'.padEnd(20) + 'person only'.padEnd(20) + 'command area')
line('respond runs, real schedule', out.runs.filter(r => r.kind === 'R'))
line('still runs, real schedule', out.runs.filter(r => r.kind === 'S'))
line(`still runs, ${NS} random schedules`, out.nulls)
line('still + 0.3 px added at area', out.injected.filter(x => x.amp === 0.3))
line('still + 0.5 px added at area', out.injected.filter(x => x.amp === 0.5))
console.log('\nper run (p values)')
for (const r of out.runs) console.log(`${r.run.padEnd(48)}${r.kind}  whole ${r.whole.toFixed(3)}  person ${r.person?.toFixed(3) ?? '-'}  area ${r.area?.toFixed(3) ?? '-'}  peak ${r.peak?.toFixed(2) ?? '-'} px`)
