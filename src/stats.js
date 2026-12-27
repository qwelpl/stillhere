// Did the movement follow the commands, or would we see this much anyway?
//
// For every block: mean local motion in a window after each command minus a
// window just before it, averaged over commands. The null is the same
// recording with the command schedule slid around in time (circularly), so
// breathing, twitches, the tube moving with the ventilator all stay in the
// null exactly as they are. Taking the max over blocks of the studentized
// score, against the max under every shift, gives one p-value for the whole
// picture with the false-alarm rate held at alpha no matter how many blocks.

export const DEFAULTS = { post: [0.3, 3.0], pre: [-1.5, 0], pool: 1 }

// 3x3 (pool=1) spatial average: a real movement covers neighbouring blocks,
// tracker noise doesn't
export function pooled(mag, gx, gy, r = 1) {
  if (!r) return mag
  return mag.map(m => {
    const o = new Float32Array(m.length)
    for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++) {
      let s = 0, n = 0
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const u = x + dx, v = y + dy
        if (u < 0 || v < 0 || u >= gx || v >= gy) continue
        s += m[v * gx + u]; n++
      }
      o[y * gx + x] = s / n
    }
    return o
  })
}

function prep(ts, mag, gx, gy, opts) {
  const o = { ...DEFAULTS, ...opts }
  const n = ts.length
  const fps = (n - 1) / (ts[n - 1] - ts[0])
  const P = pooled(mag, gx, gy, o.pool)
  const nb = gx * gy
  // block-major prefix sums over two laps so windows can wrap
  const cs = new Float64Array(nb * (2 * n + 1))
  for (let b = 0; b < nb; b++) {
    const base = b * (2 * n + 1)
    let s = 0
    for (let i = 0; i < 2 * n; i++) { s += P[i % n][b]; cs[base + i + 1] = s }
  }
  const win = ([a, b]) => [Math.round(a * fps), Math.max(Math.round(a * fps) + 1, Math.round(b * fps))]
  return { o, n, fps, nb, cs, post: win(o.post), pre: win(o.pre) }
}

// mean over frames [i+a, i+b) of block b, i already wrapped into [0, n)
function wmean(S, b, i, [a, c]) {
  const { cs, n } = S
  let lo = i + a, hi = i + c
  while (lo < 0) { lo += n; hi += n }
  const base = b * (2 * n + 1)
  if (hi > 2 * n) { lo -= n; hi -= n }
  return (cs[base + hi] - cs[base + lo]) / (hi - lo)
}

function frameOf(ts, t) {
  let lo = 0, hi = ts.length - 1
  while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] < t) lo = m + 1; else hi = m }
  return lo
}

// per-block score for command frames shifted by k
function scores(S, idx, k, out) {
  const { n, nb, post, pre } = S
  for (let b = 0; b < nb; b++) {
    let s = 0
    for (const i0 of idx) {
      const i = (i0 + k) % n
      s += wmean(S, b, i, post) - wmean(S, b, i, pre)
    }
    out[b] = s / idx.length
  }
  return out
}

// Same movement each time the command is heard: average the displacement
// vectors across commands at each moment after the command, then take the
// energy of that average. Noise averages toward zero; a repeated response
// doesn't. (Averaging magnitudes instead would keep every bit of noise.)
function vecPool(f, gx, gy) {
  const o = new Float32Array(f.length)
  for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++) {
    let s = 0, n = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const u = x + dx, v = y + dy
      if (u < 0 || v < 0 || u >= gx || v >= gy) continue
      s += f[v * gx + u]; n++
    }
    o[y * gx + x] = s / n
  }
  return o
}

// Cap each block's displacement at clip times its median size over the whole
// recording, so one big fidget can't outweigh several small repeats. The cap
// is the same for every shift of the schedule, so the test stays exact.
function clipVectors(X, Y, nb, k) {
  const n = X.length
  const mag = new Float32Array(n)
  for (let b = 0; b < nb; b++) {
    for (let f = 0; f < n; f++) mag[f] = Math.hypot(X[f][b], Y[f][b])
    const cap = k * (Float32Array.from(mag).sort()[n >> 1] + 1e-6)
    for (let f = 0; f < n; f++) if (mag[f] > cap) { const s = cap / mag[f]; X[f][b] *= s; Y[f][b] *= s }
  }
}

