// Real-person runs recorded with bench/capture/ (data/capture, never
// uploaded). "respond" runs: the person made the smallest movement they could
// after each command. "still" runs: they heard the same commands and did not
// respond, so any "yes" is a false alarm. Still runs are also re-tested on
// many random schedules to get a false-alarm rate.
// Needs OUT=bench/out/faces-people.json node bench/faces.mjs data/capture/*.webm
//
// usage: node bench/people.mjs [random schedules per still run=40]
import fs from 'node:fs'
import { motionOf } from '../src/motion.js'
import { commandTest } from '../src/stats.js'
import { rng, hash, schedule } from '../src/protocol.js'
import { boxMask } from '../src/person.js'
import { tinyFields } from '../src/tiny.js'
import { decode, inject, W0, H0, FPS } from './video.mjs'
import { faceCrop, decodeCrop } from './facecrop.mjs'

const NS = +(process.argv[2] || 40)
const dir = 'data/capture'
const faces = JSON.parse(fs.readFileSync(process.env.FACES || 'bench/out/faces-people.json'))
const kernel = JSON.parse(fs.readFileSync('src/kernel.json')).kernel
const tiny = JSON.parse(fs.readFileSync('src/tiny.json'))
const PROTO = { rest: 10, n: 6, isi: [7, 11], speech: 1.5 }
const runs = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()

const pct = (a, n) => `${(100 * a / n).toFixed(1)}% (${a}/${n})`
const out = { runs: [], nulls: [] }

// "app before": whole picture at 320 px, 12 px blocks, only the person box.
// "face mode": the face cropped and measured at 160 px wide in 8 px blocks,
// head movement removed, only the area the command is about (as the app does
// when it finds a face).
async function fields(file, meta, face) {
  const raw = await decode(file)
  const before = motionOf(raw.map(f => Float32Array.from(f)), W0, H0, FPS, { block: 12, lag: 1 })
  let fm = null, crop = null
  if (face?.pts) {
    crop = faceCrop(face.pts, meta.width, meta.height)
    const fr = await decodeCrop(file, crop, 160)
    fm = { frames: fr, mf: motionOf(fr.map(f => Float32Array.from(f)), fr.W, fr.H, FPS, { block: 8, lag: 1, rigid: true }) }
  }
  return { raw, before, fm, crop }
}

function tests(F, ends, face, cmd) {
  const o = {}
  const pm = face?.person ? boxMask(face.person, F.before.gx, F.before.gy) : undefined
  o.before = commandTest(F.before, ends, { mask: pm, kernel })?.p ?? 1
  if (F.fm) {
    const a = face.areas[cmd], c = F.crop
    const am = a ? boxMask({ x: (a.x - c.x) / c.w, y: (a.y - c.y) / c.h, w: a.w / c.w, h: a.h / c.h }, F.fm.mf.gx, F.fm.mf.gy) : undefined
    const r = commandTest(F.fm.mf, ends, { mask: am, kernel })
    o.face = r ? r.p : 1
    const mask = am || new Uint8Array(F.fm.mf.nb).fill(1)
    F.fm.fields ||= {}
    F.fm.fields[cmd] ||= tinyFields(F.fm.mf, mask, tiny)
    o.tiny = commandTest(F.fm.mf, ends, { mask, kernel: tiny.kernel, fields: F.fm.fields[cmd], cal: tiny.cal })?.p ?? 1
    if (r) o.peak = Math.max(...r.traces[0].map((_, j) => r.traces.reduce((s, t) => s + t[j], 0) / r.traces.length))
  } else o.face = o.tiny = null
  return o
}

const ONLY = process.env.RUNS ? process.env.RUNS.split(',').map(Number) : null
for (const j of runs) {
  const num = +/run(\d+)/.exec(j)[1]
  if (ONLY && !ONLY.includes(num)) continue
  const meta = JSON.parse(fs.readFileSync(`${dir}/${j}`))
  const file = `${dir}/${j.replace('.json', '.webm')}`
  const face = faces[file]
  const F = await fields(file, meta, face)
  const real = tests(F, meta.ends, face, meta.cmd)
  out.runs.push({ run: j, cmd: meta.cmd, kind: meta.kind, faceFound: !!face?.pts, ...real })
  console.error(j, meta.kind, JSON.stringify(real))
  if (meta.kind !== 'S') continue
  const dur = F.raw.length / FPS
  for (let s = 0; s < NS; s++) {
    const rand = rng(hash(j + ':' + s))
    let cmds
    do cmds = schedule(rand, PROTO); while (cmds[cmds.length - 1].end + 5 > dur)
    out.nulls.push({ run: j, cmd: meta.cmd, ...tests(F, cmds.map(c => c.end), face, meta.cmd) })
  }
}

fs.mkdirSync('bench/out', { recursive: true })
fs.writeFileSync('bench/out/people.json', JSON.stringify(out))
const yes = (R, k) => R.filter(x => x[k] != null && x[k] < 0.05).length
const has = (R, k) => R.filter(x => x[k] != null).length
const line = (name, R) => console.log(name.padEnd(36) + ['before', 'face', 'tiny'].map(k => pct(yes(R, k), has(R, k)).padEnd(22)).join(''))
console.log(`runs ${out.runs.length}, face found in ${out.runs.filter(r => r.faceFound).length}\n`)
console.log(''.padEnd(36) + 'app before'.padEnd(22) + 'face mode'.padEnd(22) + 'face + tiny model')
line('respond runs, real schedule', out.runs.filter(r => r.kind === 'R'))
line('still runs, real schedule', out.runs.filter(r => r.kind === 'S'))
line(`still runs, ${NS} random schedules each`, out.nulls)
console.log('\nper run (p values)')
for (const r of out.runs) console.log(`${r.run.padEnd(48)}${r.kind}  before ${r.before.toFixed(3)}  face ${r.face?.toFixed(3) ?? '-'}  tiny ${r.tiny?.toFixed(3) ?? '-'}  peak ${r.peak?.toFixed(2) ?? '-'} px`)
