// A small network that cleans up the motion field before the permutation test.
// Trained on real facial movement (RAVDESS actors) scaled down to a fraction
// of a pixel, see train/. It turns each block's displacement over time into a
// few channels where a small deliberate movement stands out from tracker
// noise, blinks and fidgets. It never sees the command times, so the test in
// stats.js stays exact: the yes or no is still the permutation test's.

const gelu = x => 0.5 * x * (1 + Math.tanh(0.7978845608028654 * (x + 0.044715 * x * x * x)))

// 3x3 mean over the blocks that exist
function pool(f, w, h) {
  const o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { s += f[v * w + u]; n++ }
    o[y * w + x] = s / n
  }
  return o
}

// mf: MotionField, mask: blocks being tested, W: weights from src/tiny.json.
// Returns channels[c][frame] = Float32Array(blocks), zero away from the mask.
export function tinyFields(mf, mask, W) {
  const { gx, gy } = mf, T = mf.vx.length
  let x0 = gx, x1 = -1, y0 = gy, y1 = -1
  for (let b = 0; b < gx * gy; b++) if (mask[b]) {
    const x = b % gx, y = Math.floor(b / gx)
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(gx - 1, x1 + 3); y1 = Math.min(gy - 1, y1 + 3)
  const w = x1 - x0 + 1, h = y1 - y0 + 1, B = w * h
  const cut = f => { const o = new Float32Array(B); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = f[(y + y0) * gx + x + x0]; return o }
  const vx = mf.vx.map(cut), vy = mf.vy.map(cut)
  const px = vx.map(f => pool(f, w, h)), py = vy.map(f => pool(f, w, h))
  const rms = (X, Y) => {
    const r = new Float64Array(B)
    for (let t = 0; t < T; t++) for (let b = 0; b < B; b++) r[b] += X[t][b] ** 2 + Y[t][b] ** 2
    return r.map(s => Math.sqrt(s / T) + 1e-3)
  }
  const r = rms(vx, vy), rb = rms(px, py)
  let g = 0
  for (const v of rb) g += v / B
  const C = W.inp.b.length, N = T * B
  // layout: ch[c][t * B + b]
  const mk = n => Array.from({ length: n }, () => new Float32Array(N))
  let H = mk(C)
  const base = mk(2), inp = new Float64Array(8)
  for (let t = 0; t < T; t++) for (let b = 0; b < B; b++) {
    const ux = vx[t][b] / r[b], uy = vy[t][b] / r[b], qx = px[t][b] / rb[b], qy = py[t][b] / rb[b]
    const a = Math.hypot(qx, qy), i = t * B + b
    inp[0] = ux / (1 + Math.abs(ux) * 0.3); inp[1] = uy / (1 + Math.abs(uy) * 0.3)
    inp[2] = qx / (1 + a * 0.5); inp[3] = qy / (1 + a * 0.5)
    inp[4] = a / (1 + a); inp[5] = Math.log(rb[b] / g)
    inp[6] = mask[(Math.floor(b / w) + y0) * gx + b % w + x0] ? 1 : 0; inp[7] = Math.log(g)
    base[0][i] = qx / (1 + a / W.clip); base[1][i] = qy / (1 + a / W.clip)
    for (let c = 0; c < C; c++) { let s = W.inp.b[c]; for (let k = 0; k < 8; k++) s += W.inp.w[c * 8 + k] * inp[k]; H[c][i] = s }
  }
  const S = mk(C), tmp = new Float32Array(N)
  for (const L of W.layers) {
    const kt = L.t.w.length / C, hk = kt >> 1
    for (let c = 0; c < C; c++) {
      const f = H[c], s = S[c]
      tmp.fill(L.t.b[c])
      for (let k = 0; k < kt; k++) {
        // time wraps around, like the schedule shifts do: a network that can
        // tell it is near the end of the recording says yes too often
        const wt = L.t.w[c * kt + k], d = ((k - hk) * B + N) % N
        for (let i = 0; i < N - d; i++) tmp[i] += wt * f[i + d]
        for (let i = N - d; i < N; i++) tmp[i] += wt * f[i + d - N]
      }
      s.fill(L.s.b[c])
      for (let k = 0; k < 9; k++) {
        const wt = L.s.w[c * 9 + k], dx = k % 3 - 1, dy = Math.floor(k / 3) - 1
        for (let t = 0; t < T; t++) for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) {
          const o = t * B + y * w, j = o + dy * w + dx
          for (let x = Math.max(0, -dx), e = Math.min(w, w - dx); x < e; x++) s[o + x] += wt * tmp[j + x]
        }
      }
      for (let i = 0; i < N; i++) s[i] = gelu(s[i])
    }
    for (let c = 0; c < C; c++) {
      const f = H[c], bias = L.p.b[c]
      for (let i = 0; i < N; i++) f[i] += bias
      for (let k = 0; k < C; k++) { const wt = L.p.w[c * C + k], s = S[k]; for (let i = 0; i < N; i++) f[i] += wt * s[i] }
    }
  }
  const K = W.out.b.length
  return Array.from({ length: K }, (_, c) => {
    const o = c < 2 ? base[c] : new Float32Array(N), bias = W.out.b[c]
    for (let i = 0; i < N; i++) o[i] += bias
    for (let k = 0; k < C; k++) { const wt = W.out.w[c * C + k], f = H[k]; for (let i = 0; i < N; i++) o[i] += wt * f[i] }
    return Array.from({ length: T }, (_, t) => {
      const full = new Float32Array(gx * gy)
      for (let b = 0; b < B; b++) full[(Math.floor(b / w) + y0) * gx + b % w + x0] = o[t * B + b]
      return full
    })
  })
}