// energy of the across-command average at every lag from pre[0] to post[1],
// combined with weights w (one per lag)
function evoked(X, Y, n, nb, idx, k, lags, w, out, more = []) {
  const m = idx.length
  const ax = new Float64Array(nb), ay = new Float64Array(nb)
  out.fill(0)
  for (let q = 0; q < lags.length; q++) {
    if (!w[q]) continue
    ax.fill(0); ay.fill(0)
    for (const i0 of idx) {
      let f = (i0 + k + lags[q]) % n
      if (f < 0) f += n
      const x = X[f], y = Y[f]
      for (let b = 0; b < nb; b++) { ax[b] += x[b]; ay[b] += y[b] }
    }
    for (let b = 0; b < nb; b++) out[b] += w[q] * (ax[b] * ax[b] + ay[b] * ay[b]) / (m * m)
    for (const Z of more) {
      ax.fill(0)
      for (const i0 of idx) {
        let f = (i0 + k + lags[q]) % n
        if (f < 0) f += n
        const z = Z[f]
        for (let b = 0; b < nb; b++) ax[b] += z[b]
      }
      for (let b = 0; b < nb; b++) out[b] += w[q] * ax[b] * ax[b] / (m * m)
    }
  }
  return out
}

// Weights over lags. Default: mean of the post window minus mean of the pre
// window. A learned kernel (bench/learn.mjs) gives one weight per 0.1 s from
// -1.5 s to 3.0 s; any fixed weights keep the permutation test exact.
export const KERNEL_T0 = -1.5, KERNEL_DT = 0.1
function weights(lags, post, pre, fps, kernel) {
  return lags.map(j => {
    if (kernel) {
      const q = Math.round((j / fps - KERNEL_T0) / KERNEL_DT)
      return q >= 0 && q < kernel.length ? kernel[q] : 0
    }
    if (j >= post[0] && j < post[1]) return 1 / (post[1] - post[0])
    if (j >= pre[0] && j < pre[1]) return -1 / (pre[1] - pre[0])
    return 0
  })
}

// per-lag energy at the real alignment, scaled like the test, for training
export function curves(mf, cmds, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const { ts, gx, gy } = mf
  const n = ts.length, nb = gx * gy
  const fps = (n - 1) / (ts[n - 1] - ts[0])
  const X = mf.vx.map(f => vecPool(f, gx, gy)), Y = mf.vy.map(f => vecPool(f, gx, gy))
  const nk = Math.round((3.0 - KERNEL_T0) / KERNEL_DT)
  const lags = Array.from({ length: nk }, (_, q) => Math.round((KERNEL_T0 + q * KERNEL_DT) * fps))
  const idx = cmds.map(t => frameOf(ts, t)).filter(i => i + lags[0] >= 0 && i + lags[nk - 1] < n)
  if (idx.length < 3) return null
  const scale = new Float64Array(nb)
  for (let f = 0; f < n; f++) for (let b = 0; b < nb; b++) scale[b] += X[f][b] ** 2 + Y[f][b] ** 2
  const E = lags.map((_, q) => {
    const w = lags.map((_, r) => +(r === q))
    const e = evoked(X, Y, n, nb, idx, 0, lags, w, new Float64Array(nb))
    for (let b = 0; b < nb; b++) e[b] /= scale[b] / n + 1e-9
    return e
  })
  return { E, nb, gx, gy, bs: mf.bs }
}

