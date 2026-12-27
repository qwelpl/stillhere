import { MotionField } from './motion.js'
import { commandTest } from './stats.js'
import { rng, schedule, COMMANDS } from './protocol.js'
import { drawHeat, drawNull, drawTraces, drawTimeline } from './draw.js'
import { initEye } from './eye.js'
import { loadDetector, findPerson, boxMask, union } from './person.js'
import { loadFace, findFace, areaBox, spotName, AREA_NAMES, faceCrop, inCrop } from './face.js'

const $ = id => document.getElementById(id)
const LONG = 320, FPS = 10, BLOCK = 12
const PROTOS = {
  full: { rest: 20, n: 8, isi: [11, 17] },
  short: { rest: 10, n: 6, isi: [6, 9] },
}
const TAIL = 5 // seconds kept after the last command
// face mode: the face crop is measured at this width in 8 px blocks
const CROP_W = 160, CROP_BLOCK = 8
const FACE_CMDS = ['mouth', 'eyes', 'brows']

// --- views
const views = ['setup', 'result', 'record', 'eye', 'how']
function show(v) {
  for (const id of views) $(id).hidden = id !== v
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.go === v || ((v === 'result' || v === 'record') && b.dataset.go === 'setup')))
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  if (run) return
  show(b.dataset.go)
  if (b.dataset.go === 'eye') initEye()
})

// --- camera
let stream = null, facing = 'environment'
const cam = $('cam'), overlay = $('overlay')
const work = document.createElement('canvas')
const wctx = work.getContext('2d', { willReadFrequently: true })

// ?replay=sample3 runs the whole live pipeline on a drawn sample clip instead of the
// camera, with that clip's command times. For checking the browser path
// against the bench.
const replay = new URLSearchParams(location.search).get('replay')
let replayCmds = null

async function startCam() {
  if (replay) {
    if (replay.startsWith('capture/')) {
      // a recording from bench/capture (local only)
      const m = await (await fetch('data/' + replay + '.json')).json()
      replayCmds = m.starts.map((start, i) => ({ start, end: m.ends[i] }))
      $('cmd').value = m.cmd
      cam.src = 'data/' + replay + '.webm'
    } else {
      // one of the drawn-face samples in samples/
      const list = (await (await fetch('samples/clips.json')).json()).clips
      const c = list.find(x => x.file === replay + '.mp4')
      replayCmds = c.cmds.map(([start, end]) => ({ start, end }))
      cam.src = 'samples/' + c.file
    }
    cam.loop = false
    await new Promise(r => cam.onloadeddata = r)
    $('camhint').hidden = true
    $('go').disabled = false
    $('camBtn').disabled = true
    return
  }
  if (stream) stream.getTracks().forEach(t => t.stop())
  stream = null
  try {
    stream = await openCam()
  } catch (e) {
    $('camhint').textContent = camError(e) + ` (${e.name || 'error'})`
    $('camhint').hidden = false
    return
  }
  cam.srcObject = stream
  await cam.play()
  $('camhint').hidden = true
  $('flip').hidden = false
  $('go').disabled = false
  $('camBtn').textContent = 'Camera on'
  $('camBtn').disabled = true
  // keep exposure and focus where they are once the person is framed;
  // an auto-exposure step mid-test looks like movement everywhere
  const tr = stream.getVideoTracks()[0]
  setTimeout(() => {
    const caps = tr.getCapabilities ? tr.getCapabilities() : {}
    const adv = {}
    if (caps.exposureMode?.includes('manual')) adv.exposureMode = 'manual'
    if (caps.focusMode?.includes('manual')) adv.focusMode = 'manual'
    if (caps.whiteBalanceMode?.includes('manual')) adv.whiteBalanceMode = 'manual'
    if (Object.keys(adv).length) tr.applyConstraints({ advanced: [adv] }).catch(() => {})
  }, 1500)
}
$('camBtn').onclick = startCam
// Some browsers (Safari on a Mac, desktop browsers with one webcam) reject
// the preferred camera outright, so ask for less each time.
async function openCam() {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoMediaDevices' })
  const tries = [
    { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    { facingMode: facing },
    true,
  ]
  let last
  for (const video of tries) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video, audio: false })
    } catch (e) {
      last = e
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') break
    }
  }
  throw last
}

function camError(e) {
  if (e.name === 'NotAllowedError' || e.name === 'SecurityError')
    return 'Camera access was blocked. Allow the camera for this site in the browser settings, then press Camera on again.'
  if (e.name === 'NoMediaDevices')
    return 'This browser cannot use the camera here. Open the page over https in Safari or Chrome.'
  if (e.name === 'NotReadableError')
    return 'The camera is in use by another app. Close it, then press Camera on again.'
  return 'No camera found. A laptop with its lid closed has no camera, and some browsers (Lilo, embedded views) never offer one. Try Safari or Chrome on a phone, or open the laptop lid.'
}

