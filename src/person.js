// Where is the person? A small pretrained detector (EfficientDet-Lite0,
// trained on COCO, through MediaPipe, on the device) finds them; only blocks
// on the person are tested. Nothing about the decision is learned: the
// detector only says where to look.

const BASE = new URL('../vendor/', import.meta.url).href
// sleeping people under a blanket score low
const MIN_SCORE = 0.15

let detector = null, loading = null

export function loadDetector() {
  if (!loading) loading = (async () => {
    const { FilesetResolver, ObjectDetector } = await import(BASE + 'mediapipe/vision_bundle.mjs')
    const files = await FilesetResolver.forVisionTasks(BASE + 'mediapipe/wasm')
    detector = await ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: BASE + 'models/efficientdet_lite0.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE',
      scoreThreshold: MIN_SCORE,
      categoryAllowlist: ['person'],
      maxResults: 3,
    })
    return detector
  })()
  return loading
}

// best person box in an image, as fractions of the frame, or null
export function findPerson(img) {
  if (!detector) return null
  const W = img.videoWidth || img.width, H = img.videoHeight || img.height
  if (!W || !H) return null
  const d = detector.detect(img).detections.sort((a, b) => b.categories[0].score - a.categories[0].score)[0]
  if (!d) return null
  const b = d.boundingBox
  return { score: d.categories[0].score, x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H }
}

// union of several looks, padded, as a block mask for a gx*gy grid
export function boxMask(box, gx, gy, pad = 0.1) {
  const m = new Uint8Array(gx * gy)
  if (!box) return m.fill(1)
  const x0 = box.x - pad * box.w, x1 = box.x + box.w * (1 + pad)
  const y0 = box.y - pad * box.h, y1 = box.y + box.h * (1 + pad)
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const cx = (i + 0.5) / gx, cy = (j + 0.5) / gy
    m[j * gx + i] = cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 ? 1 : 0
  }
  return m
}

export function union(a, b) {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { score: Math.max(a.score, b.score), x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}