// cmds: times (s) when each command finished playing
export function commandTest(mf, cmds, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  const { ts, gx, gy } = mf
  const n = ts.length, nb = gx * gy
  const fps = (n - 1) / (ts[n - 1] - ts[0])
  const win = ([a, b]) => [Math.round(a * fps), Math.max(Math.round(a * fps) + 1, Math.round(b * fps))]
  const post = win(o.post), pre = win(o.pre)
  const X = mf.vx.map(f => vecPool(f, gx, gy)), Y = mf.vy.map(f => vecPool(f, gx, gy))
  if (o.clip) clipVectors(X, Y, nb, o.clip)
  // channels from the small network (tiny.js) are scored instead of the raw
  // displacements; the traces below still show the raw ones
  const [A, B, ...more] = o.fields || [X, Y]
  const idx = cmds.map(t => frameOf(ts, t)).filter(i => i + pre[0] >= 0 && i + post[1] <= n)
  if (idx.length < 3) return null
  const guard = post[1] - pre[0]
  const shifts = []
  for (let k = guard; k <= n - guard; k++) shifts.push(k)
  // Scale each block by its own motion variance over the whole recording.
  // That number is the same under every shift, so the test stays exact;
  // estimating scale from the shifted copies themselves does not (they are
  // few and strongly correlated, and the real alignment ends up looking
  // more extreme than its own surrogates).
  const scale = new Float64Array(nb)
  for (let f = 0; f < n; f++) for (let b = 0; b < nb; b++) {
    scale[b] += A[f][b] ** 2 + B[f][b] ** 2
    for (const Z of more) scale[b] += Z[f][b] ** 2
  }
  for (let b = 0; b < nb; b++) scale[b] = scale[b] / n + 1e-9
  const norm = a => { for (let b = 0; b < nb; b++) a[b] /= scale[b]; return a }
  // only blocks on the person count (all of them without a mask); the null
  // takes its max over the same blocks, so the test stays exact
  const on = o.mask || new Uint8Array(nb).fill(1)
  const lags = []
  for (let j = Math.min(pre[0], post[0]); j < Math.max(pre[1], post[1]); j++) lags.push(j)
  if (o.kernel) {
    lags.length = 0
    for (let q = 0; q < o.kernel.length; q++) lags.push(Math.round((KERNEL_T0 + q * KERNEL_DT) * fps))
  }
  const w = weights(lags, post, pre, fps, o.kernel)
  const obs = norm(evoked(A, B, n, nb, idx, 0, lags, w, new Float64Array(nb), more))
  const nullMax = []
  const sum = new Float64Array(nb)
  const tmp = new Float64Array(nb)
  for (const k of shifts) {
    norm(evoked(A, B, n, nb, idx, k, lags, w, tmp, more))
    let m = -Infinity
    for (let b = 0; b < nb; b++) { sum[b] += tmp[b]; if (on[b] && tmp[b] > m) m = tmp[b] }
    nullMax.push(m)
  }
  nullMax.sort((a, b) => a - b)
  const K = shifts.length
  let zmax = -Infinity, best = 0
  for (let b = 0; b < nb; b++) if (on[b] && obs[b] > zmax) { zmax = obs[b]; best = b }
  let ge = 0
  for (const v of nullMax) if (v >= zmax) ge++
  // the network's smoother scores make this rank slightly optimistic; the
  // factor (tiny.json) was set on the tuning actors to keep 5% false alarms
  const p = Math.min(1, (o.cal || 1) * (ge + 1) / (K + 1))
  const alpha = o.alpha ?? 0.05
  const crit = nullMax[Math.min(K - 1, Math.floor((1 - alpha) * K))]
  // for the picture: how far each block sits above its own shifted average,
  // in units of the corrected threshold
  const z = new Float32Array(nb)
  for (let b = 0; b < nb; b++) z[b] = (obs[b] - sum[b] / K) / Math.max(1e-9, crit - sum[b] / K)

  // per command at the best spot: displacement along the average direction
  const span = [Math.round(-2 * fps), Math.round(5 * fps)]
  let dx = 0, dy = 0
  for (const i of idx) for (let j = post[0]; j < post[1]; j++) { dx += X[i + j][best]; dy += Y[i + j][best] }
  const dn = Math.hypot(dx, dy) || 1
  dx /= dn; dy /= dn
  const traces = idx.map(i => {
    const tr = []
    for (let j = span[0]; j < span[1]; j++) {
      const f = i + j
      tr.push(f >= 0 && f < n ? X[f][best] * dx + Y[f][best] * dy : 0)
    }
    return tr
  })
  return { p, z, zmax, crit, best, traces, span, fps, shifts: K, idx, nullMax }
}