$('flip').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; startCam() }

// crop: a fixed part of the frame (fractions) to measure instead of all of it
function grab(crop) {
  const vw = cam.videoWidth, vh = cam.videoHeight
  if (!vw) return null
  const sx = crop ? crop.x * vw : 0, sy = crop ? crop.y * vh : 0
  const sw = crop ? crop.w * vw : vw, sh = crop ? crop.h * vh : vh
  const k = (crop ? CROP_W : LONG) / (crop ? sw : Math.max(sw, sh))
  const w = Math.round(sw * k), h = Math.round(sh * k)
  if (work.width !== w || work.height !== h) { work.width = w; work.height = h }
  wctx.drawImage(cam, sx, sy, sw, sh, 0, 0, w, h)
  const d = wctx.getImageData(0, 0, w, h).data
  const g = new Float32Array(w * h)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]
  return { g, w, h }
}

// --- voice
let recorded = null
$('voice').onchange = () => { $('recrow').hidden = $('voice').value !== 'rec' }
let mr = null
$('recbtn').onpointerdown = async () => {
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    const chunks = []
    mr = new MediaRecorder(mic)
    mr.ondataavailable = e => chunks.push(e.data)
    mr.onstop = () => {
      mic.getTracks().forEach(t => t.stop())
      recorded = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType }))
      $('recstate').textContent = 'Recorded. It will be played for every command.'
      new Audio(recorded).play()
    }
    mr.start()
    $('recstate').textContent = 'Recording...'
  } catch (e) {
    $('recstate').textContent = 'No microphone: ' + e.message
  }
}
$('recbtn').onpointerup = $('recbtn').onpointerleave = () => { if (mr?.state === 'recording') mr.stop() }

// resolves with the clock time when the command finished playing
function say(cmd, clock) {
  return new Promise(res => {
    const done = () => res(clock())
    if ($('voice').value === 'rec' && recorded) {
      const a = new Audio(recorded)
      a.onended = done
      a.onerror = done
      a.play().catch(done)
      return
    }
    if (!('speechSynthesis' in window)) return done()
    const u = new SpeechSynthesisUtterance(COMMANDS[cmd].say)
    u.rate = 0.9
    u.onend = done
    u.onerror = done
    speechSynthesis.speak(u)
    // some engines never fire onend
    setTimeout(done, 4000)
  })
}

// --- the test
let run = null

$('go').onclick = () => {
  const proto = PROTOS[$('len').value]
  const seed = (Math.random() * 2 ** 32) >>> 0
  const cmds = replayCmds ? replayCmds.map(c => ({ ...c })) : schedule(rng(seed), proto)
  const sham = $('sham').checked
  // iOS only lets speech start from a tap; prime it now
  if ('speechSynthesis' in window && !sham) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 }))
  // a face command with a face in view: measure on the face itself
  let crop = null
  if (FACE_CMDS.includes($('cmd').value)) {
    try { const pts = findFace(cam); if (pts) crop = faceCrop(pts) } catch { }
  }
  const t0 = performance.now()
  if (replay) { cam.currentTime = 0; cam.playbackRate = +(new URLSearchParams(location.search).get('rate') || 1); cam.play() }
  run = {
    cmd: $('cmd').value, sham, seed, proto, cmds, ends: [], next: 0,
    clock: replay ? () => cam.currentTime : () => (performance.now() - t0) / 1000,
    mf: null, last: 0, shakes: 0, frames: 0, energy: [], snap: null, done: false,
    box: null, looked: -1e9, area: null, face: null, crop,
  }
  $('controls').hidden = true
  $('running').hidden = false
  $('clock').hidden = false
  $('warn').hidden = true
  loop()
}

$('stop').onclick = () => {
  if (!run) return
  speechSynthesis?.cancel()
  run = null
  $('controls').hidden = false
  $('running').hidden = true
  $('clock').hidden = true
  $('said').hidden = true
}

