export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

// jittered so the commands can't fall in step with breathing or a
// ventilator, and so no two shifts of the schedule line up with each other
export function schedule(rand, { rest = 20, n = 8, isi = [11, 17], speech = 1.5 } = {}) {
  const out = []
  let t = rest + rand() * 2
  for (let i = 0; i < n; i++) {
    out.push({ start: t, end: t + speech })
    t += isi[0] + rand() * (isi[1] - isi[0])
  }
  return out
}

export const COMMANDS = {
  mouth: { say: 'Open your mouth.', label: 'Open your mouth' },
  eyes: { say: 'Open your eyes.', label: 'Open your eyes' },
  brows: { say: 'Raise your eyebrows.', label: 'Raise your eyebrows' },
  hand: { say: 'Squeeze your hand.', label: 'Squeeze your hand' },
  toes: { say: 'Wiggle your toes.', label: 'Wiggle your toes' },
}
