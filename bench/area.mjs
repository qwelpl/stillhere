// Testing only the part of the face the command is about, against testing the
// whole person, on held-out AIR-400 clips where face landmarks found a face.
// Needs bench/out/faces.json from bench/faces.mjs.
//
// The added movement is a 0.3 or 0.5 px warp centred on the mouth (what a
// "open your mouth" response would be), or somewhere else on the person (a
// response the mouth area would miss).
//
// usage: node bench/area.mjs [schedules per clip=2]
import fs from 'node:fs'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { boxMask } from '../src/person.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'

const REPS = +(process.argv[2] || 2)
const AMPS = [0, 0.3, 0.5]
const faces = JSON.parse(fs.readFileSync(process.env.FACES || 'bench/out/faces.json'))
const ids = Object.keys(faces).filter(k => faces[k].areas.mouth && faces[k].person).sort()
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const kernel = JSON.parse(fs.readFileSync('src/kernel.json')).kernel

const rows = []
const t0 = Date.now()
for (const [ci, file] of ids.entries()) {
  const { person, areas, pts } = faces[file]
  const raw = await decode(file)
  // lips centre (between landmarks 13 and 14) in pixels
  const mouth = [Math.round((pts[13][0] + pts[14][0]) / 2 * W0), Math.round((pts[13][1] + pts[14][1]) / 2 * H0)]
  for (let r = 0; r < REPS; r++) {
    const cmds = schedule(rng(hash(file + ':' + r)), PROTO)
    const ends = cmds.map(c => c.end)
    for (const amp of AMPS) for (const where of amp ? ['mouth', 'elsewhere'] : ['none']) {
      const vid = !amp ? raw : inject(raw, cmds, amp, rng(hash(file + ':' + r + ':inj')), W0, H0, where === 'mouth' ? mouth : null)
      const mf = motionOf(vid.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
      const pm = boxMask(person, mf.gx, mf.gy), am = boxMask(areas.mouth, mf.gx, mf.gy)
      const test = mask => commandTest(mf, ends, { mask, kernel })?.p ?? 1
      rows.push({ file, r, amp, where, person: test(pm), area: test(am), nPerson: pm.reduce((a, b) => a + b, 0), nArea: am.reduce((a, b) => a + b, 0) })
    }
  }
  if (ci % 10 === 9) console.error(`${ci + 1}/${ids.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}

fs.writeFileSync('bench/out/area.json', JSON.stringify(rows))
const pct = x => (100 * x).toFixed(1) + '%'
const mean = a => a.reduce((s, x) => s + x, 0) / a.length
console.log(`clips with a face ${ids.length}, schedules per clip ${REPS}, blocks tested: person ${mean(rows.map(x => x.nPerson)).toFixed(0)}, mouth area ${mean(rows.map(x => x.nArea)).toFixed(0)}\n`)
console.log('movement                 runs   person only   mouth area')
for (const amp of AMPS) for (const where of amp ? ['mouth', 'elsewhere'] : ['none']) {
  const R = rows.filter(x => x.amp === amp && x.where === where)
  const f = k => pct(R.filter(x => x[k] < 0.05).length / R.length)
  console.log(`${(amp ? `${amp} px at ${where}` : 'none').padEnd(25)}${String(R.length).padEnd(7)}${f('person').padEnd(14)}${f('area')}`)
}
