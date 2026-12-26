// decode, and the synthetic "response" used for sensitivity
import { spawn } from 'node:child_process'

export const W0 = 320, H0 = 180, FPS = 10

export function decode(file) {
  return new Promise((res, rej) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-threads', '1', '-i', file, '-vf', `scale=${W0}:${H0}`, '-r', String(FPS), '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])
    const chunks = []
    ff.stdout.on('data', d => chunks.push(d))
    ff.on('close', c => {
      if (c) return rej(new Error('ffmpeg ' + c))
      const buf = Buffer.concat(chunks), size = W0 * H0, out = []
      for (let o = 0; o + size <= buf.length; o += size) out.push(new Uint8Array(buf.subarray(o, o + size)))
      res(out)
    })
  })
}

// raised-cosine up, hold, down: about the shape of a deliberate small movement
export function bump(t) {
  const up = 0.3, hold = 0.8, down = 0.4
  if (t < 0 || t > up + hold + down) return 0
  if (t < up) return 0.5 - 0.5 * Math.cos(Math.PI * t / up)
  if (t < up + hold) return 1
  return 0.5 + 0.5 * Math.cos(Math.PI * (t - up - hold) / down)
}

// warp a gaussian patch by amp px (at 320 wide) along dir on responding trials
export function inject(frames, cmds, amp, rand, W = W0, H = H0, at = null) {
  const sig = 9
  // put it somewhere with texture (an edge, a fold, a hairline), the way a
  // lip or lid edge would be. On flat blanket a warp changes nothing and
  // nobody, human or tracker, could see it.
  let cx = 0, cy = 0, bestE = -1
  const f0 = frames[0]
  for (let k = 0; k < (at ? 0 : 24); k++) {
    const x = Math.round(W * (0.2 + 0.6 * rand())), y = Math.round(H * (0.2 + 0.6 * rand()))
    let e = 0
    for (let v = y - sig; v <= y + sig; v++) for (let u = x - sig; u <= x + sig; u++) {
      const i = v * W + u
      e += (f0[i + 1] - f0[i - 1]) ** 2 + (f0[i + W] - f0[i - W]) ** 2
    }
    if (e > bestE) { bestE = e; cx = x; cy = y }
  }
  if (at) [cx, cy] = at
  const th = rand() * 2 * Math.PI, ux = Math.cos(th), uy = Math.sin(th)
  const onsets = cmds.filter(() => rand() < 0.7).map(c => c.end + 0.4 + rand() * 0.8)
  const R = Math.ceil(3 * sig)
  const x0 = Math.max(1, Math.floor(cx - R)), x1 = Math.min(W - 2, Math.ceil(cx + R))
  const y0 = Math.max(1, Math.floor(cy - R)), y1 = Math.min(H - 2, Math.ceil(cy + R))
  const out = frames.map((f, i) => {
    const t = i / FPS
    let a = 0
    for (const o of onsets) a = Math.max(a, bump(t - o))
    if (!a || !amp) return f
    const g = Uint8Array.from(f)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = amp * a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sig * sig))
      const sx = x - k * ux, sy = y - k * uy
      const xi = Math.floor(sx), yi = Math.floor(sy), ax = sx - xi, ay = sy - yi
      const j = yi * W + xi
      g[y * W + x] = Math.round((f[j] * (1 - ax) + f[j + 1] * ax) * (1 - ay) + (f[j + W] * (1 - ax) + f[j + W + 1] * ax) * ay)
    }
    return g
  })
  out.center = [cx, cy]
  out.onsets = onsets
  return out
}

