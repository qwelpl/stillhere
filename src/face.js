// Which part of the face? MediaPipe Face Landmarker (478 points, on the
// device) finds the face, so a mouth command is tested only around the mouth
// and the result can say which spot moved. Like the person detector it only
// decides where to look: the decision is still the permutation test.

const BASE = new URL('../vendor/', import.meta.url).href

let marker = null, loading = null

export function loadFace() {
  if (!loading) loading = (async () => {
    const { FilesetResolver, FaceLandmarker } = await import(BASE + 'mediapipe/vision_bundle.mjs')
    const files = await FilesetResolver.forVisionTasks(BASE + 'mediapipe/wasm')
    marker = await FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: BASE + 'models/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 1,
      minFaceDetectionConfidence: 0.3,
      minFacePresenceConfidence: 0.3,
    })
    return marker
  })()
  return loading
}

// 478 [x, y] points as fractions of the frame, or null
export function findFace(img) {
  if (!marker) return null
  const pts = marker.detect(img).faceLandmarks?.[0]
  return pts ? pts.map(p => [p.x, p.y]) : null
}

// face mesh indices ("left" is the person's own left)
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
const EYES = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
  263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]
const BROWS = [46, 53, 52, 65, 55, 70, 63, 105, 66, 107, 276, 283, 282, 295, 285, 300, 293, 334, 296, 336]

// where each command should show up, with room around it (a mouth opening
// also moves the chin, raised brows also move the lids)
const AREAS = {
  mouth: { pts: LIPS, padX: 0.5, padY: 0.9 },
  eyes: { pts: EYES, padX: 0.15, padY: 1.2 },
  brows: { pts: [...BROWS, ...EYES], padX: 0.15, padY: 0.6 },
}

export const AREA_NAMES = { mouth: 'the mouth', eyes: 'the eyes', brows: 'the eyebrows and eyes' }

// box (fractions) for the part of the face a command is about, or null when
// the command isn't a face command or no face was found
export function areaBox(pts, cmd) {
  const a = AREAS[cmd]
  if (!pts || !a) return null
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0
  for (const i of a.pts) {
    const [x, y] = pts[i]
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  const w = x1 - x0, h = y1 - y0
  x0 -= a.padX * w; x1 += a.padX * w; y0 -= a.padY * h; y1 += a.padY * h
  return { score: 1, x: Math.max(0, x0), y: Math.max(0, y0), w: Math.min(1, x1) - Math.max(0, x0), h: Math.min(1, y1) - Math.max(0, y0) }
}

const SPOTS = [
  [0, 'upper lip'], [17, 'lower lip'], [291, 'left corner of the mouth'], [61, 'right corner of the mouth'],
  [152, 'chin'], [386, 'left eyelid'], [159, 'right eyelid'], [334, 'left eyebrow'], [105, 'right eyebrow'],
  [425, 'left cheek'], [205, 'right cheek'], [1, 'nose'], [9, 'between the eyebrows'], [10, 'forehead'],
]

// the named face spot nearest a point (fractions), if it is on the face
export function spotName(pts, x, y) {
  if (!pts) return null
  let best = null, d0 = Infinity
  for (const [i, name] of SPOTS) {
    const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2
    if (d < d0) { d0 = d; best = name }
  }
  // farther than about a third of the face height from every spot: not on the face
  const fh = Math.abs(pts[152][1] - pts[10][1])
  return Math.sqrt(d0) < fh / 3 ? best : null
}

// the face, padded, as a fixed crop for the whole recording: the motion is
// then measured on the face at a usable size however far away the phone is
export function faceCrop(pts, pad = 0.25) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const w = x1 - x0, h = y1 - y0
  x0 = Math.max(0, x0 - pad * w); x1 = Math.min(1, x1 + pad * w)
  y0 = Math.max(0, y0 - pad * h); y1 = Math.min(1, y1 + pad * h)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

// a box in frame fractions, in the crop's fractions
export function inCrop(b, c) {
  return b && { score: b.score, x: (b.x - c.x) / c.w, y: (b.y - c.y) / c.h, w: b.w / c.w, h: b.h / c.h }
}
