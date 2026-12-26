const $ = id => document.getElementById(id)
let clips = null, at = 0, answers = [], ready = false, last = null

const DRAWN = 'A computer-drawn scene, not a real person, filmed like a night camera. It has breathing under the blanket, a little camera shake, sensor noise and a few twitches at random times. In some clips a small patch of the face was made to move a little after some of the commands, the way a lip or a lid would. Watch, then say whether they "responded". Then see what the app said.'

export async function initEye() {
  if (ready) return
  ready = true
  // demo/ holds the AIR-400 infant clips and only exists on a machine with the
  // dataset; samples/ is drawn and is what the public site shows
  for (const url of ['demo/clips.json', 'samples/clips.json']) {
    try {
      const data = await (await fetch(url)).json()
      clips = (data.clips || data).map(c => ({ ...c, dir: url.split('/')[0] }))
      if (data.kind === 'drawn') $('eyelede').textContent = DRAWN
      break
    } catch { }
  }
  if (!clips) {
    $('eyestat').textContent = 'No example clips found.'
    $('play').disabled = true
    return
  }
  status()
}

function status() {
  if (at >= clips.length) {
    const you = answers.filter(a => a.you === a.truth).length
    const app = answers.filter(a => a.app === a.truth).length
    $('eyestat').textContent = `Done. You got ${you} of ${answers.length} right, the app got ${app}. The app's "yes" also comes with a false-alarm rate it can state; a person's doesn't.`
    $('play').disabled = true
    return
  }
  $('eyestat').textContent = `Clip ${at + 1} of ${clips.length}. The orange tag marks each command (in a real test it's spoken).`
  $('play').disabled = false
}

const clip = $('clip'), zoom = $('zoom')
let tick = 0, replaying = false

function marks(c) {
  const put = (el, p) => {
    el.hidden = !p
    if (p) { el.style.left = p[0] * 100 + '%'; el.style.top = p[1] * 100 + '%' }
  }
  put($('markTrue'), c && c.at)
  put($('markApp'), c && c.p < 0.05 && c.best)
}

function unzoom() {
  zoom.style.transform = ''
  clip.playbackRate = 1
  replaying = false
}

$('play').onclick = () => {
  const c = clips[at]
  unzoom()
  marks(null)
  $('mag').hidden = true
  clip.src = c.dir + '/' + c.file
  clip.currentTime = 0
  clip.play()
  $('play').disabled = true
  $('yes').disabled = $('no').disabled = true
  cancelAnimationFrame(tick)
  const step = () => {
    const t = clip.currentTime
    $('cue').hidden = !c.cmds.some(([a, b]) => t >= a && t <= b + 0.3)
    if (!clip.ended) tick = requestAnimationFrame(step)
  }
  step()
}
clip.onended = () => {
  $('cue').hidden = true
  if (replaying) return
  $('yes').disabled = $('no').disabled = false
}

// four times bigger, half speed, around the first added movement (or the
// spot the app picked when nothing was added)
$('mag').onclick = () => {
  const c = last
  const p = c.at || c.best
  const t0 = c.onsets && c.onsets.length ? c.onsets[0] - 1 : c.cmds[0][1] - 0.5
  zoom.style.transformOrigin = `${p[0] * 100}% ${p[1] * 100}%`
  zoom.style.transform = 'scale(4)'
  replaying = true
  clip.currentTime = Math.max(0, t0)
  clip.playbackRate = 0.5
  clip.play()
  cancelAnimationFrame(tick)
  const step = () => {
    $('cue').hidden = !c.cmds.some(([a, b]) => clip.currentTime >= a && clip.currentTime <= b + 0.3)
    if (clip.currentTime > t0 + 4 || clip.ended) { clip.pause(); $('cue').hidden = true; setTimeout(unzoom, 400); return }
    tick = requestAnimationFrame(step)
  }
  step()
}

function answer(you) {
  const c = clips[at]
  const truth = c.amp > 0, app = c.p < 0.05
  answers.push({ you, truth, app })
  const row = document.createElement('tr')
  const mark = (v, ok) => `<span class="${ok ? 'ok' : 'miss'}">${v ? 'yes' : 'no'}</span>`
  row.innerHTML = `<td>${at + 1}</td><td>${c.amp ? (c.amp / 320 * 100).toFixed(2) + '% of width' : 'nothing'}</td>` +
    `<td>${mark(you, you === truth)}</td><td>${mark(app, app === truth)}</td><td>${c.p.toFixed(3)}</td>`
  $('score').querySelector('tbody').append(row)
  $('score').hidden = false
  $('yes').disabled = $('no').disabled = true
  last = c
  if (c.dir === 'samples') {
    marks(c)
    $('mag').hidden = !(c.at || app)
  }
  at++
  status()
  if (c.dir === 'samples' && (c.at || app)) {
    const where = [c.at && 'dashed orange: where the movement was added', app && 'green: where the app found it'].filter(Boolean).join(', ')
    $('eyestat').textContent += ` Circles on the last clip, ${where}.`
  }
}
$('yes').onclick = () => answer(true)
$('no').onclick = () => answer(false)
