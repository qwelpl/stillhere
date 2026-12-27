// local only: serves the repo and saves recordings to data/capture/
// node bench/capture/serve.mjs [port]
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const port = +(process.argv[2] || 8746)
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const out = path.join(root, 'data/capture')
fs.mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm' }

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (req.method === 'PUT') {
    const name = path.basename(u.searchParams.get('name') || '')
    if (!/^[\w.-]+$/.test(name)) { res.writeHead(400); return res.end() }
    const ws = fs.createWriteStream(path.join(out, name))
    req.pipe(ws)
    ws.on('finish', () => { res.writeHead(200); res.end('ok') })
    return
  }
  let p = decodeURIComponent(u.pathname)
  if (p.endsWith('/')) p += 'index.html'
  const file = path.join(root, path.normalize(p))
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found') }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/bench/capture/`))
