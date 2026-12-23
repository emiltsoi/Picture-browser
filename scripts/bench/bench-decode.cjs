// Baseline benchmark: full-original decode latency in the renderer — the
// dominant cost of "next photo" navigation today.
// Run with: electron scripts/bench/bench-decode.cjs <album-dir> [count]
const { app, BrowserWindow, net, protocol } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

protocol.registerSchemesAsPrivileged([
  { scheme: 'pbimg', privileges: { standard: true, secure: true, stream: true } },
])

function fmt(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms.toFixed(0)}ms`
}

async function main() {
  await app.whenReady()

  const albumDir = path.resolve(process.argv[2] || '')
  const count = Number(process.argv[3]) || 30
  if (!albumDir) {
    console.error('Usage: electron bench-decode.cjs <album-dir> [count]')
    app.exit(1)
  }

  protocol.handle('pbimg', async (request) => {
    const filePath = new URL(request.url).searchParams.get('path') ?? ''
    try {
      return await net.fetch(pathToFileURL(filePath).href)
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  const files = fs.readdirSync(albumDir)
    .filter((f) => f.toLowerCase().endsWith('.jpg'))
    .slice(0, count)
    .map((f) => path.join(albumDir, f))

  console.log('=== Baseline: full-original decode (next-photo cost) ===')
  console.log(`Album: ${albumDir}, benchmarking ${files.length} files`)

  const win = new BrowserWindow({ show: false, width: 1920, height: 1080 })

  // Measure each file: time from assigning src to completed decode, cold.
  // Each image is decoded once, in sequence — the worst case of fast flipping.
  const page = 'data:text/html,<html><body></body></html>'
  await win.loadURL(page)

  const results = await win.webContents.executeJavaScript(`
    (async () => {
      const files = ${JSON.stringify(files)}
      const timings = []
      for (const f of files) {
        const url = 'pbimg://local/?path=' + encodeURIComponent(f)
        const img = new Image()
        const start = performance.now()
        img.src = url
        try {
          await img.decode()
          timings.push(performance.now() - start)
        } catch (e) {
          timings.push(-1)
        }
        img.src = ''
      }
      return timings
    })()
  `)

  const valid = results.filter((t) => t >= 0)
  const total = valid.reduce((a, b) => a + b, 0)
  const sorted = [...valid].sort((a, b) => a - b)
  const p50 = sorted[Math.floor(sorted.length * 0.5)]
  const p95 = sorted[Math.floor(sorted.length * 0.95)]

  console.log(`Decode latency per original (cold, sequential):`)
  console.log(`  mean: ${(total / valid.length).toFixed(0)}ms, p50: ${p50.toFixed(0)}ms, p95: ${p95.toFixed(0)}ms, failures: ${results.length - valid.length}`)
  console.log(`  flipping through 10 photos costs ~${fmt((total / valid.length) * 10)} of decode alone`)

  // Also measure a re-decode of the same image immediately after (warm-ish path,
  // approximating the best case when Chromium still holds the decoded frame).
  const warm = await win.webContents.executeJavaScript(`
    (async () => {
      const files = ${JSON.stringify(files.slice(0, 5))}
      const timings = []
      for (const f of files) {
        const url = 'pbimg://local/?path=' + encodeURIComponent(f)
        const img = new Image()
        img.src = url
        await img.decode().catch(() => {})
        const img2 = new Image()
        const start = performance.now()
        img2.src = url
        try {
          await img2.decode()
          timings.push(performance.now() - start)
        } catch (e) {
          timings.push(-1)
        }
      }
      return timings
    })()
  `)
  const warmValid = warm.filter((t) => t >= 0)
  const warmMean = warmValid.reduce((a, b) => a + b, 0) / warmValid.length
  console.log(`  re-decode of just-decoded image: ${warmMean.toFixed(0)}ms (Chromium does NOT cache the decoded bitmap across Image objects)`)

  win.close()
  app.exit(0)
}

main()
