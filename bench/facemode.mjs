// Face mode against the app before it, on held-out AIR-400 clips where face
// landmarks found a face (bench/out/faces.json from bench/faces.mjs).
//   before:    whole picture at 320 px, 12 px blocks, person box only
//   face mode: the face cropped and measured at 160 px wide in 8 px blocks,
//              head movement removed, only the mouth area
// Movement sizes are in pixels of the whole picture at 320 wide, so both
// methods see the same real movement.
//
// usage: node bench/facemode.mjs [schedules per clip=2]
import fs from 'node:fs'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { boxMask } from '../src/person.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'
import { faceCrop, decodeCrop } from './facecrop.mjs'

const REPS = +(process.argv[2] || 2)
const AMPS = [0, 0.3, 0.5]
const faces = JSON.parse(fs.readFileSync(process.env.FACES || 'bench/out/faces.json'))
const ids = Object.keys(faces).filter(k => faces[k].areas.mouth && faces[k].person).sort()
const PROTO = { rest: 12, n: 5, isi: [7.5, 10.5], speech: 1.2 }
const kernel = JSON.parse(fs.readFileSync('src/kernel.json')).kernel
const VW = +(process.env.VW || 640), VH = +(process.env.VH || 480)

const rows = []
const t0 = Date.now()
for (const [ci, file] of ids.entries()) {
  const { person, areas, pts } = faces[file]
  const raw = await decode(file)
  const crop = faceCrop(pts, VW, VH)
  const fr = await decodeCrop(file, crop, 160)
  const n = Math.min(raw.length, fr.length)
  const lips = [(pts[13][0] + pts[14][0]) / 2, (pts[13][1] + pts[14][1]) / 2]
  const a = areas.mouth
  const areaC = { x: (a.x - crop.x) / crop.w, y: (a.y - crop.y) / crop.h, w: a.w / crop.w, h: a.h / crop.h }
  const k = fr.W / (crop.w * W0) // crop px per whole-picture px at 320
  for (let r = 0; r < REPS; r++) {
    const cmds = schedule(rng(hash(file + ':' + r)), PROTO)
    const ends = cmds.map(c => c.end)
    for (const amp of AMPS) {
      const seed = file + ':' + r + ':inj'
      const v0 = amp ? inject(raw.slice(0, n), cmds, amp, rng(hash(seed)), W0, H0, [Math.round(lips[0] * W0), Math.round(lips[1] * H0)]) : raw.slice(0, n)
      const v1 = amp ? inject(fr.slice(0, n), cmds, amp * k, rng(hash(seed)), fr.W, fr.H, [Math.round((lips[0] - crop.x) / crop.w * fr.W), Math.round((lips[1] - crop.y) / crop.h * fr.H)]) : fr.slice(0, n)
      const m0 = motionOf(v0.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
      const m1 = motionOf(v1.map(f => Float32Array.from(f)), fr.W, fr.H, FPS, { block: 8, lag: 1, rigid: true })
      const before = commandTest(m0, ends, { mask: boxMask(person, m0.gx, m0.gy), kernel })?.p ?? 1
      const face = commandTest(m1, ends, { mask: boxMask(areaC, m1.gx, m1.gy), kernel })?.p ?? 1
      rows.push({ file, r, amp, before, face, scale: k })
    }
  }
  if (ci % 10 === 9) console.error(`${ci + 1}/${ids.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}

fs.writeFileSync('bench/out/facemode.json', JSON.stringify(rows))
const pct = x => (100 * x).toFixed(1) + '%'
console.log(`clips with a face ${ids.length}, schedules per clip ${REPS}, face crop zoom ${(rows.reduce((s, x) => s + x.scale, 0) / rows.length).toFixed(1)}x\n`)
console.log('movement at the mouth   runs   app before   face mode')
for (const amp of AMPS) {
  const R = rows.filter(x => x.amp === amp)
  const f = key => pct(R.filter(x => x[key] < 0.05).length / R.length)
  console.log(`${(amp ? amp + ' px' : 'none').padEnd(24)}${String(R.length).padEnd(7)}${f('before').padEnd(13)}${f('face')}`)
}
