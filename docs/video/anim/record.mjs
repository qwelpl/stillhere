// Renders scenes.html frame by frame in headless Chrome (over the DevTools
// protocol, no extra packages) and pipes the frames to ffmpeg.
//   node serve.mjs 8744 &            (from the repo root)
//   node docs/video/anim/record.mjs out.mp4 [fps] [from] [to] [--stills]
// --stills writes one PNG every 5 s instead of a video, for checking.
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const [out = 'anim.mp4', fpsArg = '30', fromArg, toArg] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const STILLS = process.argv.includes('--stills')
const FPS = +fpsArg
const CHROME = process.env.CHROME || '/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta'
const PORT = 9334
const sleep = ms => new Promise(r => setTimeout(r, ms))

const prof = fs.mkdtempSync('/tmp/stillhere-chrome-')
const chrome = spawn('nice', [CHROME, '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' })

let tabs
for (let i = 0; i < 50 && !tabs; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json() } catch { await sleep(200) } }
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(r => (ws.onopen = r))
let id = 0
const wait = {}
ws.onmessage = m => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id] } }
const send = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })) })
const ev = async e => {
  const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails))
  return r.result.result.value
}

await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false })
await send('Page.enable')
await send('Page.navigate', { url: 'http://localhost:8744/docs/video/anim/scenes.html' })
for (let i = 0; i < 100; i++) { if (await ev('!!window.ready').catch(() => false)) break; await sleep(100) }
await ev('window.ready')
const LENGTH = await ev('window.LENGTH')
const from = fromArg ? +fromArg : 0, to = toArg ? +toArg : LENGTH

const shot = async (format, quality) => Buffer.from((await send('Page.captureScreenshot', { format, quality })).result.data, 'base64')

if (STILLS) {
  fs.mkdirSync(out, { recursive: true })
  for (let t = from; t < to; t += 5) {
    await ev(`window.render(${t})`)
    fs.writeFileSync(`${out}/${String(Math.round(t * 10)).padStart(5, '0')}.png`, await shot('png'))
  }
} else {
  const ff = spawn('nice', ['ffmpeg', '-v', 'error', '-y', '-threads', '2', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', String(FPS), out], { stdio: ['pipe', 'inherit', 'inherit'] })
  const n = Math.round((to - from) * FPS)
  for (let i = 0; i < n; i++) {
    await ev(`window.render(${from + i / FPS})`)
    const buf = await shot('jpeg', 92)
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r))
    if (i % (FPS * 10) === 0) process.stdout.write(`${Math.round(from + i / FPS)}s `)
  }
  ff.stdin.end()
  await new Promise(r => ff.on('close', r))
  console.log('done')
}
ws.close()
chrome.kill()
await sleep(800)
try { fs.rmSync(prof, { recursive: true, force: true }) } catch { }
process.exit(0)
