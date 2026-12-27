// Block-wise motion field from small grayscale frames.
// Each block gets a Lucas-Kanade displacement between the current frame and
// the one `lag` seconds back, after the whole-picture shift (camera, bed,
// head drift) has been taken out. What's left is local deformation: a lip
// pulling, a lid lifting, a finger curling.

export class MotionField {
  constructor(w, h, opts = {}) {
    this.w = w; this.h = h
    this.lag = opts.lag ?? 1.0
    const bs = opts.block || 8
    this.gx = Math.floor(w / bs); this.gy = Math.floor(h / bs)
    this.bs = bs
    this.rigid = !!opts.rigid
    this.hist = []
    this.ts = []
    this.vx = []    // per frame: Float32Array(nb), local displacement in px
    this.vy = []
    this.mag = []
    this.cam = []   // per frame: whole-picture shift in px against the lagged frame
    this.lum = []
  }

  get nb() { return this.gx * this.gy }

  push(gray, t) {
    const { w, h } = this
    let s = 0
    for (let i = 0; i < gray.length; i += 7) s += gray[i]
    s /= Math.ceil(gray.length / 7)
    this.hist.push({ t, g: Float32Array.from(gray) })
    while (this.hist.length > 2 && t - this.hist[1].t >= this.lag) this.hist.shift()
    const ref = this.hist[0]
    if (this.hist.length < 2 || t - ref.t < this.lag * 0.7) return false

    let prev = ref.g
    // auto exposure: match brightness so a gain step isn't read as motion
    let s0 = 0
    for (let i = 0; i < prev.length; i += 7) s0 += prev[i]
    s0 /= Math.ceil(prev.length / 7)
    const gain = s0 > 1 ? s / s0 : 1
    const cur = gain !== 1 && Math.abs(gain - 1) > 0.01 ? scaled(gray, 1 / gain) : gray

    let [sx, sy] = globalShift(cur, prev, w, h)
    if (Math.abs(sx) + Math.abs(sy) < 0.05) sx = sy = 0
    const kx = Math.round(sx), ky = Math.round(sy)
    if (kx || ky) prev = shifted(prev, w, h, kx, ky)
    const fx = sx - kx, fy = sy - ky
    const x0 = Math.max(0, kx) + 1, x1 = w - Math.max(0, -kx) - 1
    const y0 = Math.max(0, ky) + 1, y1 = h - Math.max(0, -ky) - 1

    const nb = this.nb, bs = this.bs
    const vx = new Float32Array(nb), vy = new Float32Array(nb)
    for (let b = 0; b < nb; b++) {
      const bx = (b % this.gx) * bs, by = Math.floor(b / this.gx) * bs
      let sxx = 0, syy = 0, sxy = 0, sxt = 0, syt = 0
      const ya = Math.max(by, y0), yb = Math.min(by + bs, y1)
      const xa = Math.max(bx, x0), xb = Math.min(bx + bs, x1)
      for (let y = ya; y < yb; y++) {
        let i = y * w + xa
        for (let x = xa; x < xb; x++, i++) {
          const ix = (cur[i + 1] - cur[i - 1] + prev[i + 1] - prev[i - 1]) * 0.25
          const iy = (cur[i + w] - cur[i - w] + prev[i + w] - prev[i - w]) * 0.25
          const it = cur[i] - prev[i]
          sxx += ix * ix; syy += iy * iy; sxy += ix * iy
          sxt += ix * it; syt += iy * it
        }
      }
      const reg = 1e-3 * (sxx + syy) + 4
      const a = sxx + reg, d = syy + reg, det = a * d - sxy * sxy
      vx[b] = det > 0 ? -(d * sxt - sxy * syt) / det - fx : 0
      vy[b] = det > 0 ? -(a * syt - sxy * sxt) / det - fy : 0
    }
    // whatever the global fit missed (it's weighted to the whole frame) is
    // still shared by most blocks; the median is a sturdier estimate of it
    const mx = median(vx), my = median(vy)
    const m = new Float32Array(nb)
    for (let b = 0; b < nb; b++) { vx[b] -= mx; vy[b] -= my }
    // a face that fills the picture: take out the whole head's movement too
    // (shift, turn, nod, leaning in), so only parts of the face that move
    // against the rest of it are left
    if (this.rigid) removeAffine(vx, vy, this.gx, this.gy)
    for (let b = 0; b < nb; b++) m[b] = Math.hypot(vx[b], vy[b])
    this.ts.push(t)
    this.vx.push(vx); this.vy.push(vy)
    this.mag.push(m)
    this.cam.push(Math.hypot(sx + mx, sy + my))
    this.lum.push(s)
    return true
  }
}

// whole recording at once (bench, uploaded files)
export function motionOf(frames, w, h, fps, opts) {
  const mf = new MotionField(w, h, opts)
  for (let i = 0; i < frames.length; i++) mf.push(frames[i], i / fps)
  return mf
}