// --- the ways people decide this today, automated for comparison ---

// SeeMe's blinded-rater criteria (Cheng et al., Commun Med 2025): a trial
// counts if the movement departs from the patient's resting baseline, and
// the session counts if at least 3 of 10 trials do. "Departs" here is the
// best block's post-pre score beating mean + k*sd of the same score at
// every moment of the rest period.
export function raterRule(ts, mag, gx, gy, cmds, rest, opts = {}) {
  const S = prep(ts, mag, gx, gy, opts)
  const { n, nb, post, pre } = S
  const k = opts.k ?? 2, frac = opts.frac ?? 0.3
  const idx = cmds.map(t => frameOf(ts, t)).filter(i => i + pre[0] >= 0 && i + post[1] <= n)
  const best = i => {
    let m = -Infinity
    for (let b = 0; b < nb; b++) m = Math.max(m, wmean(S, b, i, post) - wmean(S, b, i, pre))
    return m
  }
  const base = []
  const r1 = frameOf(ts, rest)
  for (let i = -pre[0]; i + post[1] <= r1; i++) base.push(best(i))
  if (base.length < 5) return null
  const mu = base.reduce((a, b) => a + b, 0) / base.length
  const sd = Math.sqrt(base.reduce((a, b) => a + (b - mu) ** 2, 0) / base.length)
  const hits = idx.filter(i => best(i) > mu + k * sd).length
  return { hits, n: idx.length, responsive: hits >= Math.ceil(frac * idx.length - 1e-9) && hits > 0 }
}

// one-sample t-test on each block's per-command scores; the smallest p
// wins. bonf=true divides alpha by the number of blocks.
export function blockTTest(ts, mag, gx, gy, cmds, opts = {}) {
  const S = prep(ts, mag, gx, gy, opts)
  const { n, nb, post, pre } = S
  const idx = cmds.map(t => frameOf(ts, t)).filter(i => i + pre[0] >= 0 && i + post[1] <= n)
  const m = idx.length
  let pmin = 1
  for (let b = 0; b < nb; b++) {
    const r = idx.map(i => wmean(S, b, i, post) - wmean(S, b, i, pre))
    const mu = r.reduce((a, c) => a + c, 0) / m
    const sd = Math.sqrt(r.reduce((a, c) => a + (c - mu) ** 2, 0) / (m - 1))
    if (!(sd > 0)) continue
    const t = mu / (sd / Math.sqrt(m))
    pmin = Math.min(pmin, tTail(t, m - 1))
  }
  return { pmin, pBonf: Math.min(1, pmin * nb) }
}

// upper tail of Student's t
export function tTail(t, df) {
  const x = df / (df + t * t)
  const half = 0.5 * ibeta(x, df / 2, 0.5)
  return t > 0 ? half : 1 - half
}

function ibeta(x, a, b) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const lb = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  if (x < (a + 1) / (a + b + 2)) return Math.exp(lb) * cf(x, a, b) / a
  return 1 - Math.exp(lb) * cf(1 - x, b, a) / b
}

function cf(x, a, b) {
  let c = 1, d = 1 - (a + b) * x / (a + 1)
  d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d)
  let h = d
  for (let m = 1; m < 200; m++) {
    const m2 = 2 * m
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2))
    d = 1 + aa * d; c = 1 + aa / c
    d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d); c = Math.abs(c) < 1e-30 ? 1e-30 : c
    h *= d * c
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1))
    d = 1 + aa * d; c = 1 + aa / c
    d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d); c = Math.abs(c) < 1e-30 ? 1e-30 : c
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 3e-12) break
  }
  return h
}

function lgamma(z) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]
  let x = z, y = z, tmp = x + 5.5
  tmp -= (x + 0.5) * Math.log(tmp)
  let ser = 1.000000000190015
  for (const c of g) ser += c / ++y
  return -tmp + Math.log(2.5066282746310005 * ser / x)
}
