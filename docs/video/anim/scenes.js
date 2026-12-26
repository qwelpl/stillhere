// The animated Stillhere video, no narration. window.render(t) draws the frame
// at t seconds; record.mjs steps through it and pipes screenshots to ffmpeg.
// Everything shown is drawn: no real person and no dataset footage. The
// "Can you see it?" clip and the plots come from the drawn-face sample
// (data.js, made by data.mjs).
import data from './data.js'
import { LENGTH, sceneAt, at } from './plan.js'

const stage = document.getElementById('stage')
const world = document.createElement('div'); world.id = 'world'; stage.appendChild(world)
const hud = document.createElement('div'); hud.id = 'hud'; stage.appendChild(hud)
const clip = document.getElementById('clip')

const C = { ink: '#e7e4dc', dim: '#8d949b', line: '#2c333a', panel: '#1a1f24', cmd: '#e3a63b', yes: '#5fc4a8', bad: '#e2765a', bg: '#12161a' }
const clamp = x => Math.max(0, Math.min(1, x))
const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
const span = (t, a, b) => ease(clamp((t - a) / (b - a)))
const lin = (t, a, b) => clamp((t - a) / (b - a))
const pop = (t, a, d = 0.7) => {
  const x = clamp((t - a) / d)
  return x === 0 ? 0 : 1 + 2.9 * (x - 1) ** 3 + 1.9 * (x - 1) ** 2
}

function el(html, style = '', layer = world, cls = 'abs') {
  const d = document.createElement('div')
  d.className = cls
  d.style.cssText = style
  d.innerHTML = html
  layer.appendChild(d)
  return d
}

function show(node, t, a, b = 1e9, rise = 24) {
  const k = span(t, a, a + 0.7), out = span(t, b, b + 0.5)
  node.style.opacity = k * (1 - out)
  node.style.transform = `translateY(${(1 - k) * rise - out * 12}px)`
  const blur = (1 - k) * 8 + out * 6
  node.style.filter = blur > 0.05 ? `blur(${blur}px)` : 'none'
}

function split(node) {
  const out = []
  const walk = n => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment()
        c.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return
          if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(part))
          const s = document.createElement('span'); s.className = 'wd'; s.textContent = part
          frag.appendChild(s); out.push(s)
        })
        c.replaceWith(frag)
      } else if (c.nodeType === 1) walk(c)
    }
  }
  walk(node)
  node._w = out
  return node
}

function words(node, t, a, b = 1e9, stagger = 0.06) {
  node.style.opacity = span(t, a - 0.3, a) * (1 - span(t, b, b + 0.5))
  node.style.filter = t > b ? `blur(${span(t, b, b + 0.5) * 6}px)` : 'none'
  node._w.forEach((s, i) => {
    const k = span(t, a + i * stagger, a + i * stagger + 0.5)
    s.style.opacity = k
    s.style.transform = `translateY(${(1 - k) * 18}px)`
    s.style.filter = k < 1 ? `blur(${(1 - k) * 6}px)` : 'none'
  })
}

const text = (html, style, cls = 'sub') => split(el(`<div class="${cls}">${html}</div>`, style))

