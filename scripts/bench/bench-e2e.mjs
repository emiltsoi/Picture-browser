// End-to-end benchmark: drives the real built app over CDP and measures
// time-to-first-image and navigation latency in situ.
// Usage: node scripts/bench/bench-e2e.mjs <image-file-in-album> [navigations]
// Prereq: npm run build  (uses dist/ + dist-electron/ production output)
import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'

const electronExe = path.resolve('node_modules/electron/dist/electron.exe')
const imageFile = process.argv[2] ? path.resolve(process.argv[2]) : null
const navSteps = Number(process.argv[3]) || 20
const PORT = 9223

if (!imageFile) {
  console.error('Usage: node scripts/bench/bench-e2e.mjs <image-file-in-album> [navigations]')
  process.exit(1)
}

function fmt(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms.toFixed(0)}ms`
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => {
        try {
          resolve(JSON.parse(body))
        } catch (e) {
          reject(e)
        }
      })
    }).on('error', reject)
  })
}

async function waitForTarget(timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const targets = await getJson(`http://127.0.0.1:${PORT}/json/list`)
      const page = targets.find((t) => t.type === 'page' && t.url.includes('index.html'))
      if (page) return page
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('CDP target not found')
}

async function main() {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE

  // Isolated userData so benches never touch the real app's caches and
  // cold/warm state is controlled entirely by wiping bench-data/prev-userdata.
  const benchUserData = path.resolve('bench-data/prev-userdata')
  // Wipe, don't just mkdir: a surviving userData directory makes every run
  // after the first warm by accident, and the comment below claimed otherwise.
  fs.rmSync(benchUserData, { recursive: true, force: true })
  fs.mkdirSync(benchUserData, { recursive: true })

  const spawnTime = performance.now()
  const child = spawn(
    electronExe,
    // Occlusion throttling: bench windows open unfocused on Windows (focus-
    // stealing prevention), and Chromium throttles occluded renderers to
    // ~1fps frame production — image decode completion then quantumizes to
    // exactly 1000ms and every measurement is garbage. These flags keep the
    // renderer unthrottled regardless of window visibility.
    ['.', `--remote-debugging-port=${PORT}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', `--user-data-dir=${benchUserData}`, imageFile],
    {
      env,
      stdio: 'ignore',
    },
  )

  try {
    const target = await waitForTarget()
    const ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      ws.onopen = resolve
      ws.onerror = reject
    })

    let msgId = 0
    const pending = new Map()
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg)
        pending.delete(msg.id)
      }
    }
    function send(method, params = {}) {
      return new Promise((resolve) => {
        const id = ++msgId
        pending.set(id, resolve)
        ws.send(JSON.stringify({ id, method, params }))
      })
    }
    async function evaluate(expression, awaitPromise = false) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true })
      return result.result?.result?.value
    }

    // --- Time to first image: poll until the viewer img finishes decoding ---
    const firstImagePollStart = performance.now()
    let firstImageAt = null
    while (performance.now() - firstImagePollStart < 30000) {
      const state = await evaluate(`(() => {
        const img = document.querySelector('.viewer-image')
        const cards = document.querySelectorAll('.thumbnail-card').length
        return img && img.complete && img.naturalWidth > 0
          ? { ready: true, cards }
          : { ready: false, cards }
      })()`)
      if (state?.ready) {
        firstImageAt = performance.now()
        break
      }
      await new Promise((r) => setTimeout(r, 50))
    }

    console.log('=== E2E benchmark (real app, production build) ===')
    console.log(`Image: ${imageFile}`)
    if (firstImageAt === null) {
      console.log('TIMEOUT: first image never appeared — app is broken')
      child.kill()
      process.exit(1)
    }
    const cards = await evaluate(`document.querySelectorAll('.thumbnail-card').length`)
    console.log(`Time to first image (incl. electron boot): ${fmt(firstImageAt - spawnTime)}`)
    console.log(`Thumbnails rendered in virtualized window: ${cards}`)

    // --- Navigation latency: synthetic ArrowRight keydowns, measuring time
    // from keypress until the incoming image completes its decode. ---
    const navResults = await evaluate(`(async () => {
      const timings = []
      const paceMs = ${process.env.NAV_PACE_MS ? Number(process.env.NAV_PACE_MS) : 0}
      for (let i = 0; i < ${navSteps}; i++) {
        const img = document.querySelector('.viewer-image')
        const start = performance.now()
        const prevSrc = img ? img.src : ''
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
        const done = await new Promise((resolve) => {
          const deadline = start + 5000
          const check = () => {
            const now = document.querySelector('.viewer-image')
            if (now && now.src !== prevSrc && now.complete && now.naturalWidth > 0) {
              resolve(performance.now() - start)
            } else if (performance.now() > deadline) {
              resolve(-1)
            } else {
              setTimeout(check, 8)
            }
          }
          setTimeout(check, 8)
        })
        timings.push(done)
        if (paceMs > 0) {
          // Simulate a human dwelling on each photo: prefetch runs ahead.
          await new Promise((r) => setTimeout(r, paceMs))
        }
      }
      return timings
    })()`, true)

    const valid = (navResults || []).filter((t) => t >= 0)
    if (valid.length > 0) {
      const mean = valid.reduce((a, b) => a + b, 0) / valid.length
      const sorted = [...valid].sort((a, b) => a - b)
      console.log(`Navigation latency (next photo, ${valid.length}/${navSteps} measured): mean ${mean.toFixed(0)}ms, p50 ${sorted[Math.floor(sorted.length / 2)].toFixed(0)}ms, max ${sorted[sorted.length - 1].toFixed(0)}ms`)
    } else {
      console.log('Navigation measurement failed')
    }

    ws.close()
  } finally {
    child.kill()
  }
  process.exit(0)
}

main()
