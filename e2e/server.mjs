// Minimal static server for the Playwright harness. Rebuilds the bundle first
// so `playwright test` always runs against current sources.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { spawnSync } from 'node:child_process'

const PORT = 4173
const ROOT = new URL('./public/', import.meta.url).pathname

const buildResult = spawnSync(process.execPath, ['e2e/build.mjs'], {
  stdio: 'inherit',
})
if (buildResult.status !== 0) process.exit(buildResult.status ?? 1)

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const relative = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '')
  const path = join(ROOT, relative === '/' ? 'harness.html' : relative)
  try {
    const body = await readFile(path)
    res.writeHead(200, {
      'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(body)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not found')
  }
}).listen(PORT, () => {
  console.log(`harness listening on http://localhost:${PORT}/harness.html`)
})