function canvas(left, top, w, h, layer = world) {
  const c = document.createElement('canvas')
  c.width = w * 2; c.height = h * 2
  c.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px`
  layer.appendChild(c)
  const g = c.getContext('2d'); g.scale(2, 2)
  return { c, g, w, h }
}

function camera(x, y, s) {
  world.style.transform = `translate(${800 - x * s}px, ${450 - y * s}px) scale(${s})`
}

// a person lying in bed, drawn in lines; `breath` 0..1 lifts the blanket
function bed(g, x, y, s, breath, glow = 0) {
  g.save(); g.translate(x, y); g.scale(s, s)
  g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'
  g.strokeStyle = C.line; g.fillStyle = C.panel
  g.beginPath(); g.roundRect(-330, 40, 660, 26, 8); g.fill(); g.stroke()           // mattress
  g.beginPath(); g.moveTo(-320, 66); g.lineTo(-320, 140); g.moveTo(320, 66); g.lineTo(320, 140); g.stroke()
  g.fillStyle = '#20262c'
  g.beginPath(); g.ellipse(230, 22, 92, 30, 0, 0, Math.PI * 2); g.fill(); g.stroke()  // pillow
  g.strokeStyle = C.ink; g.fillStyle = '#c9c4b8'
  g.beginPath(); g.arc(205, -10, 46, 0, Math.PI * 2); g.fill()                       // head
  g.fillStyle = '#3a3f45'
  g.beginPath(); g.arc(214, -22, 46, Math.PI * 1.05, Math.PI * 1.95); g.fill()      // hair
  g.strokeStyle = '#4a4e53'; g.lineWidth = 2.5
  g.beginPath(); g.moveTo(184, -6); g.quadraticCurveTo(194, 0, 204, -6); g.stroke()  // closed eye
  g.beginPath(); g.moveTo(186, 16); g.quadraticCurveTo(196, 19, 206, 16); g.stroke() // mouth
  const lift = 10 * breath
  g.fillStyle = '#2b3d4a'; g.strokeStyle = '#3d5566'; g.lineWidth = 3
  g.beginPath(); g.moveTo(-300, 42); g.bezierCurveTo(-240, -30 - lift * 0.4, 40, -40 - lift, 150, 30)
  g.lineTo(160, 44); g.lineTo(-300, 44); g.closePath(); g.fill(); g.stroke()          // blanket
  if (glow > 0) {
    g.strokeStyle = `rgba(95,196,168,${glow})`; g.lineWidth = 4
    g.beginPath(); g.arc(205, -10, 62, 0, Math.PI * 2); g.stroke()
  }
  g.restore()
}

// ---------- scene 1: bedside, no response (0 to 13) ----------
const s1 = canvas(120, 330, 820, 420)
const s1a = text('After a severe brain injury, some people show no response at all.', 'left:120px;top:150px;width:900px', 'head')
const exam = el(`<div class="card" style="padding:28px 32px;width:520px">
  <div class="label" style="margin-bottom:18px">Bedside exam</div>
  ${['Open your eyes', 'Squeeze my hand', 'Look at me'].map(c =>
    `<div class="row" style="display:flex;justify-content:space-between;font-size:28px;padding:12px 0;border-top:1px solid #2c333a">
      <span>${c}</span><span class="dim">no response</span></div>`).join('')}
</div>`, 'left:990px;top:400px')
const examRows = [...exam.querySelectorAll('.row')]
const s1b = text('But are they still in there?', 'left:120px;top:760px', 'head')

// ---------- scene 2: one in four (13 to 23) ----------
const s2big = el('<div class="big">1 in 4</div>', 'left:120px;top:190px')
const s2a = text('people who look completely unresponsive can still follow commands in their head.', 'left:120px;top:420px;width:760px')
const s2b = text('Found with brain scans (fMRI) or brain-wave tests (EEG) in 60 of 241 such patients. Bodien et al., NEJM 2024.', 'left:120px;top:560px;width:760px', 'small')
const dots = canvas(980, 230, 480, 400)

// ---------- scene 3: the chain (23 to 41) ----------
const s3a = text('Following a command is a chain.', 'left:120px;top:140px', 'head')
const NODES = ['Hear', 'Understand', 'Hold in mind', 'Decide', 'Move']
const nodes = NODES.map((n, i) => el(n, `left:${120 + i * 280}px;top:360px`, world, 'node'))
const links = canvas(120, 340, 1400, 140)
const s3b = text('In some patients the brain does every step except the last. A brain scan can see it. A bedside exam can\'t.', 'left:120px;top:540px;width:1300px')
const s3n = text('Doctors call this cognitive motor dissociation.', 'left:120px;top:670px;width:1300px', 'small')
const s3c = text('But sometimes a tiny movement still gets through.', 'left:120px;top:740px;width:1300px')
s3c.querySelectorAll('.wd').forEach(w => w.classList.add('yes'))

// ---------- scene 4: title (41 to 47) ----------
const s4a = el('<div class="big" style="font-size:170px">Stillhere</div>', 'left:0;width:1600px;text-align:center;top:300px')
const s4b = text('A phone app that checks if an unresponsive patient can still follow commands', 'left:0;width:1600px;text-align:center;top:510px')
const s4c = text('For ICU teams and families, in the first days after a severe brain injury', 'left:0;width:1600px;text-align:center;top:580px', 'sub dim')
s4b.style.textAlign = s4c.style.textAlign = 'center'

// ---------- scene 5: the phone (47 to 60) ----------
const s5 = canvas(80, 250, 1440, 420)
const s5a = text('<b>1.</b> A phone at the bedside says “Open your mouth” at random times, and films the face.', 'left:120px;top:130px;width:1360px')
const bubbles = [0, 1, 2].map(() => el('Open your mouth', '', world, 'bubble'))
const s5tl = canvas(120, 700, 1360, 90)
const s5b = text('<b>2.</b> Did the face move right after each command, more than at other times?', 'left:120px;top:800px;width:1400px', 'sub')

// ---------- scene 6: the signal (60 to 80) ----------
const s6a = text('How much one spot of the face moved, over one minute', 'left:120px;top:110px', 'sub')
const sig = canvas(120, 180, 1360, 260)
const s6b = text('Breathing and twitches make it move all the time.', 'left:120px;top:460px;width:1400px', 'sub dim')
const stack = canvas(120, 540, 900, 300)
const s6c = text('<b>3.</b> Stack the seconds after every command. A real response adds up. Random movement cancels out.', 'left:1060px;top:540px;width:460px', 'sub')

// ---------- scene 7: shifted schedules (80 to 92) ----------
const s7a = text(`<b>4.</b> Could it be luck? Score ${data.shifts} fake command timings on the same video.`, 'left:120px;top:120px;width:1360px', 'sub')
const hist = canvas(120, 300, 1360, 380)
const s7p = el('<div class="big" style="font-size:100px">p = 0.002</div>', 'left:120px;top:700px')
const s7b = text(`For the clip at the start, the real timing beat all ${data.shifts} fake ones.`, 'left:680px;top:690px;width:820px', 'sub yes')
const s7c = text('That means: if the face moved for reasons unrelated to the commands, a score this high would come up about 2 times in 1,000.', 'left:680px;top:790px;width:820px', 'small')

// ---------- scene 8: can you see it? (92 to 114) ----------
const s8a = text('Can you see it?', 'left:120px;top:40px', 'head')
const vid = canvas(240, 130, 1120, 630)
const s8tag = el('COMMAND', 'right:262px;top:148px', world, 'tag')
const s8w = text('A voice asks this patient to open their mouth. Watch the face.', 'left:240px;top:790px;width:1240px', 'sub')
const s8q = text('Did you see anything move?', 'left:240px;top:790px;width:1240px', 'sub')
const s8note = el('<div class="small">Drawn scene, not a real person. Movement added by us.</div>', 'left:258px;top:146px', world)
const s8yes = text('Stillhere: <b>yes</b>, it moved.', 'left:240px;top:790px;width:900px', 'sub yes')
const s8leg = text('<span class="cmd">Dashed orange</span>: where we added the movement. <span class="yes">Teal</span>: where Stillhere found it.', 'left:240px;top:858px;width:1240px', 'small')
const s8zoom = text('Again, 4 times bigger and half speed. Watch the eyelid. At real size it moves 0.11% of the picture width.', 'left:240px;top:790px;width:1240px', 'sub')
const s8real = text('A drawn face has sharp edges, so this is easier to spot here than on a real person. In the SeeMe study, a camera found eye opening to command 4.1 days before doctors did.', 'left:100px;top:700px;width:1400px', 'sub')
s8yes.querySelectorAll('.wd').forEach(w => w.classList.add('yes'))
for (const n of [s8w, s8q, s8yes, s8zoom, s8real]) Object.assign(n.style, { background: 'rgba(18,22,26,0.88)', padding: '10px 18px', borderRadius: '10px' })
// in the clip's 640x360 frame: where the movement was added, where the app found it
const ADDED = [444, 150], FOUND = [422, 133]

// ---------- scene 9: results (114 to 130) ----------
const s9a = text('Tested on 275 real one-minute videos where nobody responds', 'left:120px;top:110px;width:1360px', 'head')
const s9src = el('<div class="small">Real videos of babies (AIR-400) with made-up command timings. Tuned on 5 babies, tested on 5 others. 540 runs.</div>', 'left:120px;top:250px', world)
const bars = canvas(120, 320, 1360, 520)

// ---------- scene 10: end (130 to 140) ----------
const s10a = text('Not tested on patients yet.', 'left:120px;top:210px', 'head')
const s10b = text('Next: a neuro ICU, next to the standard bedside exam, with consent.', 'left:120px;top:310px;width:1300px')
const s10c = el(`<div class="sub mono" style="line-height:1.8"><span class="yes">stillhere-eta.vercel.app</span><br>github.com/qwelpl/stillhere</div>`, 'left:120px;top:470px')
const s10d = el(`<div class="small">Drawn scenes only, no real patients. Built with help from Claude, an AI assistant.<br>Person detection with MediaPipe. Benchmark videos from AIR-400. Music made in code.</div>`, 'left:120px;top:700px', world)
const black = el('', 'left:0;top:0;width:1600px;height:900px;background:#000;opacity:0', hud)

function drawDots(t) {
  const { g, w, h } = dots
  g.clearRect(0, 0, w, h)
  for (let i = 0; i < 20; i++) {
    const cx = 48 + (i % 5) * 96, cy = 50 + Math.floor(i / 5) * 100
    const k = pop(t, 14 + i * 0.06, 0.5)
    const lit = [3, 6, 12, 17, 9].includes(i)
    const on = lit ? span(t, 16.5, 17.3) : 0
    g.globalAlpha = clamp(k)
    g.fillStyle = on > 0 ? `rgba(95,196,168,${0.25 + 0.75 * on})` : '#2c333a'
    g.beginPath(); g.arc(cx, cy - 14, 14 * k, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.roundRect(cx - 20 * k, cy + 6, 40 * k, 30 * k, 12); g.fill()
  }
  g.globalAlpha = 1
}

function drawChain(t) {
  const { g, w, h } = links
  g.clearRect(0, 0, w, h)
  const pulse = lin(t, 27, 32) * 4          // 0..4 across the four links
  for (let i = 0; i < 4; i++) {
    const x0 = 210 + i * 280, x1 = 280 + i * 280, y = 66
    const k = span(t, 25 + i * 0.4, 25.6 + i * 0.4)
    g.strokeStyle = C.line; g.lineWidth = 4
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (x1 - x0) * k, y); g.stroke()
    const f = clamp(pulse - i)
    if (f > 0) {
      g.strokeStyle = i === 3 ? `rgba(95,196,168,${0.9 - 0.6 * clamp((t - 32) / 1.2)})` : C.yes
      if (i === 3) g.setLineDash([6, 8])
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (x1 - x0) * f, y); g.stroke()
      g.setLineDash([])
    }
  }
  nodes.forEach((n, i) => {
    show(n, t, 24.5 + i * 0.4, 40.3, 18)
    const reached = pulse >= i - 0.02 && t >= 27
    if (i < 4) {
      n.style.borderColor = reached ? C.yes : C.line
      n.style.color = reached ? C.yes : C.ink
    } else {
      // the last step: reached, then fades out to almost nothing
      const fade = span(t, 32, 33.5)
      n.style.borderColor = fade > 0 ? '#3a4048' : C.line
      n.style.borderStyle = fade > 0.5 ? 'dashed' : 'solid'
      n.style.color = `rgba(231,228,220,${1 - 0.7 * fade})`
      if (t > 37.5) {
        const k = span(t, 37.5, 38.2)
        n.style.borderColor = `rgba(95,196,168,${k})`
        n.style.color = k > 0.5 ? C.yes : n.style.color
        n.style.transform += ` translateX(${Math.sin(t * 40) * 1.2 * k}px)`
      }
    }
  })
}

function drawPhoneScene(t) {
  const { g, w, h } = s5
  g.clearRect(0, 0, w, h)
  bed(g, 980, 230, 0.95, 0.5 + 0.5 * Math.sin(t * 1.5))
  const k = span(t, 47.5, 48.5)
  g.globalAlpha = k
  g.save(); g.translate(260, 180)
  g.strokeStyle = C.ink; g.lineWidth = 4; g.fillStyle = '#0d1013'
  g.beginPath(); g.roundRect(-70, -140, 140, 260, 22); g.fill(); g.stroke()   // phone
  g.fillStyle = C.yes; g.beginPath(); g.arc(0, -112, 7, 0, Math.PI * 2); g.fill()
  g.strokeStyle = C.line; g.beginPath(); g.moveTo(-40, 120); g.lineTo(-60, 200); g.moveTo(40, 120); g.lineTo(60, 200); g.stroke()
  // the camera's view cone toward the face
  const grad = g.createLinearGradient(0, 0, 900, 0)
  grad.addColorStop(0, 'rgba(95,196,168,0.18)'); grad.addColorStop(1, 'rgba(95,196,168,0)')
  g.fillStyle = grad
  g.beginPath(); g.moveTo(10, -112); g.lineTo(970, -180); g.lineTo(970, 40); g.closePath(); g.fill()
  g.restore()
  g.globalAlpha = 1
  // the timeline of commands, irregular gaps
  const tl = s5tl.g
  tl.clearRect(0, 0, s5tl.w, s5tl.h)
  const run = lin(t, 49, 58)
  tl.strokeStyle = C.line; tl.lineWidth = 3
  tl.beginPath(); tl.moveTo(0, 40); tl.lineTo(s5tl.w, 40); tl.stroke()
  const at = [0.2, 0.43, 0.6, 0.83]
  tl.fillStyle = C.cmd
  at.forEach(a => { if (run > a) { tl.fillRect(a * s5tl.w, 22, 46, 36) } })
  tl.fillStyle = C.ink; tl.fillRect(run * s5tl.w, 10, 3, 60)
  tl.fillStyle = C.dim; tl.font = '18px ui-monospace, Menlo'
  tl.fillText('20 s quiet', 6, 84)
  bubbles.forEach((b, i) => {
    const a = 49 + at[i] * 9
    b.style.left = '380px'; b.style.top = `${300 - i * 0}px`
    const v = pop(t, a, 0.5) * (1 - span(t, a + 1.6, a + 2.1))
    b.style.opacity = clamp(v)
    b.style.transform = `scale(${0.6 + 0.4 * clamp(v)})`
  })
}

function drawSignal(t) {
  const { g, w, h } = sig
  g.clearRect(0, 0, w, h)
  const T = data.ts[data.ts.length - 1]
  const x = s => (s / T) * w
  const max = Math.max(...data.mag) * 1.05
  const y = v => h - 16 - (v / max) * (h - 32)
  const k = lin(t, 61, 66.5)
  g.fillStyle = 'rgba(227,166,59,0.16)'
  data.cmds.forEach(([a, b]) => { if (a / T < k) g.fillRect(x(a), 0, x(b + 3) - x(a), h) })
  g.fillStyle = C.cmd
  data.cmds.forEach(([a, b]) => { if (a / T < k) g.fillRect(x(a), 0, x(b) - x(a), 6) })
  g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath()
  let started = false
  data.ts.forEach((s, i) => {
    if (s / T > k) return
    const px = x(s), py = y(data.mag[i])
    started ? g.lineTo(px, py) : (g.moveTo(px, py), started = true)
  })
  g.stroke()
  g.fillStyle = C.dim; g.font = '16px ui-monospace, Menlo'
  g.fillText('0 s', 0, h); g.fillText(`${Math.round(T)} s`, w - 40, h)
  // stacked, aligned on each command
  const st = stack.g
  st.clearRect(0, 0, stack.w, stack.h)
  const n = data.traces[0].length
  const all = data.traces.flat()
  const lo = Math.min(...all), hi = Math.max(...all)
  const sx = j => 60 + (j / (n - 1)) * (stack.w - 80)
  const sy = v => stack.h - 30 - ((v - lo) / (hi - lo)) * (stack.h - 60)
  const zero = sx(-data.span[0])
  if (t > 67) {
    st.globalAlpha = span(t, 67, 67.6)
    st.fillStyle = 'rgba(95,196,168,0.08)'; st.fillRect(zero, 0, sx(-data.span[0] + 3 * data.fps) - zero, stack.h - 24)
    st.strokeStyle = C.cmd; st.lineWidth = 2; st.beginPath(); st.moveTo(zero, 0); st.lineTo(zero, stack.h - 24); st.stroke()
    st.fillStyle = C.cmd; st.font = '16px ui-monospace, Menlo'; st.fillText('command ends', zero + 6, 16)
    st.fillStyle = C.dim; st.fillText('−2 s', 56, stack.h - 6); st.fillText('+5 s', stack.w - 56, stack.h - 6)
    st.globalAlpha = 1
  }
  data.traces.forEach((tr, i) => {
    const a = 67.8 + i * 0.7
    const kk = span(t, a, a + 0.8)
    if (kk <= 0) return
    st.strokeStyle = `rgba(141,148,155,${0.75 * kk})`; st.lineWidth = 1.6
    st.beginPath()
    tr.forEach((v, j) => { const px = sx(j), py = sy(v) - (1 - kk) * 40; j ? st.lineTo(px, py) : st.moveTo(px, py) })
    st.stroke()
  })
  const ka = lin(t, 72.5, 75)
  if (ka > 0) {
    st.strokeStyle = C.yes; st.lineWidth = 4; st.beginPath()
    for (let j = 0; j < n * ka; j++) {
      const v = data.traces.reduce((s, tr) => s + tr[j], 0) / data.traces.length
      j ? st.lineTo(sx(j), sy(v)) : st.moveTo(sx(j), sy(v))
    }
    st.stroke()
  }
}

function drawHist(t) {
  const { g, w, h } = hist
  g.clearRect(0, 0, w, h)
  const vals = data.nullMax
  const top = Math.max(data.zmax, vals[vals.length - 1]) * 1.08
  const bins = 46, counts = new Array(bins).fill(0)
  const shown = Math.floor(vals.length * lin(t, 81.5, 86))
  // fill in shuffled order so the histogram grows evenly
  for (let i = 0; i < shown; i++) {
    const v = vals[(i * 7919) % vals.length]
    counts[Math.min(bins - 1, Math.floor((v / top) * bins))]++
  }
  const cmax = Math.max(8, ...counts)
  const bw = w / bins
  g.fillStyle = '#4a525a'
  counts.forEach((c, i) => { const bh = (c / cmax) * (h - 60); g.fillRect(i * bw + 2, h - 30 - bh, bw - 4, bh) })
  g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(0, h - 29); g.lineTo(w, h - 29); g.stroke()
  g.fillStyle = C.dim; g.font = '18px ui-monospace, Menlo'
  g.fillText('how many fake timings got each score', 0, h - 4)
  const crit = (data.crit / top) * w
  if (t > 86) {
    g.globalAlpha = span(t, 86, 86.6)
    g.setLineDash([6, 6]); g.strokeStyle = C.dim; g.beginPath(); g.moveTo(crit, 20); g.lineTo(crit, h - 30); g.stroke(); g.setLineDash([])
    g.fillText('5% cutoff', crit + 8, 40)
    g.globalAlpha = 1
  }
  const kr = span(t, 86.8, 88)
  if (kr > 0) {
    const xr = (data.zmax / top) * w
    g.strokeStyle = C.yes; g.lineWidth = 6
    g.beginPath(); g.moveTo(xr, h - 30); g.lineTo(xr, h - 30 - kr * (h - 50)); g.stroke()
    g.fillStyle = C.yes; g.font = '600 22px -apple-system, sans-serif'
    g.fillText('the real timing', Math.min(xr - 170, w - 180), 24)
  }
}

let lastSeek = -1
async function frameAt(s) {
  if (Math.abs(s - lastSeek) < 1e-4) return
  lastSeek = s
  await new Promise(r => { clip.onseeked = r; clip.currentTime = s })
}

async function drawVideo(t) {
  // 92.5..99.5 plays 12..19 s; 105..113 replays 13.8..17.8 at half speed
  let s = 12
  if (t < 99.5) s = 12 + Math.max(0, t - 92.5)
  else if (t < 105) s = 19
  else s = 13.8 + Math.min(8, t - 105) / 2
  await frameAt(s)
  const { g, w, h } = vid
  const k = span(t, 92.2, 93)
  g.clearRect(0, 0, w, h)
  g.globalAlpha = k
  g.drawImage(clip, 0, 0, w, h)
  g.globalAlpha = 1
  const cmd = data.cmds.some(([a, b]) => s >= a && s <= b + 0.3)
  s8tag.style.opacity = cmd && k > 0.5 && t < 113.6 ? 1 : 0
  // circles, in the clip's 640x360 frame scaled to the canvas
  const sc = w / 640
  const kc = span(t, 102, 102.6) * (1 - span(t, 113.4, 113.9))
  if (kc > 0) {
    g.lineWidth = 4 / zoomScale(t)
    g.setLineDash([14 / zoomScale(t), 10 / zoomScale(t)]); g.strokeStyle = `rgba(227,166,59,${kc})`
    g.beginPath(); g.arc(ADDED[0] * sc, ADDED[1] * sc, 52 * kc, 0, Math.PI * 2); g.stroke()
    g.setLineDash([]); g.strokeStyle = `rgba(95,196,168,${kc})`
    g.beginPath(); g.arc(FOUND[0] * sc, FOUND[1] * sc, 44 * kc, 0, Math.PI * 2); g.stroke()
  }
}

const zoomScale = t => 1 + 3 * span(t, 104, 105.2) * (1 - span(t, 113.2, 114))


function drawBars(t) {
  const { g, w, h } = bars
  g.clearRect(0, 0, w, h)
  const group = (t0, t1, title, rows, note, y0) => {
    const k = span(t, t0, t0 + 0.6) * (1 - span(t, t1, t1 + 0.5))
    if (k <= 0) return
    g.globalAlpha = k
    g.fillStyle = C.ink; g.font = '600 40px -apple-system, sans-serif'; g.fillText(title, 0, y0)
    rows.forEach(([name, v, col], i) => {
      const y = y0 + 40 + i * 92
      const grow = span(t, t0 + 0.5 + i * 0.35, t0 + 1.6 + i * 0.35)
      g.fillStyle = C.ink; g.font = '30px -apple-system, sans-serif'; g.fillText(name, 0, y + 42)
      g.fillStyle = col; g.fillRect(480, y + 10, (v / 100) * 760 * grow, 46)
      g.font = '600 40px -apple-system, sans-serif'
      g.fillText((v * grow).toFixed(1) + '%', 492 + (v / 100) * 760 * grow, y + 48)
    })
    g.fillStyle = C.dim; g.font = '24px -apple-system, sans-serif'; g.fillText(note, 0, y0 + 40 + rows.length * 92 + 24)
    g.globalAlpha = 1
  }
  group(114.6, 119.6, 'False alarms: said "yes" when nobody responded', [
    ['Stillhere', 5.0, C.yes], ['Scoring like human raters', 11.9, C.cmd], ['Simple test, busiest spot', 78.0, C.bad]], 'Lower is better. Stillhere aims for 5% and stays there. Exact methods: automated rater rule, t test at the best spot.', 40)
  group(120.2, 124.8, 'Tiny movements caught', [
    ['Stillhere', 66.7, C.yes], ['Scoring like human raters', 17.0, C.cmd]], 'Higher is better. A half-pixel movement, 0.16% of the picture. Rater rule tuned so false alarms match (6.3% vs 5.0%).', 40)
  group(125.4, 129.6, 'False alarms when someone else moves after each command', [
    ['Watching the whole picture', 80.4, C.bad], ['Watching only the patient', 6.7, C.yes]], 'Lower is better. A person detector picks out the patient. 270 runs each.', 40)
}

window.LENGTH = LENGTH
window.render = async T => {
  const t = sceneAt(T)
  // scene 1
  const { g, w, h } = s1
  g.clearRect(0, 0, w, h)
  g.globalAlpha = span(t, 0.2, 1.4) * (1 - span(t, 12.4, 12.9))
  bed(g, 400, 200, 1, 0.5 + 0.5 * Math.sin(t * 1.5))
  g.globalAlpha = 1
  words(s1a, t, 1.2, 12.4)
  show(exam, t, 4.2, 12.4)
  examRows.forEach((r, i) => { r.style.opacity = span(t, 4.8 + i * 1.1, 5.3 + i * 1.1) })
  words(s1b, t, 9.2, 12.4, 0.09)
  // scene 2
  show(s2big, t, 13.4, 22.5)
  s2big.style.transform += ` scale(${0.85 + 0.15 * pop(t, 13.4, 0.9)})`
  words(s2a, t, 14.4, 22.5)
  words(s2b, t, 16.6, 22.5, 0.03)
  dots.c.style.opacity = 1 - span(t, 22.5, 23)
  if (t > 13 && t < 23.2) drawDots(t)
  // scene 3
  words(s3a, t, 23.3, 40.3)
  links.c.style.opacity = 1 - span(t, 40.3, 40.8)
  if (t > 23 && t < 41) drawChain(t)
  else nodes.forEach(n => (n.style.opacity = 0))
  words(s3b, t, 33.2, 40.3, 0.05)
  words(s3n, t, 35.6, 40.3, 0.04)
  words(s3c, t, 37.2, 40.3, 0.06)
  // scene 4
  show(s4a, t, 41.3, 46.4, 30)
  words(s4b, t, 42.3, 46.4, 0.04)
  words(s4c, t, 43.6, 46.4, 0.04)
  // scene 5
  s5.c.style.opacity = s5tl.c.style.opacity = span(t, 47, 47.6) * (1 - span(t, 59.4, 59.9))
  if (t > 46.8 && t < 60.2) drawPhoneScene(t)
  else bubbles.forEach(b => (b.style.opacity = 0))
  words(s5a, t, 47.4, 59.4, 0.05)
  words(s5b, t, 55.2, 59.4, 0.05)
  // scene 6
  words(s6a, t, 60.3, 79.4)
  sig.c.style.opacity = stack.c.style.opacity = 1 - span(t, 79.4, 79.9)
  if (t > 60 && t < 80.2) drawSignal(t)
  words(s6b, t, 63.5, 79.4, 0.05)
  words(s6c, t, 70.2, 79.4, 0.05)
  // scene 7
  words(s7a, t, 80.3, 91.4, 0.04)
  hist.c.style.opacity = t > 80 && t < 91.95 ? 1 - span(t, 91.4, 91.9) : 0
  if (t > 80 && t < 92.2) drawHist(t)
  show(s7p, t, 88.2, 91.4, 30)
  words(s7b, t, 88.8, 91.4, 0.03)
  words(s7c, T, at(90.8) + 0.2, at(90.8) + 4.4, 0.03)
  // scene 8
  words(s8a, t, 92, 113.6)
  vid.c.style.opacity = t > 91.95 && t < 114.2 ? 1 - span(t, 113.6, 114.1) : 0
  if (t > 91.95 && t < 114.2) await drawVideo(t)
  else s8tag.style.opacity = 0
  show(s8note, t, 93, 113.6, 8)
  words(s8w, T, at(92.9) + 0.1, at(98.8), 0.04)
  words(s8q, t, 99.6, 101.8, 0.05)
  words(s8yes, t, 102.2, 104.4, 0.07)
  words(s8leg, T, at(102.6), at(104.2) + 2.9, 0.03)
  words(s8zoom, t, 105.2, 112.4, 0.05)
  words(s8real, T, at(113) - 0.3, at(113) + 5.1, 0.04)
  // the zoom: scale the clip canvas around the added movement
  const z = zoomScale(t)
  const sc = 1120 / 640
  const fx = 240 + ADDED[0] * sc, fy = 130 + ADDED[1] * sc
  vid.c.style.transformOrigin = `${fx - 240}px ${fy - 130}px`
  vid.c.style.transform = `translate(${(800 - fx) * (z - 1) / 3}px, ${(450 - fy) * (z - 1) / 3}px) scale(${z})`
  // scene 9
  words(s9a, t, 114.2, 129.6, 0.04)
  show(s9src, t, 115, 129.6, 8)
  bars.c.style.opacity = 1
  if (t > 114 && t < 130.2) drawBars(t)
  else bars.g.clearRect(0, 0, bars.w, bars.h)
  // scene 10
  words(s10a, t, 130.3, 1e9)
  words(s10b, t, 131.3, 1e9, 0.05)
  show(s10c, t, 133, 1e9)
  show(s10d, t, 134.5, 1e9, 8)
  black.style.opacity = span(t, 139, 140)
  camera(800, 450, 1 + 0.02 * Math.sin(t / 9))
}

window.ready = new Promise(r => {
  if (clip.readyState >= 2) r()
  else clip.addEventListener('loadeddata', r, { once: true })
}).then(() => document.fonts.ready)