function loop() {
  if (!run) return
  const r = run
  const t = r.clock()
  if (t - r.last >= 1 / FPS - 0.004) {
    r.last = t
    const f = grab(r.crop)
    if (f) {
      if (!r.mf) r.mf = new MotionField(f.w, f.h, r.crop ? { block: CROP_BLOCK, lag: 1, rigid: true } : { block: BLOCK, lag: 1 })
      if (r.mf.push(f.g, t)) {
        const m = r.mf.mag[r.mf.mag.length - 1]
        const top = Float32Array.from(m).sort()
        r.energy.push([t, top[Math.floor(top.length * 0.95)]])
        // a moved phone or someone walking through the shot
        if (r.mf.cam[r.mf.cam.length - 1] > 3) r.shakes++
        r.frames++
      }
    }
  }

  // where the person is, looked up every few seconds; the union is tested
  if (t - r.looked >= 8) {
    r.looked = t
    try { r.box = union(r.box, findPerson(cam)) } catch { }
    try {
      const pts = findFace(cam)
      if (pts) { r.face = pts; r.area = union(r.area, areaBox(pts, r.cmd)) }
    } catch { }
  }

  const c = r.cmds[r.next]
  if (c && t >= c.start && !c.fired) {
    c.fired = true
    const i = r.next++
    if (r.sham || replay) {
      r.ends[i] = replay ? c.end : t + 1.5
    } else {
      $('said').textContent = COMMANDS[r.cmd].label
      $('said').hidden = false
      say(r.cmd, r.clock).then(te => { r.ends[i] = te; $('said').hidden = true })
    }
  }

  const lastEnd = r.cmds[r.cmds.length - 1].start + 2
  const total = replay ? Math.min(lastEnd + TAIL, cam.duration - 0.2) : lastEnd + TAIL
  $('clock').textContent = `${fmt(t)} / ${fmt(total)}`
  $('phase').textContent = t < r.cmds[0].start
    ? `Resting baseline. Quiet in the room, ${Math.ceil(r.cmds[0].start - t)} s.`
    : `Command ${Math.min(r.next, r.cmds.length)} of ${r.cmds.length}${r.sham ? ' (muted)' : ''}. Keep still and quiet.`
  if (r.frames > 20 && r.shakes / r.frames > 0.1) {
    $('warn').hidden = false
    $('warn').textContent = 'The picture keeps jumping. Rest the phone on something solid.'
  }
  drawTimeline($('tl'), r, total, t)

  if (t >= total && r.ends.length === r.cmds.length && r.ends.every(x => x != null)) return finish(r)
  requestAnimationFrame(loop)
}

const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function finish(r) {
  run = null
  $('clock').hidden = true
  $('controls').hidden = false
  $('running').hidden = true
  // the picture the heat map sits on (just the face in face mode)
  const c = r.crop || { x: 0, y: 0, w: 1, h: 1 }
  const vw = cam.videoWidth, vh = cam.videoHeight
  const snap = document.createElement('canvas')
  snap.width = Math.round(c.w * vw); snap.height = Math.round(c.h * vh)
  snap.getContext('2d').drawImage(cam, c.x * vw, c.y * vh, c.w * vw, c.h * vh, 0, 0, snap.width, snap.height)
  // the part of the face the command is about if a face was found, else the
  // whole face crop, else the person, else everything
  let look, areaName = null
  if (r.crop) {
    const a = inCrop(r.area, c)
    look = enough(a, r.mf) ? a : null
    areaName = look ? AREA_NAMES[r.cmd] : 'the face'
  } else {
    const a = enough(r.area, r.mf) ? r.area : null
    look = a || r.box
    if (a) areaName = AREA_NAMES[r.cmd]
  }
  const mask = boxMask(look, r.mf.gx, r.mf.gy)
  const res = commandTest(r.mf, r.ends, { mask, kernel })
  if (res) {
    res.mask = mask, res.box = look, res.area = areaName
    const { gx, gy } = r.mf
    const bx = c.x + c.w * (res.best % gx + 0.5) / gx, by = c.y + c.h * (Math.floor(res.best / gx) + 0.5) / gy
    res.spot = spotName(r.face, bx, by)
  }
  lastReport = { r, res }
  window.lastRun = lastReport
  render(r, res, snap)
  show('result')
  runs.push({
    when: new Date(), r, res,
    heat: res ? $('heat').toDataURL('image/jpeg', 0.85) : null,
    traces: res ? $('traces').toDataURL('image/png') : null,
  })
}

// a face area smaller than a few blocks is too small to test on its own
function enough(box, mf) {
  if (!box) return false
  const m = boxMask(box, mf.gx, mf.gy)
  return m.reduce((a, b) => a + b, 0) >= 6
}

let lastReport = null
// every finished run this session, for the bedside record
const runs = []
loadDetector().catch(() => { })
loadFace().catch(() => { })
// response shape learned from the tuning clips (bench/learn.mjs); the flat
// window is used if it can't be loaded
let kernel = null
fetch(new URL('./kernel.json', import.meta.url)).then(r => r.json()).then(k => { kernel = k.kernel }).catch(() => { })

