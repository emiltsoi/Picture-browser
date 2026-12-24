// Benchmark: new phased directory-loading pipeline (scan skeleton → streamed
// metadata → dimension backfill), cold vs warm metadata cache.
// Run with: electron scripts/bench/bench-scan.cjs <album-dir>
//
// The cold phase runs in a child process: the in-memory metadata map is
// populated on first use within a process, so a "cold" run inside the same
// process that already ran warm would read memory, not disk, and report a
// warm number under a cold label.
const { app } = require('electron')
const fs = require('node:fs')
const { spawnSync } = require('node:child_process')
const path = require('node:path')

function fmt(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms.toFixed(1)}ms`
}

async function main() {
  await app.whenReady()

  const albumDir = path.resolve(process.argv[2] || '')
  if (!albumDir) {
    console.error('Usage: electron bench-scan.cjs <album-dir>')
    app.exit(1)
  }

  const { scanDirectory, loadMetadata, loadImageDimensions } = await import('../../dist-electron/scan.js')
  const { getMetadataCachePath } = await import('../../dist-electron/metadata-cache.js')

  const METADATA_BATCH = 500
  const DIMENSIONS_BATCH = 200

  async function runPipeline(label) {
    // Phase A: skeleton scan — when the list can first render + navigate
    const scanStart = performance.now()
    const items = await scanDirectory(albumDir)
    const scanMs = performance.now() - scanStart

    // Phase B: streamed metadata in production-style chunks
    const paths = items.map((i) => i.path)
    const missing = []
    const metaStart = performance.now()
    for (let i = 0; i < paths.length; i += METADATA_BATCH) {
      const results = await loadMetadata(paths.slice(i, i + METADATA_BATCH))
      for (const r of results) {
        if (r.width === null) missing.push(r.path)
      }
    }
    const metaMs = performance.now() - metaStart

    // Phase C: header reads for cache misses only
    const dimStart = performance.now()
    for (let i = 0; i < missing.length; i += DIMENSIONS_BATCH) {
      await loadImageDimensions(missing.slice(i, i + DIMENSIONS_BATCH))
    }
    const dimMs = performance.now() - dimStart

    console.log(`--- ${label} ---`)
    console.log(`Phase A scan (first paint + navigation possible): ${fmt(scanMs)}`)
    console.log(`Phase B metadata stream (${items.length} files): ${fmt(metaMs)}`)
    console.log(`Phase C dimension backfill (${missing.length} cache misses): ${fmt(dimMs)}`)
    console.log(`Total to complete metadata: ${fmt(scanMs + metaMs + dimMs)}`)
    console.log('')
    return { scanMs, metaMs, dimMs, misses: missing.length }
  }

  console.log('=== Phased pipeline benchmark ===')
  console.log(`Album: ${albumDir}`)

  if (process.env.PB_BENCH_COLD === '1') {
    await runPipeline('COLD (child process, empty metadata cache)')
    console.log('')
    app.exit(0)
    return
  }

  // Cold: wipe the metadata cache entirely, then measure in a child process
  // whose in-memory map starts empty — the only honest cold measurement.
  const cachePath = getMetadataCachePath()
  fs.rmSync(cachePath, { force: true })
  const child = spawnSync(process.execPath, [__filename, albumDir], {
    env: { ...process.env, PB_BENCH_COLD: '1' },
    encoding: 'utf8',
  })
  const coldOutput = child.stdout || ''
  console.log(coldOutput)
  const coldTotalMatch = coldOutput.match(/Total to complete metadata: ([\d.]+)(ms|s)/)
  const coldTotalMs = coldTotalMatch
    ? parseFloat(coldTotalMatch[1]) * (coldTotalMatch[2] === 's' ? 1000 : 1)
    : NaN

  // Warm: same process — the cold run populated both memory and disk cache.
  const warm = await runPipeline('WARM (metadata cache populated)')

  console.log('=== Summary vs baseline ===')
  console.log(`First paint possible: ${fmt(warm.scanMs)} (baseline: scan-blocked, 13ms local / seconds on network)`)
  console.log(`Resolution sort fully correct after: ${fmt(warm.scanMs + warm.metaMs + warm.dimMs)} warm vs ${fmt(coldTotalMs)} cold (baseline: 508ms local / worse on network)`)
  console.log(`Cache misses on warm run: ${warm.misses} (0 = zero header reads)`)

  app.exit(0)
}

main()
