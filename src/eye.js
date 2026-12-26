const $ = id => document.getElementById(id)
let clips = null, at = 0, answers = [], ready = false

export async function initEye() {
  if (ready) return
  ready = true
  try {
    clips = await (await fetch('demo/clips.json')).json()
  } catch {
    $('eyestat').textContent = 'This tab plays real baby monitor clips from the AIR-400 research dataset, which is shared for non-commercial research only, so the clips are not posted online. With the dataset in data/air400, node bench/clips.mjs rebuilds them. The Test tab works without them.'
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

const clip = $('clip')
let tick = 0
$('play').onclick = () => {
  const c = clips[at]
  clip.src = 'demo/' + c.file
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
  $('yes').disabled = $('no').disabled = false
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
  at++
  status()
}
$('yes').onclick = () => answer(true)
$('no').onclick = () => answer(false)