// robust affine fit v = [a b c; d e f] [x y 1] over all blocks, subtracted
// in place; reweighted twice so a lip moving on its own doesn't pull the fit
function removeAffine(vx, vy, gx, gy) {
  const nb = gx * gy
  const wt = new Float64Array(nb).fill(1)
  let px = [0, 0, 0], py = [0, 0, 0]
  for (let it = 0; it < 3; it++) {
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], bx = [0, 0, 0], by = [0, 0, 0]
    for (let b = 0; b < nb; b++) {
      const u = [(b % gx) / gx - 0.5, Math.floor(b / gx) / gy - 0.5, 1], w = wt[b]
      for (let i = 0; i < 3; i++) {
        bx[i] += w * u[i] * vx[b]; by[i] += w * u[i] * vy[b]
        for (let j = 0; j < 3; j++) A[3 * i + j] += w * u[i] * u[j]
      }
    }
    px = solve3(A, bx); py = solve3(A, by)
    if (!px || !py) return
    const r = new Float64Array(nb)
    for (let b = 0; b < nb; b++) {
      const u0 = (b % gx) / gx - 0.5, u1 = Math.floor(b / gx) / gy - 0.5
      r[b] = Math.hypot(vx[b] - (px[0] * u0 + px[1] * u1 + px[2]), vy[b] - (py[0] * u0 + py[1] * u1 + py[2]))
    }
    const c = 2.5 * (median(r) + 1e-3)
    for (let b = 0; b < nb; b++) wt[b] = r[b] < c ? (1 - (r[b] / c) ** 2) ** 2 : 0
  }
  for (let b = 0; b < nb; b++) {
    const u0 = (b % gx) / gx - 0.5, u1 = Math.floor(b / gx) / gy - 0.5
    vx[b] -= px[0] * u0 + px[1] * u1 + px[2]
    vy[b] -= py[0] * u0 + py[1] * u1 + py[2]
  }
}

function solve3(A, b) {
  const [a, bb, c, d, e, f, g, h, k] = A
  const det = a * (e * k - f * h) - bb * (d * k - f * g) + c * (d * h - e * g)
  if (Math.abs(det) < 1e-12) return null
  return [
    (b[0] * (e * k - f * h) - bb * (b[1] * k - f * b[2]) + c * (b[1] * h - e * b[2])) / det,
    (a * (b[1] * k - f * b[2]) - b[0] * (d * k - f * g) + c * (d * b[2] - b[1] * g)) / det,
    (a * (e * b[2] - b[1] * h) - bb * (d * b[2] - b[1] * g) + b[0] * (d * h - e * g)) / det,
  ]
}

function median(a) {
  const s = Float32Array.from(a).sort()
  return s[s.length >> 1]
}

function scaled(g, k) {
  const o = new Float32Array(g.length)
  for (let i = 0; i < g.length; i++) o[i] = g[i] * k
  return o
}

// coarse-to-fine translation between two frames, ~0.02 px when it settles
export function globalShift(cur, prev, w, h) {
  const levels = [[cur, prev, w, h]]
  while (levels.length < 4) {
    const [c, p, lw, lh] = levels[levels.length - 1]
    if (lw < 40 || lh < 24) break
    levels.push([half(c, lw, lh), half(p, lw, lh), lw >> 1, lh >> 1])
  }
  let dx = 0, dy = 0
  for (let L = levels.length - 1; L >= 0; L--) {
    const [c, p, lw, lh] = levels[L]
    if (L < levels.length - 1) { dx *= 2; dy *= 2 }
    for (let it = 0; it < 4; it++) {
      const q = shiftedSub(p, lw, lh, dx, dy)
      let sxx = 0, syy = 0, sxy = 0, sxt = 0, syt = 0
      const m = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) + 2
      for (let y = m; y < lh - m; y++) for (let x = m, i = y * lw + m; x < lw - m; x++, i++) {
        const ix = (c[i + 1] - c[i - 1]) * 0.5, iy = (c[i + lw] - c[i - lw]) * 0.5
        const t = c[i] - q[i]
        sxx += ix * ix; syy += iy * iy; sxy += ix * iy; sxt += ix * t; syt += iy * t
      }
      const det = sxx * syy - sxy * sxy
      if (!(det > 1e-6)) break
      const ux = -(syy * sxt - sxy * syt) / det, uy = -(sxx * syt - sxy * sxt) / det
      dx += ux; dy += uy
      if (Math.abs(ux) + Math.abs(uy) < 0.01) break
    }
  }
  return [dx, dy]
}

function half(g, w, h) {
  const w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2)
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i = 2 * y * w + 2 * x
    o[y * w2 + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) * 0.25
  }
  return o
}

// integer shift, edges clamped: out(x) = g(x - d)
export function shifted(g, w, h, dx, dy) {
  const o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const sy = Math.min(h - 1, Math.max(0, y - dy))
    for (let x = 0; x < w; x++) {
      const sx = Math.min(w - 1, Math.max(0, x - dx))
      o[y * w + x] = g[sy * w + sx]
    }
  }
  return o
}

// bilinear version for the coarse-to-fine loop
function shiftedSub(g, w, h, dx, dy) {
  if (!dx && !dy) return g
  const o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(h - 1.001, Math.max(0, y - dy))
    const y0 = fy | 0, ay = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(w - 1.001, Math.max(0, x - dx))
      const x0 = fx | 0, ax = fx - x0
      const i = y0 * w + x0
      o[y * w + x] = (g[i] * (1 - ax) + g[i + 1] * ax) * (1 - ay) + (g[i + w] * (1 - ax) + g[i + w + 1] * ax) * ay
    }
  }
  return o
}