function render(r, res, snap) {
  const v = $('verdict')
  if (!res) {
    v.className = 'verdict'
    v.innerHTML = '<h2>Not enough to go on</h2><p>Too few commands were recorded cleanly. Run it again with the phone held still.</p>'
    return
  }
  const yes = res.p < 0.05
  v.className = 'verdict ' + (yes ? 'yes' : 'no')
  const what = COMMANDS[r.cmd].label.toLowerCase()
  v.innerHTML = yes
    ? `<h2>Movement followed the command</h2><p>After "${what}", movement ${res.spot ? 'at the ' + res.spot : 'at one spot'} was larger than at <span class="num">${Math.round((1 - res.p) * 100)}%</span> of ${res.shifts} shifted schedules. Chance of a result this strong with no response: <span class="num">p = ${res.p.toFixed(3)}</span>, corrected for every spot ${res.area ? 'around ' + res.area : res.box ? 'on the person' : 'in the picture'}.</p>`
    : `<h2>No movement tied to the command</h2><p><span class="num">p = ${res.p.toFixed(2)}</span>. This is not evidence that they can't hear you: sedation, fatigue, a tube over the mouth or a moved camera can all hide a response. Try another command or another time of day.</p>`
  v.innerHTML += res.area
    ? `<p class="small">Only the area around ${res.area} was tested (dashed box, found by on-device face landmarks). Check that the box is on the patient's face.</p>`
    : res.box
    ? `<p class="small">Only the person was tested (dashed box, found by an on-device detector). Check that the box is on the patient.</p>`
    : '<p class="small">No person was found in the picture, so every spot was tested.</p>'
  if (r.crop) v.innerHTML += '<p class="small">Face mode: measured on a zoomed crop of the face, with the movement of the whole head taken out, so only parts of the face moving on their own count.</p>'
  if (r.sham) v.innerHTML += '<p>This was a control run: the commands were muted, so a "yes" here would be a false alarm.</p>'
  if (r.shakes / Math.max(1, r.frames) > 0.1) v.innerHTML += `<p>The camera moved in ${Math.round(100 * r.shakes / r.frames)}% of frames.</p>`
  drawHeat($('heat'), snap, res, r.mf)
  drawNull($('nullplot'), res)
  $('nullcap').textContent = `Best-spot score with the real schedule (line) against the best-spot score for each of ${res.shifts} shifted schedules. Dashed: the 5% cutoff.`
  drawTraces($('traces'), res)
}

$('again').onclick = () => show('setup')
$('save').onclick = () => {
  if (!lastReport) return
  const { r, res } = lastReport
  const out = {
    app: 'stillhere', when: new Date().toISOString(), command: r.cmd, sham: r.sham,
    schedule: r.cmds.map((c, i) => ({ start: +c.start.toFixed(2), end: +r.ends[i].toFixed(2) })),
    frames: r.frames, cameraMovedFrames: r.shakes,
    p: res?.p, shifts: res?.shifts, person: r.box, bestBlock: res?.best, grid: [r.mf.gx, r.mf.gy],
    z: res ? Array.from(res.z, x => +x.toFixed(3)) : null,
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }))
  a.download = `stillhere-${out.when.slice(0, 16).replace(/[:T]/g, '-')}.json`
  a.click()
}


// --- bedside record: one printable page with every run from this session

const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
const clockTime = d => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function outcome(x) {
  if (!x.res) return 'Not enough clean recording'
  return x.res.p < 0.05 ? 'Movement followed the command' : 'No movement tied to the command'
}

