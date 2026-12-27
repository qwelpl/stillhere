// runs bench/faces.html in headless Chrome over a list of videos (paths
// relative to the repo root) and writes bench/out/faces.json
//   node serve.mjs 8744 &   node bench/faces.mjs data/capture/*.webm
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const files = process.argv.slice(2)
const CHROME = process.env.CHROME || '/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta'
const PORT = 9336, sleep = ms => new Promise(r => setTimeout(r, ms))
fs.mkdirSync('bench/out', { recursive: true })
fs.writeFileSync('bench/out/faces-list.json', JSON.stringify(files.map(f => '/' + f)))
const prof = fs.mkdtempSync('/tmp/sh-faces-')
const chrome = spawn('nice', [CHROME, '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--mute-audio', 'about:blank'], { stdio: 'ignore' })
let tabs
for (let i = 0; i < 50 && !tabs; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json() } catch { await sleep(200) } }
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(r => (ws.onopen = r))
let id = 0
const wait = {}
ws.onmessage = m => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id] } }
const send = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })) })
const ev = async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.result?.value
await send('Page.navigate', { url: 'http://localhost:8744/bench/faces.html?list=/bench/out/faces-list.json' })
let txt = ''
for (let i = 0; i < 600; i++) { await sleep(1000); txt = await ev(`document.getElementById('out').textContent`); if (txt === 'done') break }
const res = await ev('window.result')
const out = {}
for (const [k, v] of Object.entries(res || {})) out[k.slice(1)] = v
fs.writeFileSync(process.env.OUT || 'bench/out/faces.json', JSON.stringify(out))
console.log(txt, Object.values(out).filter(v => v.pts).length + '/' + files.length, 'with a face')
chrome.kill()
