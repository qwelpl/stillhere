const C = { cmd: '#e3a63b', yes: '#5fc4a8', ink: '#e7e4dc', dim: '#8d949b', line: '#2c333a' }

function fit(cv, h) {
  const dpr = window.devicePixelRatio || 1
  const w = cv.clientWidth || 600
  h = h ?? (cv.clientHeight || +cv.getAttribute('height') || 150)
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
  const g = cv.getContext('2d')
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  return [g, w, h]
}

export function drawTimeline(cv, r, total, now) {
  const [g, w, h] = fit(cv, 44)
  const x = t => (t / total) * w
  g.fillStyle = '#20262c'
  g.fillRect(0, 0, x(r.cmds[0].start), h)
  // live motion (95th percentile block) so the person running it can see
  // if the room is quiet enough
  const E = r.energy
  if (E.length > 1) {
    let mx = 0.5
    for (const [, e] of E) mx = Math.max(mx, e)
    g.strokeStyle = C.dim
    g.lineWidth = 1
    g.beginPath()
    E.forEach(([t, e], i) => { const y = h - 4 - (e / mx) * (h - 12); i ? g.lineTo(x(t), y) : g.moveTo(x(t), y) })
    g.stroke()
  }
  for (const c of r.cmds) {
    g.fillStyle = c.fired ? C.cmd : '#5a4a2a'
    g.fillRect(x(c.start), 0, Math.max(2, x(1.5)), 8)
  }
  g.fillStyle = C.ink
  g.fillRect(x(now), 0, 1.5, h)
}

export function drawHeat(cv, snap, res, mf) {
  const ar = snap.height / snap.width
  const w0 = cv.clientWidth || 360
  const [g, w, h] = fit(cv, Math.round(w0 * ar))
  g.globalAlpha = 0.55
  g.drawImage(snap, 0, 0, w, h)
  g.globalAlpha = 1
  const { gx, gy, bs } = mf
  const sx = w / mf.w, sy = h / mf.h
  if (res.box) {
    // what was left out of the test, greyed
    g.fillStyle = 'rgba(12,14,16,0.55)'
    for (let b = 0; b < gx * gy; b++) if (!res.mask[b]) g.fillRect((b % gx) * bs * sx, Math.floor(b / gx) * bs * sy, bs * sx, bs * sy)
    const { x, y, w: bw, h: bh } = res.box
    g.strokeStyle = C.ink
    g.lineWidth = 1
    g.setLineDash([6, 4])
    g.strokeRect(x * w, y * h, bw * w, bh * h)
    g.setLineDash([])
  }
  for (let b = 0; b < gx * gy; b++) {
    const z = res.z[b]
    if (z < 0.35 || (res.mask && !res.mask[b])) continue
    const x0 = (b % gx) * bs * sx, y0 = Math.floor(b / gx) * bs * sy
    g.fillStyle = `rgba(95,196,168,${Math.min(0.75, z * 0.5)})`
    g.fillRect(x0, y0, bs * sx, bs * sy)
    if (z >= 1) {
      g.strokeStyle = C.yes
      g.lineWidth = 1.5
      g.strokeRect(x0 + 0.75, y0 + 0.75, bs * sx - 1.5, bs * sy - 1.5)
    }
  }
  const b = res.best
  g.strokeStyle = C.ink
  g.setLineDash([3, 3])
  g.strokeRect((b % gx) * bs * sx - 3, Math.floor(b / gx) * bs * sy - 3, bs * sx + 6, bs * sy + 6)
  g.setLineDash([])
}

export function drawNull(cv, res) {
  const [g, w, h] = fit(cv, 190)
  const v = res.nullMax
  const hi = Math.max(v[v.length - 1], res.zmax) * 1.05
  const lo = Math.min(0, v[0])
  const nbin = 40
  const bins = new Array(nbin).fill(0)
  for (const x of v) bins[Math.min(nbin - 1, Math.floor((x - lo) / (hi - lo) * nbin))]++
  const top = Math.max(...bins)
  const pad = 18
  const X = x => (x - lo) / (hi - lo) * w
  g.fillStyle = '#3a434b'
  bins.forEach((c, i) => {
    const bh = (c / top) * (h - pad - 10)
    g.fillRect(i * w / nbin + 1, h - pad - bh, w / nbin - 2, bh)
  })
  g.strokeStyle = C.dim
  g.setLineDash([4, 3])
  g.beginPath(); g.moveTo(X(res.crit), 6); g.lineTo(X(res.crit), h - pad); g.stroke()
  g.setLineDash([])
  g.strokeStyle = res.p < 0.05 ? C.yes : C.ink
  g.lineWidth = 2
  g.beginPath(); g.moveTo(X(res.zmax), 0); g.lineTo(X(res.zmax), h - pad); g.stroke()
  g.fillStyle = C.dim
  g.font = '11px ui-monospace, Menlo, monospace'
  g.fillText('shifted schedules', 4, h - 4)
  g.textAlign = 'right'
  g.fillText('real', Math.min(w - 2, X(res.zmax) - 4), 12)
}

export function drawTraces(cv, res) {
  const [g, w, h] = fit(cv, 180)
  const { traces, span, fps } = res
  const n = traces[0].length
  let mx = 0.05
  for (const t of traces) for (const v of t) mx = Math.max(mx, Math.abs(v))
  const X = j => (j / (n - 1)) * w
  const Y = v => h / 2 - (v / mx) * (h / 2 - 8)
  const z0 = -span[0]
  // scored window: 0.3 to 3 s after the command ended
  g.fillStyle = 'rgba(227,166,59,0.10)'
  g.fillRect(X(z0 + 0.3 * fps), 0, X(2.7 * fps) - X(0), h)
  g.strokeStyle = C.cmd
  g.beginPath(); g.moveTo(X(z0), 0); g.lineTo(X(z0), h); g.stroke()
  g.strokeStyle = C.line
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke()
  g.lineWidth = 1
  g.strokeStyle = 'rgba(231,228,220,0.35)'
  for (const t of traces) {
    g.beginPath()
    t.forEach((v, j) => j ? g.lineTo(X(j), Y(v)) : g.moveTo(X(j), Y(v)))
    g.stroke()
  }
  g.lineWidth = 2
  g.strokeStyle = res.p < 0.05 ? C.yes : C.ink
  g.beginPath()
  for (let j = 0; j < n; j++) {
    let s = 0
    for (const t of traces) s += t[j]
    const y = Y(s / traces.length)
    j ? g.lineTo(X(j), y) : g.moveTo(X(j), y)
  }
  g.stroke()
  g.fillStyle = C.dim
  g.font = '11px ui-monospace, Menlo, monospace'
  g.fillText('-2 s', 3, h - 4)
  g.fillText('command', X(z0) + 4, 12)
  g.textAlign = 'right'
  g.fillText('+5 s', w - 3, h - 4)
}
