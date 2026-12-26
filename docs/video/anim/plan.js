// Output order for the video. Each entry plays a stretch of scene time
// [from, to] and pauses at the listed scene times for so many seconds, so a
// line can be read. The scenes were laid out in one order (see scenes.js);
// this plays the "Can you see it?" clip first as the hook.
export const PLAN = [
  [91.95, 114.2, { 92.9: 3.5, 101.5: 2.5, 104.2: 3, 112.2: 2, 113: 5.5 }],
  [41.0, 46.9, { 45.8: 2.5 }],
  [0, 40.95, { 22: 1.5, 39.8: 2.5 }],
  [46.9, 91.9, { 58.8: 2.5, 78.8: 2.5, 90.8: 4.5 }],
  [114.2, 140, { 118.9: 2, 124.2: 2, 129: 2 }],
]

export const pieces = []
let T = 0
for (const [a, b, holds] of PLAN) {
  let s = a
  for (const h of Object.keys(holds).map(Number).sort((x, y) => x - y)) {
    pieces.push({ T, a: s, b: h }); T += h - s
    pieces.push({ T, a: h, b: h, d: holds[h] }); T += holds[h]
    s = h
  }
  pieces.push({ T, a: s, b }); T += b - s
}
export const LENGTH = T

// output time to scene time
export function sceneAt(t) {
  for (const p of pieces) {
    const len = p.d ?? p.b - p.a
    if (t < p.T + len) return p.d ? p.a : p.a + (t - p.T)
  }
  return 140
}

// scene time to output time (start of a hold when a hold sits there)
export function at(s) {
  for (const p of pieces) if (!p.d && s >= p.a && s <= p.b) return p.T + (s - p.a)
  return 0
}

// music hits: the hook's answer, the title, 1 in 4, p value, results, end card
export const HITS = [102.2, 41.3, 13.4, 88.2, 114.6, 130.3].map(at)