function buildSheet() {
  const real = runs.filter(x => !x.r.sham && x.res)
  const ctrl = runs.filter(x => x.r.sham && x.res)
  const hits = real.filter(x => x.res.p < 0.05)
  const falseCtrl = ctrl.filter(x => x.res.p < 0.05)
  const key = hits.length ? hits.reduce((a, b) => (b.res.p < a.res.p ? b : a)) : real[real.length - 1] || runs[runs.length - 1]
  const who = $('who').value.trim()
  const day = runs[0].when.toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' })

  let head, meaning, next
  if (hits.length) {
    const what = COMMANDS[key.r.cmd].label
    head = `Movement followed "${what}" in ${hits.length} of ${real.length} test${real.length > 1 ? 's' : ''}`
    meaning = `In ${hits.length === 1 ? 'that test' : 'those tests'}, movement ${key.res.spot ? 'at the ' + key.res.spot : 'at one spot on the person'} lined up with the spoken command more closely than it lined up with the same command times slid to other moments in the recording. When nobody responds, a result at least this strong comes up in about ${Math.max(0.1, key.res.p * 100).toFixed(1)}% of tests (p = ${key.res.p.toFixed(3)}, strongest result).`
    next = 'Show this page to the doctor or nurse in charge. Ask them to repeat the bedside exam using the same command, and ask whether testing for hidden awareness (fMRI or EEG) is possible before any decision about care. Repeating the test at another time and doing a control run makes a "yes" more convincing.'
  } else if (real.length) {
    head = `No movement tied to the command in ${real.length} test${real.length > 1 ? 's' : ''}`
    meaning = 'Nothing on the person moved in time with the commands more than chance would explain. This is not evidence that they cannot hear or understand. Sedation, tiredness, a tube over the mouth or a camera that moved can all hide a response.'
    next = 'Try another command, another time of day, or when sedation is lower. A single "no" should not change any decision about care.'
  } else {
    head = 'Only control runs so far'
    meaning = 'Control runs mute the commands, so they show what a "no" looks like on this person. Run a test with the commands spoken to get a result.'
    next = 'Run a test with the commands spoken.'
  }
  let ctrlLine = ''
  if (ctrl.length) ctrlLine = `${ctrl.length} control run${ctrl.length > 1 ? 's' : ''} with the commands muted ${falseCtrl.length ? `gave ${falseCtrl.length} false "yes", which makes the results above less certain` : 'found nothing, as it should'}.`
  else if (real.length) ctrlLine = 'No control run was done. A control run (commands muted) on the same person shows what a "no" looks like and makes the result easier to trust.'

  const rows = runs.map((x, i) => {
    const moved = x.r.shakes / Math.max(1, x.r.frames)
    return `<tr><td class="n">${i + 1}</td><td class="n">${clockTime(x.when)}</td><td>${esc(COMMANDS[x.r.cmd].label)}${x.r.sham ? ' (control, muted)' : ''}</td><td>${x.r.cmds.length}</td><td>${outcome(x)}</td><td class="n">${x.res ? 'p = ' + x.res.p.toFixed(3) : '-'}</td><td class="n">${Math.round(moved * 100)}%</td></tr>`
  }).join('')

  const pics = key?.res && $('pic').checked ? `<h3>${hits.length ? 'Strongest result' : 'Most recent test'} (run ${runs.indexOf(key) + 1})</h3><div class="pics">
    <div><img src="${key.heat}" alt="heat map"><p>Where movement followed the command. Outlined blocks clear the 5% threshold.</p></div>
    <div><img src="${key.traces}" alt="traces"><p>Movement at the strongest spot after each command. Shaded is the window that is scored.</p></div></div>` : ''

  $('sheet').innerHTML = `
    <h1>Stillhere bedside record</h1>
    <p class="meta">${esc(day)}${who ? ' &middot; ' + esc(who) : ''} &middot; ${runs.length} run${runs.length > 1 ? 's' : ''} &middot; made on this phone, video not stored</p>
    <p class="head${hits.length ? ' yes' : ''}">${esc(head)}</p>
    <p>${meaning}</p>
    ${ctrlLine ? `<p>${ctrlLine}</p>` : ''}
    <div class="box"><b>Suggested next step.</b> ${next}</div>
    <h3>Every run</h3>
    <table><thead><tr><th>#</th><th>Time</th><th>Command</th><th>Times said</th><th>Result</th><th>Chance</th><th>Camera moved</th></tr></thead><tbody>${rows}</tbody></table>
    ${pics}
    <h3>How the test works</h3>
    <p class="fine">The phone said the command on an irregular schedule and measured movement in small blocks of the picture${key?.res?.area ? ' around ' + key.res.area + ', found by on-device face landmarks' : key?.res?.box ? ' on the person found by an on-device detector' : ''}, with the shift of the whole picture${key?.r?.crop ? ' and of the whole head' : ''} removed. The real command times were compared with the same times slid to every other point in the recording. The best block counts, and the threshold is set so that only 1 test in 20 says yes when nobody responds, however many blocks are checked.</p>
    <p class="fine">Stillhere is a research prototype. It has been tested on recordings, not on patients, and it does not diagnose anything. stillhere-eta.vercel.app</p>`
}

$('rec').onclick = () => {
  if (!runs.length) return
  buildSheet()
  show('record')
  window.scrollTo(0, 0)
}
$('who').oninput = $('pic').onchange = () => runs.length && buildSheet()
$('print').onclick = () => window.print()
$('back').onclick = () => show('result')
