// decode just the face, zoomed, for recordings where the face is a small part
// of the picture (the app does the same with a crop of the camera frame)
import { spawn } from 'node:child_process'

// face box from landmarks, padded, as pixel crop of a vw x vh video
export function faceCrop(pts, vw, vh, pad = 0.25) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const w = x1 - x0, h = y1 - y0
  x0 = Math.max(0, x0 - pad * w); x1 = Math.min(1, x1 + pad * w)
  y0 = Math.max(0, y0 - pad * h); y1 = Math.min(1, y1 + pad * h)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, px: [Math.round(x0 * vw), Math.round(y0 * vh), Math.round((x1 - x0) * vw), Math.round((y1 - y0) * vh)] }
}

export function decodeCrop(file, crop, W, fps = 10) {
  const [cx, cy, cw, ch] = crop.px
  const H = 2 * Math.round(W * ch / cw / 2)
  return new Promise((res, rej) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-threads', '1', '-i', file, '-vf', `crop=${cw}:${ch}:${cx}:${cy},scale=${W}:${H}`, '-r', String(fps), '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])
    const chunks = []
    ff.stdout.on('data', d => chunks.push(d))
    ff.on('close', c => {
      if (c) return rej(new Error('ffmpeg ' + c))
      const buf = Buffer.concat(chunks), size = W * H, out = []
      for (let o = 0; o + size <= buf.length; o += size) out.push(new Uint8Array(buf.subarray(o, o + size)))
      out.W = W; out.H = H
      res(out)
    })
  })
}
